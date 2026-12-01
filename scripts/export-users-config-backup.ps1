param(
    [ValidateSet("podman", "docker")]
    [string]$Engine = "podman",
    [string]$BackupName = ""
)

$ErrorActionPreference = "Stop"

$ScriptFolder = $PSScriptRoot
$RepoRoot = (Resolve-Path (Join-Path $ScriptFolder "..")).Path
$ProjectDir = Join-Path $RepoRoot "project"
$ProjectBackupsDir = Join-Path $ProjectDir "backups"
$EnvFile = Join-Path $ProjectDir ".env"
$ComposeFile = Join-Path $ProjectDir "docker-compose.yml"
$timestamp = Get-Date -Format "yyyyMMdd-HHmmss"

if (-not $BackupName) {
    $BackupName = "users-config_$timestamp"
}

$BackupPath = Join-Path $ProjectBackupsDir $BackupName
$DumpPath = Join-Path $BackupPath "users-config.dump"
$ManifestPath = Join-Path $BackupPath "MANIFEST.txt"
$SecretKeyPath = Join-Path $BackupPath "secret-key.backup"
$tmpDumpPath = "/tmp/users-config.dump"

$tables = @(
    "public.users",
    "public.athlete_profiles",
    "public.user_permissions",
    "public.integration_credentials",
    "public.user_sync_configs",
    "public.wellness_config",
    "public.user_wellness_config",
    "public.ai_provider_keys",
    "public.ai_access_grants"
)

function Read-EnvFile {
    param([string]$Path)
    $values = @{}
    if (-not (Test-Path $Path)) {
        return $values
    }
    foreach ($line in Get-Content -Path $Path) {
        $trimmed = $line.Trim()
        if (-not $trimmed -or $trimmed.StartsWith("#")) {
            continue
        }
        $parts = $trimmed -split "=", 2
        $key = $parts[0].Trim()
        $value = if ($parts.Count -gt 1) { $parts[1].Trim() } else { "" }
        if ($value.Length -ge 2) {
            if (($value.StartsWith('"') -and $value.EndsWith('"')) -or ($value.StartsWith("'") -and $value.EndsWith("'"))) {
                $value = $value.Substring(1, $value.Length - 2)
            }
        }
        if ($key) {
            $values[$key] = $value
        }
    }
    return $values
}

function Get-EnvValue {
    param(
        [hashtable]$EnvMap,
        [string]$Name,
        [string]$Default = ""
    )
    if ($EnvMap.ContainsKey($Name) -and $null -ne $EnvMap[$Name] -and $EnvMap[$Name] -ne "") {
        return $EnvMap[$Name]
    }
    return $Default
}

if (-not (Test-Path $EnvFile)) {
    throw "[ERROR] Missing .env file at $EnvFile"
}

New-Item -ItemType Directory -Path $ProjectBackupsDir -Force | Out-Null
if (Test-Path $BackupPath) {
    Remove-Item $BackupPath -Recurse -Force
}
New-Item -ItemType Directory -Path $BackupPath -Force | Out-Null

$EnvMap = Read-EnvFile -Path $EnvFile
$PostgresUser = Get-EnvValue -EnvMap $EnvMap -Name "POSTGRES_USER" -Default "cycling"
$PostgresPassword = Get-EnvValue -EnvMap $EnvMap -Name "POSTGRES_PASSWORD" -Default "changeme"
$PostgresDb = Get-EnvValue -EnvMap $EnvMap -Name "POSTGRES_DB" -Default "cycling_platform"
$SecretKey = Get-EnvValue -EnvMap $EnvMap -Name "SECRET_KEY"

Write-Host "[INFO] Exporting users/config backup '$BackupName' using $Engine..."

if ($Engine -eq "docker") {
    $containerId = (& docker compose -f $ComposeFile ps -q postgres).Trim()
    if (-not $containerId) {
        throw "[ERROR] Docker postgres service is not running. Start the stack first."
    }

    & docker exec $containerId rm -f $tmpDumpPath | Out-Null
    $dumpArgs = @(
        "exec", $containerId,
        "env", "PGPASSWORD=$PostgresPassword",
        "pg_dump", "-U", $PostgresUser, "-d", $PostgresDb,
        "--data-only", "--no-owner", "--no-acl", "-F", "c", "-f", $tmpDumpPath
    )
    foreach ($table in $tables) {
        $dumpArgs += @("-t", $table)
    }
    & docker @dumpArgs
    if ($LASTEXITCODE -ne 0) {
        throw "[ERROR] Failed to export users/config backup with docker."
    }
    & docker cp "${containerId}:$tmpDumpPath" $DumpPath
    if ($LASTEXITCODE -ne 0) {
        throw "[ERROR] Failed to copy users/config dump from docker container."
    }
    & docker exec $containerId rm -f $tmpDumpPath | Out-Null
} else {
    $containerName = "cycling-platform-postgres"
    $runningNames = @(& podman ps --format "{{.Names}}")
    if ($runningNames -notcontains $containerName) {
        throw "[ERROR] Podman postgres container '$containerName' is not running. Start the stack first."
    }

    & podman exec $containerName rm -f $tmpDumpPath | Out-Null
    $dumpArgs = @(
        "exec", $containerName,
        "env", "PGPASSWORD=$PostgresPassword",
        "pg_dump", "-U", $PostgresUser, "-d", $PostgresDb,
        "--data-only", "--no-owner", "--no-acl", "-F", "c", "-f", $tmpDumpPath
    )
    foreach ($table in $tables) {
        $dumpArgs += @("-t", $table)
    }
    & podman @dumpArgs
    if ($LASTEXITCODE -ne 0) {
        throw "[ERROR] Failed to export users/config backup with podman."
    }
    & podman cp "${containerName}:$tmpDumpPath" $DumpPath
    if ($LASTEXITCODE -ne 0) {
        throw "[ERROR] Failed to copy users/config dump from podman container."
    }
    & podman exec $containerName rm -f $tmpDumpPath | Out-Null
}

if ($SecretKey) {
    Set-Content -Path $SecretKeyPath -Value "SECRET_KEY=$SecretKey" -Encoding ascii
}

@(
    "Juan Cycling Platform - Users/Config Backup",
    "==========================================",
    "Created: $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')",
    "Engine:  $Engine",
    "Database: $PostgresDb",
    "",
    "Included tables:",
    "  - users",
    "  - athlete_profiles",
    "  - user_permissions",
    "  - integration_credentials",
    "  - user_sync_configs",
    "  - wellness_config",
    "  - user_wellness_config",
    "  - ai_provider_keys",
    "  - ai_access_grants",
    "",
    "Restore after deploying from source code with:",
    "  .\\scripts\\restore-users-config-backup.ps1 -Engine docker -BackupName $BackupName"
) | Set-Content -Path $ManifestPath -Encoding ascii

$dumpSizeMb = [math]::Round((Get-Item $DumpPath).Length / 1MB, 2)
Write-Host "[OK] Backup created at $BackupPath ($dumpSizeMb MB)"
