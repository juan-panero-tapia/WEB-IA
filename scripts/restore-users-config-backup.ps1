param(
    [ValidateSet("podman", "docker")]
    [string]$Engine = "docker",
    [string]$BackupName = "",
    [switch]$Force
)

$ErrorActionPreference = "Stop"

$ScriptFolder = $PSScriptRoot
$RepoRoot = (Resolve-Path (Join-Path $ScriptFolder "..")).Path
$ProjectDir = Join-Path $RepoRoot "project"
$ProjectBackupsDir = Join-Path $ProjectDir "backups"
$EnvFile = Join-Path $ProjectDir ".env"
$ComposeFile = Join-Path $ProjectDir "docker-compose.yml"
$tmpDumpPath = "/tmp/users-config.dump"

if (-not $BackupName) {
    $available = @()
    if (Test-Path $ProjectBackupsDir) {
        $available = Get-ChildItem -Path $ProjectBackupsDir -Directory -Force |
            Where-Object { $_.Name -like "users-config_*" } |
            Sort-Object LastWriteTime -Descending |
            Select-Object -ExpandProperty Name
    }
    if ($available.Count -eq 0) {
        throw "[ERROR] No users-config_* backup was found in $ProjectBackupsDir"
    }
    throw "[ERROR] Please provide -BackupName. Available backups: $($available -join ', ')"
}

$BackupPath = Join-Path $ProjectBackupsDir $BackupName
$DumpPath = Join-Path $BackupPath "users-config.dump"
$SecretKeyPath = Join-Path $BackupPath "secret-key.backup"

if (-not (Test-Path $DumpPath)) {
    throw "[ERROR] Backup dump not found at $DumpPath"
}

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

$EnvMap = Read-EnvFile -Path $EnvFile
$PostgresUser = Get-EnvValue -EnvMap $EnvMap -Name "POSTGRES_USER" -Default "cycling"
$PostgresPassword = Get-EnvValue -EnvMap $EnvMap -Name "POSTGRES_PASSWORD" -Default "changeme"
$PostgresDb = Get-EnvValue -EnvMap $EnvMap -Name "POSTGRES_DB" -Default "cycling_platform"
$CurrentSecretKey = Get-EnvValue -EnvMap $EnvMap -Name "SECRET_KEY"

if ((Test-Path $SecretKeyPath) -and $CurrentSecretKey) {
    $BackupSecretKey = (Get-Content $SecretKeyPath | Select-Object -First 1).Trim()
    if ($BackupSecretKey -and $BackupSecretKey -ne "SECRET_KEY=$CurrentSecretKey") {
        Write-Warning "SECRET_KEY does not match the backup. User login will work, but saved integration credentials will not decrypt."
    }
}

$occupancySql = @"
SELECT EXISTS (
    SELECT 1 FROM public.activity_records LIMIT 1
    UNION ALL SELECT 1 FROM public.activity_streams LIMIT 1
    UNION ALL SELECT 1 FROM public.weight_entries LIMIT 1
    UNION ALL SELECT 1 FROM public.wellness_entries LIMIT 1
    UNION ALL SELECT 1 FROM public.sleep_records LIMIT 1
    UNION ALL SELECT 1 FROM public.form_records LIMIT 1
    UNION ALL SELECT 1 FROM public.sync_jobs LIMIT 1
) AS has_domain_data;
"@

$clearSql = @"
DELETE FROM public.integration_credentials;
DELETE FROM public.user_sync_configs;
DELETE FROM public.user_wellness_config;
DELETE FROM public.user_permissions;
DELETE FROM public.athlete_profiles;
DELETE FROM public.wellness_config;
DELETE FROM public.users;
"@

if ($Engine -eq "docker") {
    $containerId = (& docker compose -f $ComposeFile ps -q postgres).Trim()
    if (-not $containerId) {
        throw "[ERROR] Docker postgres service is not running. Start the stack first with source code deployment."
    }

    $hasDomainData = (& docker exec $containerId env PGPASSWORD=$PostgresPassword psql -U $PostgresUser -d $PostgresDb -t -A -c $occupancySql).Trim()
    if (($hasDomainData -eq "t" -or $hasDomainData -eq "true") -and -not $Force) {
        throw "[ERROR] Target database already contains domain data. Aborting targeted auth/config restore. Use a fresh database or pass -Force if you really want to replace auth/config tables only."
    }

    & docker exec $containerId env PGPASSWORD=$PostgresPassword psql -v ON_ERROR_STOP=1 -U $PostgresUser -d $PostgresDb -c $clearSql
    if ($LASTEXITCODE -ne 0) {
        throw "[ERROR] Failed to clear target auth/config tables."
    }
    & docker exec $containerId rm -f $tmpDumpPath | Out-Null
    & docker cp $DumpPath "${containerId}:$tmpDumpPath"
    if ($LASTEXITCODE -ne 0) {
        throw "[ERROR] Failed to copy backup dump into docker container."
    }
    & docker exec $containerId env PGPASSWORD=$PostgresPassword pg_restore -U $PostgresUser -d $PostgresDb --data-only --no-owner --no-acl --disable-triggers $tmpDumpPath
    if ($LASTEXITCODE -ne 0) {
        throw "[ERROR] Failed to restore users/config backup into docker target."
    }
    & docker exec $containerId rm -f $tmpDumpPath | Out-Null
    & docker compose -f $ComposeFile restart backend celery-worker celery-beat | Out-Null
} else {
    $containerName = "cycling-platform-postgres"
    $runningNames = @(& podman ps --format "{{.Names}}")
    if ($runningNames -notcontains $containerName) {
        throw "[ERROR] Podman postgres container '$containerName' is not running."
    }

    $hasDomainData = (& podman exec $containerName env PGPASSWORD=$PostgresPassword psql -U $PostgresUser -d $PostgresDb -t -A -c $occupancySql).Trim()
    if (($hasDomainData -eq "t" -or $hasDomainData -eq "true") -and -not $Force) {
        throw "[ERROR] Target database already contains domain data. Aborting targeted auth/config restore. Use a fresh database or pass -Force if you really want to replace auth/config tables only."
    }

    & podman exec $containerName env PGPASSWORD=$PostgresPassword psql -v ON_ERROR_STOP=1 -U $PostgresUser -d $PostgresDb -c $clearSql
    if ($LASTEXITCODE -ne 0) {
        throw "[ERROR] Failed to clear target auth/config tables."
    }
    & podman exec $containerName rm -f $tmpDumpPath | Out-Null
    & podman cp $DumpPath "${containerName}:$tmpDumpPath"
    if ($LASTEXITCODE -ne 0) {
        throw "[ERROR] Failed to copy backup dump into podman container."
    }
    & podman exec $containerName env PGPASSWORD=$PostgresPassword pg_restore -U $PostgresUser -d $PostgresDb --data-only --no-owner --no-acl --disable-triggers $tmpDumpPath
    if ($LASTEXITCODE -ne 0) {
        throw "[ERROR] Failed to restore users/config backup into podman target."
    }
    & podman exec $containerName rm -f $tmpDumpPath | Out-Null
    & podman restart cycling-platform-backend cycling-platform-celery-worker cycling-platform-celery-beat | Out-Null
}

Write-Host "[OK] Users/config backup '$BackupName' restored successfully."
