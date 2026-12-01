#Requires -Version 5.1
<#
.SYNOPSIS
    Creates a minimum-size ZIP backup of the cycling platform for Podman migration.

.DESCRIPTION
    Packages:
      - project/   Source code (no node_modules, no __pycache__, no .env)
      - docs/      Deployment guides (start at docs/INDEX.md)
      - scripts/   Management and utility scripts
      - project/backups/<name>/
            database.dump   PostgreSQL custom dump (all user data + training)
            env.backup      .env copy (SECRET_KEY preserved for credential decryption)
            minio-data/     MinIO objects (Academy images and PDFs)
            MANIFEST.txt    Restore instructions

    Podman deployment on the destination machine:
        1. Unzip
        2. Copy project\backups\<name>\env.backup -> project\.env (edit if needed)
        3. cd project && podman-compose up -d --build
        4. (from WSL/bash) ./project/restore.sh <name>
        Start here: docs\INDEX.md
        Full guide: docs\guia-definitiva.md

.PARAMETER OutputPath
    Full path for the output ZIP.
    Default: <repo-root>\cycling-platform-backup-YYYYMMDD_HHMMSS.zip

.PARAMETER PodmanExe
    Path to podman.exe. Auto-detected if omitted.

.PARAMETER SkipData
    Skip PostgreSQL and MinIO backup (produces source-only ZIP).

.EXAMPLE
    .\scripts\crear-backup-zip.ps1
    .\scripts\crear-backup-zip.ps1 -OutputPath D:\entregas\mi-backup.zip
    .\scripts\crear-backup-zip.ps1 -SkipData
#>
param(
    [string]$OutputPath = "",
    [string]$PodmanExe  = "",
    [switch]$SkipData
)

$ErrorActionPreference = "Stop"

# â”€â”€ Resolve paths â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
$ScriptDir  = $PSScriptRoot
$RepoRoot   = (Resolve-Path (Join-Path $ScriptDir "..")).Path
$ProjectDir = Join-Path $RepoRoot "project"
$DocsDir    = Join-Path $RepoRoot "docs"
$ScriptsDir = Join-Path $RepoRoot "scripts"
$EnvFile    = Join-Path $ProjectDir ".env"

# â”€â”€ Auto-detect Podman â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
if (-not $PodmanExe) {
    $candidates = @(
        "C:\Users\jpanerot\AppData\Local\Programs\Podman\podman.exe",
        "$env:LOCALAPPDATA\Programs\Podman\podman.exe",
        "$env:ProgramFiles\RedHat\Podman\podman.exe"
    )
    $found = Get-Command podman -ErrorAction SilentlyContinue
    if ($found) { $candidates = @($found.Source) + $candidates }
    foreach ($c in $candidates) {
        if ($c -and (Test-Path $c)) { $PodmanExe = $c; break }
    }
}
if (-not $SkipData -and (-not $PodmanExe -or -not (Test-Path $PodmanExe))) {
    Write-Error "[ERROR] podman.exe not found. Use -PodmanExe '<path>' or -SkipData."
}

# â”€â”€ Naming â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
$timestamp  = Get-Date -Format "yyyyMMdd_HHmmss"
$BackupName = "data-backup-$timestamp"
if (-not $OutputPath) {
    $OutputPath = Join-Path $RepoRoot "cycling-platform-backup-$timestamp.zip"
}

$TmpDir    = Join-Path $env:TEMP "cycling-bkp-$timestamp"
$BackupDir = "$TmpDir\project\backups\$BackupName"

Write-Host "=========================================================="
Write-Host "CYCLING PLATFORM -- MIGRATION BACKUP"
Write-Host "=========================================================="
Write-Host "[INFO] Repo root   : $RepoRoot"
Write-Host "[INFO] Output ZIP  : $OutputPath"
Write-Host "[INFO] Backup name : $BackupName"
Write-Host "[INFO] Staging dir : $TmpDir"
Write-Host ""

# â”€â”€ Create staging tree â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
New-Item -ItemType Directory -Path $TmpDir    | Out-Null
New-Item -ItemType Directory -Path $BackupDir | Out-Null

# â”€â”€ Helper: read a value from the .env file â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
function Get-EnvVar {
    param([string]$File, [string]$Key, [string]$Default = "")
    if (-not (Test-Path $File)) { return $Default }
    $line = (Get-Content $File -ErrorAction SilentlyContinue) |
        Where-Object { $_ -match "^\s*$([regex]::Escape($Key))\s*=" } |
        Select-Object -First 1
    if (-not $line) { return $Default }
    $val = ($line -split "=", 2)[1].Trim()
    if ($val.Length -ge 2 -and (($val[0] -eq '"' -and $val[-1] -eq '"') -or
                                 ($val[0] -eq "'" -and $val[-1] -eq "'"))) {
        $val = $val.Substring(1, $val.Length - 2)
    }
    return $val
}

# ==============================================================================
# STEP 1 â€” PostgreSQL backup
# ==============================================================================
if (-not $SkipData) {
    $pgUser = Get-EnvVar $EnvFile "POSTGRES_USER" "cycling"
    $pgDb   = Get-EnvVar $EnvFile "POSTGRES_DB"   "cycling_platform"
    $pgPass = Get-EnvVar $EnvFile "POSTGRES_PASSWORD"

    Write-Host "[INFO] === Step 1/4: PostgreSQL backup ==="
    $remoteDump = "/tmp/db_$timestamp.dump"
    $localDump  = "$BackupDir\database.dump"

    Write-Host "[INFO] Running pg_dump inside project_postgres_1 (format: custom)..."
    & $PodmanExe exec `
        -e "PGPASSWORD=$pgPass" `
        project_postgres_1 `
        pg_dump -U $pgUser -d $pgDb --no-owner --no-acl -F c -f $remoteDump
    if ($LASTEXITCODE -ne 0) {
        Write-Error "[ERROR] pg_dump failed. Make sure project_postgres_1 is running."
    }

    & $PodmanExe cp "project_postgres_1:$remoteDump" $localDump
    if ($LASTEXITCODE -ne 0) { Write-Error "[ERROR] podman cp (pg dump) failed." }

    & $PodmanExe exec project_postgres_1 rm -f $remoteDump | Out-Null

    $dumpMB = [math]::Round((Get-Item $localDump).Length / 1MB, 2)
    Write-Host "[INFO] database.dump: $dumpMB MB"

    # .env backup
    if (Test-Path $EnvFile) {
        Copy-Item $EnvFile "$BackupDir\env.backup"
        Write-Host "[INFO] .env saved as env.backup (SECRET_KEY preserved)."
    } else {
        Write-Warning "[WARN] .env not found -- backup will not contain credentials."
    }

    # ==============================================================================
    # STEP 2 â€” MinIO backup
    # ==============================================================================
    Write-Host ""
    Write-Host "[INFO] === Step 2/4: MinIO backup ==="
    $minioLocalPath = "$BackupDir\minio-data"
    New-Item -ItemType Directory -Path $minioLocalPath | Out-Null

    # Suppress stderr: MinIO may have empty /data on a fresh install
    $errFile = [System.IO.Path]::GetTempFileName()
    & $PodmanExe cp "project_minio_1:/data/." $minioLocalPath 2>$errFile | Out-Null
    $rcMinio = $LASTEXITCODE
    Remove-Item $errFile -ErrorAction SilentlyContinue

    if ($rcMinio -eq 0) {
        $minioCount = @(Get-ChildItem $minioLocalPath -Recurse -File -ErrorAction SilentlyContinue).Count
        Write-Host "[INFO] MinIO: $minioCount objects exported."
    } else {
        Write-Warning "[WARN] MinIO backup skipped (container not running or no data)."
    }

    # ==============================================================================
    # MANIFEST
    # ==============================================================================
    $manifestContent = @"
Juan Cycling Platform -- Migration Backup
==========================================
Date:     $timestamp
Source:   $env:COMPUTERNAME
Name:     $BackupName

FILES IN THIS BACKUP:
  database.dump    PostgreSQL dump (custom format, -F c)
  env.backup       Environment variables -- KEEP SECRET_KEY INTACT
  minio-data/      MinIO objects (Academy images and PDFs)
  MANIFEST.txt     This file

==============================================================
HOW TO DEPLOY WITH PODMAN (destination machine)
Start here: docs\INDEX.md
Full guide: docs\guia-definitiva.md
==============================================================

PREREQUISITES:
  - Podman 4.0+
  - Podman Compose
  - Verify: podman info && podman-compose version
STEPS:
  1. Unzip the cycling-platform-backup-*.zip

  2. Copy env.backup to project/.env:
       Windows:   copy project\backups\$BackupName\env.backup project\.env
       Linux/Mac: cp  project/backups/$BackupName/env.backup  project/.env
     Then edit project/.env to adjust passwords/ports if needed.
     IMPORTANT: keep the same SECRET_KEY to preserve Garmin/Intervals credentials.

   3. Build images and start the stack:
        cd project && podman-compose up -d --build
      (First build takes ~5-10 min; subsequent starts are instant)

   4. Wait until all services are healthy:
        podman-compose ps
      Expected: postgres, redis, minio, backend, celery-worker, celery-beat,
                frontend, nginx -- all Up/healthy.

   5. Apply database migrations:
        podman-compose exec backend alembic upgrade head

  6. Restore user data (run from project/ folder in WSL or Git Bash):
       cd project
       ./restore.sh $BackupName

   7. (Optional) Restore MinIO assets (Academy images/PDFs):
        Run from project/ folder in WSL or Git Bash:
        MINIO_CONTAINER=`$(podman ps --filter name=minio --format "{{.Names}}")
        podman cp backups/$BackupName/minio-data/. `$MINIO_CONTAINER:/data/
        podman restart `$MINIO_CONTAINER

  8. Access the platform:
       http://localhost:8080

DATA INCLUDED IN THIS BACKUP:
  - Users, athlete profiles, permissions
  - Training records (activity_records, activity_streams)
  - Body weight and composition (weight_entries)
  - Sleep records (sleep_records)
  - Fitness form (form_records: CTL/ATL/TSB)
  - Garmin / Intervals.icu credentials (encrypted with SECRET_KEY)
  - Academy content (Instagram posts, categories, articles)
  - MinIO assets (Instagram post images and PDFs)
  - Alembic migration state

SECURITY:
  SECRET_KEY in env.backup decrypts Garmin/Intervals.icu credentials.
  Store this ZIP in a secure location. Do NOT share publicly.
"@
    $manifestContent | Set-Content "$BackupDir\MANIFEST.txt" -Encoding UTF8
    Write-Host "[INFO] MANIFEST.txt written."
}

# ==============================================================================
# STEP 3 â€” Copy source code (project/)
# ==============================================================================
Write-Host ""
Write-Host "[INFO] === Step 3/4: Copying source code ==="

$projectDest = "$TmpDir\project"
# Note: $BackupDir is already inside $projectDest/backups/<name>
# Robocopy merges into existing destination tree; /XD backups excludes
# source project/backups/ so our freshly created backup subdir is preserved.

$rcArgs = @(
    $ProjectDir, $projectDest,
    "/E",                     # all subdirectories including empty
    "/NP", "/NFL", "/NDL", "/NJH", "/NJS",  # silent output
    "/XD",
        "node_modules", "__pycache__", ".vite", "dist", ".git",
        "backups",             # skip existing backups in source project/
        "deploy-bundle",
        ".mypy_cache", ".pytest_cache", ".ruff_cache", "htmlcov",
        ".next", "build", ".turbo",
    "/XF",
        "*.pyc", "*.pyo",
        "*.log",
        "tsconfig.tsbuildinfo",
        ".env",                # secrets travel via env.backup only
        "cycling-platform-images.tar",
        "cycling-platform-images.tar.gz",
        "*.tar", "*.tar.gz"
)

& robocopy @rcArgs | Out-Null
# Robocopy exit codes 0-7 are all non-fatal (0=nothing to copy, 1=files copied, etc.)
if ($LASTEXITCODE -gt 7) {
    Write-Warning "[WARN] robocopy exited with code $LASTEXITCODE (some files may be missing)."
} else {
    Write-Host "[INFO] project/ copied (excluded: node_modules, __pycache__, dist, .env, *.tar)."
}

# ==============================================================================
# STEP 4 â€” Copy docs/ and scripts/
# ==============================================================================
Write-Host "[INFO] Copying docs/ ..."
Copy-Item -Path $DocsDir -Destination "$TmpDir\docs" -Recurse -Force

Write-Host "[INFO] Copying scripts/ ..."
Copy-Item -Path $ScriptsDir -Destination "$TmpDir\scripts" -Recurse -Force

Write-Host "[INFO] docs/ and scripts/ copied."

# ==============================================================================
# COMPRESS
# ==============================================================================
Write-Host ""
Write-Host "[INFO] === Step 4/4: Compressing (Optimal) ==="
Write-Host "[INFO] This may take 30-90 seconds..."

if (Test-Path $OutputPath) { Remove-Item $OutputPath -Force }

Compress-Archive -Path "$TmpDir\*" -DestinationPath $OutputPath -CompressionLevel Optimal

# ==============================================================================
# CLEANUP + REPORT
# ==============================================================================
Remove-Item $TmpDir -Recurse -Force -ErrorAction SilentlyContinue

$zipBytes = (Get-Item $OutputPath).Length
$zipMB    = [math]::Round($zipBytes / 1MB, 1)

Write-Host ""
Write-Host "=========================================================="
Write-Host "BACKUP COMPLETED SUCCESSFULLY"
Write-Host "=========================================================="
Write-Host "[INFO] Output : $OutputPath"
Write-Host "[INFO] Size   : $zipMB MB"
Write-Host ""
Write-Host "QUICK DEPLOY REFERENCE (destination Podman machine):"
Write-Host "  1. Unzip the file"
Write-Host "  2. copy project\backups\$BackupName\env.backup project\.env"
Write-Host "  3. cd project && podman-compose up -d --build"
Write-Host "  4. podman-compose exec backend alembic upgrade head"
Write-Host "  5. (WSL) cd project && ./restore.sh $BackupName"
Write-Host "  Start here: docs\INDEX.md"
Write-Host "  Full guide: docs\guia-definitiva.md"
Write-Host "=========================================================="

