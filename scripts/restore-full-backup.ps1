# ==============================================================================
# RESTORE FULL BACKUP
# ==============================================================================
# Restores a complete Juan Cycling Platform backup (users, training data,
# sleep, form, weight, etc.) into a running Docker or Podman stack.
#
# The backup must contain:
#   - database.dump   (pg_dump custom-format)
#   - env.backup      (original .env with SECRET_KEY)
#
# Usage:
#   .\scripts\restore-full-backup.ps1 -BackupName backup_20260703_125156
#   .\scripts\restore-full-backup.ps1 -BackupName backup_20260703_125156 -Engine docker
#   .\scripts\restore-full-backup.ps1 -BackupName backup_20260703_125156 -Engine podman
#
# Prerequisites:
#   - Stack must be running (at least postgres service is healthy)
#   - The SECRET_KEY in your current .env must match env.backup to decrypt
#     Garmin / Intervals.icu credentials. If it differs, you will need to
#     re-enter those credentials manually in the UI.
# ==============================================================================

param(
    [ValidateSet("podman", "docker")]
    [string]$Engine = "docker",
    [string]$BackupName = "",
    [switch]$Force
)

$ErrorActionPreference = "Stop"

$ScriptFolder  = $PSScriptRoot
$RepoRoot      = (Resolve-Path (Join-Path $ScriptFolder "..")).Path
$ProjectDir    = Join-Path $RepoRoot "project"
$BackupsDir    = Join-Path $ProjectDir "backups"
$EnvFile       = Join-Path $ProjectDir ".env"
$ComposeFile   = Join-Path $ProjectDir "docker-compose.yml"
$TmpDump       = "/tmp/full-restore.dump"

# ------------------------------------------------------------------------------
# List available backups when no argument provided
# ------------------------------------------------------------------------------
if (-not $BackupName) {
    Write-Host "Available full backups:"
    if (Test-Path $BackupsDir) {
        Get-ChildItem -Path $BackupsDir -Directory -Force |
            Where-Object { $_.Name -like "backup_*" } |
            Sort-Object LastWriteTime -Descending |
            ForEach-Object { Write-Host "  $($_.Name)" }
    } else {
        Write-Host "  (none - backups/ directory not found)"
    }
    Write-Host ""
    Write-Host "Usage: .\scripts\restore-full-backup.ps1 -BackupName backup_YYYYMMDD_HHMMSS"
    exit 0
}

$BackupPath = Join-Path $BackupsDir $BackupName
$DumpPath   = Join-Path $BackupPath "database.dump"
$EnvBackup  = Join-Path $BackupPath "env.backup"

if (-not (Test-Path $DumpPath)) {
    throw "[ERROR] database.dump not found at: $DumpPath"
}

# ------------------------------------------------------------------------------
# Read .env helper
# ------------------------------------------------------------------------------
function Read-EnvFile {
    param([string]$Path)
    $values = @{}
    if (-not (Test-Path $Path)) { return $values }
    foreach ($line in Get-Content -Path $Path) {
        $t = $line.Trim()
        if (-not $t -or $t.StartsWith("#")) { continue }
        $parts = $t -split "=", 2
        $k = $parts[0].Trim()
        $v = if ($parts.Count -gt 1) { $parts[1].Trim() } else { "" }
        if ($v.Length -ge 2 -and (($v.StartsWith('"') -and $v.EndsWith('"')) -or ($v.StartsWith("'") -and $v.EndsWith("'")))) {
            $v = $v.Substring(1, $v.Length - 2)
        }
        if ($k) { $values[$k] = $v }
    }
    return $values
}

function Get-EnvVal {
    param([hashtable]$Map, [string]$Name, [string]$Default = "")
    if ($Map.ContainsKey($Name) -and $Map[$Name] -ne "") { return $Map[$Name] }
    return $Default
}

if (-not (Test-Path $EnvFile)) {
    throw "[ERROR] .env not found at $EnvFile. Copy env.backup from the backup folder and rename it to .env"
}
$env = Read-EnvFile -Path $EnvFile
$PgUser   = Get-EnvVal -Map $env -Name "POSTGRES_USER"     -Default "cycling"
$PgPass   = Get-EnvVal -Map $env -Name "POSTGRES_PASSWORD" -Default "changeme"
$PgDb     = Get-EnvVal -Map $env -Name "POSTGRES_DB"       -Default "cycling_platform"
$CurrentKey = Get-EnvVal -Map $env -Name "SECRET_KEY"

# ------------------------------------------------------------------------------
# SECRET_KEY mismatch warning
# ------------------------------------------------------------------------------
if (Test-Path $EnvBackup) {
    $backupEnv = Read-EnvFile -Path $EnvBackup
    $BackupKey = Get-EnvVal -Map $backupEnv -Name "SECRET_KEY"
    if ($BackupKey -and $CurrentKey -and $BackupKey -ne $CurrentKey) {
        Write-Warning "SECRET_KEY mismatch detected."
        Write-Warning "Garmin / Intervals.icu credentials will NOT decrypt after restore."
        Write-Warning "To preserve them, copy SECRET_KEY from env.backup into your .env:"
        Write-Warning "  SECRET_KEY=$BackupKey"
        Write-Host ""
        if (-not $Force) {
            $ans = Read-Host "Continue anyway? Credentials will be unusable [y/N]"
            if ($ans -notmatch "^[yY]$") { Write-Host "Aborted."; exit 0 }
        }
    }
}

# ------------------------------------------------------------------------------
# Confirmation prompt
# ------------------------------------------------------------------------------
if (-not $Force) {
    Write-Host "=== Juan Cycling Platform — Full Restore ==="
    Write-Host "Backup:   $BackupPath"
    Write-Host "Engine:   $Engine"
    Write-Host "Database: $PgDb"
    Write-Host ""
    Write-Host "WARNING: This will DROP and RECREATE the entire database."
    Write-Host "All existing data will be permanently replaced."
    Write-Host ""
    $ans = Read-Host "Continue? [y/N]"
    if ($ans -notmatch "^[yY]$") { Write-Host "Aborted."; exit 0 }
}

# ------------------------------------------------------------------------------
# Helper: run SQL in postgres container
# ------------------------------------------------------------------------------
function Invoke-PgSql {
    param([string]$Container, [string]$Sql, [switch]$AllowFail)
    if ($Engine -eq "docker") {
        & docker exec $Container env "PGPASSWORD=$PgPass" psql -U $PgUser -d postgres -c $Sql
    } else {
        & podman exec $Container env "PGPASSWORD=$PgPass" psql -U $PgUser -d postgres -c $Sql
    }
    if ($LASTEXITCODE -ne 0 -and -not $AllowFail) {
        throw "[ERROR] SQL command failed (exit $LASTEXITCODE)"
    }
}

# ------------------------------------------------------------------------------
# Get postgres container
# ------------------------------------------------------------------------------
if ($Engine -eq "docker") {
    $containerId = (& docker compose -f $ComposeFile ps -q postgres 2>&1).Trim()
    if (-not $containerId) {
        throw "[ERROR] Postgres container is not running. Start the stack first: .\scripts\script-maestro.ps1 -Engine docker -Action up"
    }
    Write-Host "[1/4] Terminating active connections..."
    $termSql = "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname='$PgDb' AND pid <> pg_backend_pid();"
    & docker exec $containerId env "PGPASSWORD=$PgPass" psql -U $PgUser -d postgres -c $termSql 2>&1 | Out-Null

    Write-Host "[2/4] Dropping and recreating database..."
    & docker exec $containerId env "PGPASSWORD=$PgPass" psql -U $PgUser -d postgres `
        -c "DROP DATABASE IF EXISTS $PgDb;" `
        -c "CREATE DATABASE $PgDb OWNER $PgUser;" | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "[ERROR] Failed to recreate database." }

    Write-Host "[3/4] Copying dump into container and restoring..."
    & docker exec $containerId rm -f $TmpDump 2>&1 | Out-Null
    & docker cp $DumpPath "${containerId}:$TmpDump"
    if ($LASTEXITCODE -ne 0) { throw "[ERROR] docker cp failed." }

    & docker exec $containerId env "PGPASSWORD=$PgPass" pg_restore `
        -U $PgUser -d $PgDb --no-owner --no-acl $TmpDump
    if ($LASTEXITCODE -ne 0) { throw "[ERROR] pg_restore failed." }
    & docker exec $containerId rm -f $TmpDump 2>&1 | Out-Null

    Write-Host "[4/4] Restarting application services..."
    & docker compose -f $ComposeFile restart backend celery-worker celery-beat 2>&1 | Out-Null

} else {
    # Podman
    $containerName = "cycling-platform-postgres"
    $running = @(& podman ps --format "{{.Names}}")
    if ($running -notcontains $containerName) {
        throw "[ERROR] Podman postgres container '$containerName' is not running."
    }

    Write-Host "[1/4] Terminating active connections..."
    $termSql = "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname='$PgDb' AND pid <> pg_backend_pid();"
    & podman exec $containerName env "PGPASSWORD=$PgPass" psql -U $PgUser -d postgres -c $termSql 2>&1 | Out-Null

    Write-Host "[2/4] Dropping and recreating database..."
    & podman exec $containerName env "PGPASSWORD=$PgPass" psql -U $PgUser -d postgres `
        -c "DROP DATABASE IF EXISTS $PgDb;" `
        -c "CREATE DATABASE $PgDb OWNER $PgUser;" | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "[ERROR] Failed to recreate database." }

    Write-Host "[3/4] Copying dump into container and restoring..."
    & podman exec $containerName rm -f $TmpDump 2>&1 | Out-Null
    & podman cp $DumpPath "${containerName}:$TmpDump"
    if ($LASTEXITCODE -ne 0) { throw "[ERROR] podman cp failed." }

    & podman exec $containerName env "PGPASSWORD=$PgPass" pg_restore `
        -U $PgUser -d $PgDb --no-owner --no-acl $TmpDump
    if ($LASTEXITCODE -ne 0) { throw "[ERROR] pg_restore failed." }
    & podman exec $containerName rm -f $TmpDump 2>&1 | Out-Null

    Write-Host "[4/4] Restarting application services..."
    & podman restart cycling-platform-backend cycling-platform-celery-worker cycling-platform-celery-beat 2>&1 | Out-Null
}

Write-Host ""
Write-Host "=== Restore completed ==="
Write-Host ""
Write-Host "Login with the credentials from the original system:"
Write-Host "  Admin: roval@xfragil.org  (password unchanged from backup)"
Write-Host ""
Write-Host "If Garmin / Intervals.icu credentials do not work, go to:"
Write-Host "  Profile -> Integrations -> re-enter your Garmin and Intervals.icu credentials"
