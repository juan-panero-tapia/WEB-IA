# ==============================================================================
# PACKAGE DEPLOY BUNDLE LITE
# ==============================================================================
# Creates a lightweight deployment bundle containing ONLY source code,
# configuration, docs, and scripts. No container images included.
#
# The bundle can be used to rebuild and deploy the platform from scratch
# using: .\scripts\script-maestro.ps1 -Action up -Source code
# ==============================================================================

param(
    [string]$OutputDir = "",
    [string]$FullDataBackup = "",
    [string]$UsersConfigBackup = "",
    [switch]$NoMigrationData,
    [switch]$NoZip
)

$ErrorActionPreference = "Stop"

$ScriptFolder = $PSScriptRoot
$RepoRoot = (Resolve-Path (Join-Path $ScriptFolder "..")).Path
$ProjectDir = Join-Path $RepoRoot "project"
$ProjectBackupsDir = Join-Path $ProjectDir "backups"
$timestamp = Get-Date -Format "yyyyMMdd-HHmmss"

if (-not $OutputDir) {
    $OutputDir = Join-Path $RepoRoot "deploy-bundle-lite"
}

# ------------------------------------------------------------------------------
# 1. Clean previous bundle
# ------------------------------------------------------------------------------
if (Test-Path $OutputDir) {
    Write-Host "[INFO] Removing previous bundle at $OutputDir..."
    Remove-Item $OutputDir -Recurse -Force
}

New-Item -ItemType Directory -Path $OutputDir | Out-Null
$bundleProjectDir = Join-Path $OutputDir "project"
New-Item -ItemType Directory -Path $bundleProjectDir | Out-Null

Write-Host "[INFO] Building deploy-bundle-lite at $OutputDir"

# ------------------------------------------------------------------------------
# 2. Copy project directories (excluding heavy artifacts)
# ------------------------------------------------------------------------------

# --- Backend ---
$backendSrc = Join-Path $ProjectDir "backend"
$backendDst = Join-Path $bundleProjectDir "backend"

Write-Host "[INFO] Copying backend..."
Copy-Item -Path $backendSrc -Destination $backendDst -Recurse -Force

# Remove __pycache__ directories
Get-ChildItem -Path $backendDst -Directory -Recurse -Force -Filter "__pycache__" |
    ForEach-Object { Remove-Item $_.FullName -Recurse -Force }

# Remove .pyc files
Get-ChildItem -Path $backendDst -File -Recurse -Force -Filter "*.pyc" |
    ForEach-Object { Remove-Item $_.FullName -Force }

# Remove .env if accidentally copied inside backend
$backendEnv = Join-Path $backendDst ".env"
if (Test-Path $backendEnv) { Remove-Item $backendEnv -Force }

# --- Frontend ---
$frontendSrc = Join-Path $ProjectDir "frontend"
$frontendDst = Join-Path $bundleProjectDir "frontend"

Write-Host "[INFO] Copying frontend (skipping node_modules, .vite)..."
# Use robocopy to exclude heavy dirs at copy time (avoids copy-then-delete of 146 MB node_modules)
& robocopy $frontendSrc $frontendDst /E /XD node_modules .vite /XF tsconfig.tsbuildinfo /NFL /NDL /NJH /NJS | Out-Null

# --- Nginx ---
$nginxSrc = Join-Path $ProjectDir "nginx"
$nginxDst = Join-Path $bundleProjectDir "nginx"
if (Test-Path $nginxSrc) {
    Write-Host "[INFO] Copying nginx config..."
    Copy-Item -Path $nginxSrc -Destination $nginxDst -Recurse -Force
}

# --- Planning docs ---
$planningDocsSrc = Join-Path $ProjectDir "planning"
$planningDocsDst = Join-Path $bundleProjectDir "planning"
if (Test-Path $planningDocsSrc) {
    Write-Host "[INFO] Copying planning docs..."
    Copy-Item -Path $planningDocsSrc -Destination $planningDocsDst -Recurse -Force
}

# --- Project root files ---
$projectRootFiles = @(
    ".env.example",
    "docker-compose.yml",
    "docker-compose.dev.yml",
    "backup.sh",
    "restore.sh",
    "setup.sh"
)
# NOTE: 'prompt' (dev scratchpad) and 'sleep_debug.py' are intentionally excluded

foreach ($f in $projectRootFiles) {
    $src = Join-Path $ProjectDir $f
    if (Test-Path $src) {
        Copy-Item -Path $src -Destination $bundleProjectDir -Force
    }
}

$selectedFullBackup = $null
$selectedBackup = $null

if (-not $NoMigrationData) {
    # --- Backups directory (copy the latest full backup when available) ---
    $backupsDst = Join-Path $bundleProjectDir "backups"
    New-Item -ItemType Directory -Path $backupsDst -Force | Out-Null

    if ($FullDataBackup) {
        $candidate = Join-Path $ProjectBackupsDir $FullDataBackup
        if (-not (Test-Path $candidate)) {
            throw "[ERROR] Requested full backup was not found: $candidate"
        }
        $selectedFullBackup = Get-Item $candidate
    } elseif (Test-Path $ProjectBackupsDir) {
        $selectedFullBackup = Get-ChildItem -Path $ProjectBackupsDir -Directory -Force -ErrorAction SilentlyContinue |
            Where-Object { $_.Name -like "backup_*" } |
            Sort-Object LastWriteTime -Descending |
            Select-Object -First 1
    }

    if ($UsersConfigBackup) {
        $candidate = Join-Path $ProjectBackupsDir $UsersConfigBackup
        if (-not (Test-Path $candidate)) {
            throw "[ERROR] Requested users/config backup was not found: $candidate"
        }
        $selectedBackup = Get-Item $candidate
    } elseif (-not $selectedFullBackup -and (Test-Path $ProjectBackupsDir)) {
        $selectedBackup = Get-ChildItem -Path $ProjectBackupsDir -Directory -Force -ErrorAction SilentlyContinue |
            Where-Object { $_.Name -like "users-config_*" } |
            Sort-Object LastWriteTime -Descending |
            Select-Object -First 1
    }

    if ($selectedFullBackup) {
        Write-Host "[INFO] Copying full app backup: $($selectedFullBackup.Name)"
        Copy-Item -Path $selectedFullBackup.FullName -Destination $backupsDst -Recurse -Force
    }

    if ($selectedBackup) {
        Write-Host "[INFO] Copying lightweight users/config backup: $($selectedBackup.Name)"
        Copy-Item -Path $selectedBackup.FullName -Destination $backupsDst -Recurse -Force
    } elseif (-not $selectedFullBackup) {
        Write-Host "[WARN] No backup_* or users-config_* backup found. Bundle will be created without migration data."
    }
} else {
    Write-Host "[INFO] Skipping project/backups migration data by request."
}

# ------------------------------------------------------------------------------
# 3. Copy root-level docs and scripts (portable knowledge only)
# ------------------------------------------------------------------------------

# Root docs/
$rootDocsSrc = Join-Path $RepoRoot "docs"
if (Test-Path $rootDocsSrc) {
    Write-Host "[INFO] Copying root docs..."
    $rootDocsDst = Join-Path $OutputDir "docs"
    New-Item -ItemType Directory -Path $rootDocsDst -Force | Out-Null

    # Whitelist: only portable knowledge docs (.md) and deployment notes.
    # Excluded: data artifacts (.sql, .csv, .json, .txt analysis, .png, .jpg, .ipynb, temp files)
    # Note: profile.json is also excluded â€” it contains a plaintext API key (icu_api_key).
    Get-ChildItem -Path $rootDocsSrc -Recurse -File -Force | Where-Object {
        ($_.Extension -eq ".md") -or ($_.Name -eq "despliegue.txt")
    } | ForEach-Object {
        $relativePath = $_.FullName.Substring($rootDocsSrc.Length + 1)
        $destinationPath = Join-Path $rootDocsDst $relativePath
        $destinationDir = Split-Path -Parent $destinationPath
        New-Item -ItemType Directory -Path $destinationDir -Force | Out-Null
        Copy-Item -Path $_.FullName -Destination $destinationPath -Force
    }
}

# scripts/ (exclude cache, legacy, one-time utilities)
Write-Host "[INFO] Copying scripts (skipping __pycache__, scripts_legacy, one-time utilities)..."
$scriptsDst = Join-Path $OutputDir "scripts"
& robocopy $ScriptFolder $scriptsDst /E `
    /XD __pycache__ scripts_legacy `
    /XF _reorganize.ps1 `
        fix_unicode.py fix_unicode2.py fix_password.py `
        test_import.py extract_pdfs.py `
        generate_data_forma_20260531.py generate_informe_forma_20260531.py `
    /NFL /NDL /NJH /NJS | Out-Null

# ------------------------------------------------------------------------------
# 4. Summary of what is included / excluded
# ------------------------------------------------------------------------------

# Count files
$fileCount = (Get-ChildItem -Path $OutputDir -File -Recurse -Force).Count
$dirCount = (Get-ChildItem -Path $OutputDir -Directory -Recurse -Force).Count

Write-Host ""
Write-Host "=========================================================="
Write-Host "DEPLOY BUNDLE LITE - SUMMARY"
Write-Host "=========================================================="
Write-Host "[OK] Files:       $fileCount"
Write-Host "[OK] Directories: $dirCount"
Write-Host ""
Write-Host "INCLUDED:"
Write-Host "  - project/backend     (source, Containerfile/Dockerfile, alembic, requirements, report generators)"
Write-Host "  - project/frontend    (source, Containerfile/Dockerfile - all modules: training, reports, wellness, form, sleep, academy)"
Write-Host "  - project/nginx       (nginx.conf)"
Write-Host "  - docs/               (canonical project documentation; start at docs/INDEX.md)"
Write-Host "  - project/planning    (DEVELOPMENT_PLAN, PRODUCT_VISION)"
Write-Host "  - project configs     (.env.example, compose files, setup/backup/restore)"
if ($selectedFullBackup) {
    Write-Host "  - project/backups/$($selectedFullBackup.Name) (full app backup: users, trainings, streams, sleep, form, env)"
} elseif ($selectedBackup) {
    Write-Host "  - project/backups/$($selectedBackup.Name) (users + auth/config migration backup)"
} elseif ($NoMigrationData) {
    Write-Host "  - project/backups     (omitted by request for minimum-size source-only export)"
} else {
    Write-Host "  - project/backups     (empty placeholder only)"
}
Write-Host "  - docs/               (canonical .md knowledge files + despliegue.txt)"
Write-Host "  - scripts/            (script-maestro, package, backup/restore, PDF generators)"
Write-Host ""
Write-Host "EXCLUDED:"
Write-Host "  - Container images    (no .tar / .tar.gz)"
Write-Host "  - node_modules/       (npm install on target)"
Write-Host "  - __pycache__/        (regenerated at runtime)"
Write-Host "  - .env                (secrets - only .env.example and optional secret-key.backup)"
Write-Host "  - .git/               (no repo history)"
Write-Host "  - *.pyc               (compiled bytecode)"
Write-Host "  - prompt              (dev scratchpad note)"
Write-Host "  - sleep_debug.py      (debug utility)"
Write-Host "  - docs/ data artifacts (.sql, .csv, .json, .png, .ipynb, analysis .txt)"
Write-Host "  - docs/profile.json   (contains plaintext API key - security)"
Write-Host "  - scripts/__pycache__ (bytecode)"
Write-Host "  - scripts_legacy/     (legacy scripts)"
Write-Host "  - scripts one-time    (fix_unicode, fix_password, test_import, extract_pdfs, _reorganize)"
Write-Host "=========================================================="

# ------------------------------------------------------------------------------
# 5. Create zip
# ------------------------------------------------------------------------------
if (-not $NoZip) {
    $zipPath = Join-Path $RepoRoot ("deploy-bundle-lite-{0}.zip" -f $timestamp)

    if (Test-Path $zipPath) {
        Remove-Item $zipPath -Force
    }

    Write-Host ""
    Write-Host "[INFO] Compressing to $zipPath..."
    Compress-Archive -Path (Join-Path $OutputDir "*") -DestinationPath $zipPath -CompressionLevel Optimal

    $zipSize = [math]::Round((Get-Item $zipPath).Length / 1MB, 1)
    Write-Host "[OK] Zip created: $zipPath ($zipSize MB)"
}

Write-Host ""
Write-Host "[DONE] Deploy bundle lite ready."

