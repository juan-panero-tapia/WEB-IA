# ==============================================================================
# CYCLE PLATFORM - MASTER DEPLOYMENT SCRIPT
# ==============================================================================
# This script manages the complete container lifecycle of the cycling platform
# utilizing Docker (via compose) or Podman (via native commands, without compose).
# Supports both Production and Development (-Dev) environments.
#
# Language Standard: 100% English. No emojis used in code or output.
# ==============================================================================

param(
    [ValidateSet("podman", "docker")]
    [string]$Engine = "podman",

    [ValidateSet("up", "down", "restart", "status", "load-images", "export-images", "seed", "purge-images", "purge-volumes", "purge-all", "build")]
    [string]$Action = "up",

    [ValidateSet("bundle", "code")]
    [string]$Source = "bundle",

    [int]$Port = 0,

    [switch]$RemoveVolumes,

    [switch]$DevSeed,

    [switch]$Dev,

    [switch]$NoCache
)

$ErrorActionPreference = "Stop"

# ------------------------------------------------------------------------------
# HELPER FUNCTIONS
# ------------------------------------------------------------------------------

# Resolve project paths and configuration
$ScriptFolder = $PSScriptRoot
$RepoRoot = (Resolve-Path (Join-Path $ScriptFolder "..")).Path
$ProjectDir = (Resolve-Path (Join-Path $ScriptFolder "..\project")).Path
$EnvFile = Join-Path $ProjectDir ".env"
$EnvExample = Join-Path $ProjectDir ".env.example"
$BackendDir = Join-Path $ProjectDir "backend"
$FrontendDir = Join-Path $ProjectDir "frontend"
$NginxConfig = Join-Path $ProjectDir "nginx\nginx.conf"
$RootDocsDir = Join-Path $RepoRoot "docs"
$RootScriptsDir = Join-Path $RepoRoot "scripts"
$GarminStreamsDir = Join-Path $RepoRoot "academia\entrenos\garmin_zip_streams"
$BundleDir = Join-Path $RepoRoot "deploy-bundle"

# Verify Nginx configuration path exists
if ($Action -in @("up", "restart") -and -not (Test-Path $NginxConfig)) {
    Write-Error "[ERROR] Nginx config not found at $NginxConfig"
}

# Image and Container Naming Definitions
$NamePrefix = "cycling-platform"
if ($Dev) {
    $NamePrefix = "$NamePrefix-dev"
}

$NetworkName = "$NamePrefix-internal"
$PostgresVolume = "$NamePrefix-postgres-data"
$MinioVolume = "$NamePrefix-minio-data"

$ContainerNames = @{
    postgres = "$NamePrefix-postgres"
    redis = "$NamePrefix-redis"
    minio = "$NamePrefix-minio"
    frontend = "$NamePrefix-frontend"
    backend = "$NamePrefix-backend"
    worker = "$NamePrefix-celery-worker"
    beat = "$NamePrefix-celery-beat"
    nginx = "$NamePrefix-nginx"
}

# Set Default Ports
if ($Port -le 0) {
    if ($Dev) {
        # Dev environments expose direct services ports
        $Port = 3000
    } else {
        # Production environment web port
        $Port = if ($Engine -eq "podman") { 8080 } else { 80 }
    }
}

# Ensure engine binary exists in PATH
if (-not (Get-Command $Engine -ErrorAction SilentlyContinue)) {
    Write-Error "[ERROR] Engine binary '$Engine' was not found in the system PATH."
}

# Read environment variables from .env file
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

# Fetch environment value with a default fallback
function Get-EnvValue {
    param(
        [hashtable]$EnvMap,
        [string]$Name,
        [string]$Default = "",
        [switch]$Required
    )
    if ($EnvMap.ContainsKey($Name) -and $null -ne $EnvMap[$Name] -and $EnvMap[$Name] -ne "") {
        return $EnvMap[$Name]
    }
    if ($Required) {
        Write-Error "[ERROR] Missing required environment variable '$Name' in .env file."
    }
    return $Default
}

function Copy-BundleResource {
    param(
        [string]$Source,
        [string]$Destination
    )

    if (-not (Test-Path $Source)) {
        Write-Warning "[WARN] Skipping missing bundle resource: $Source"
        return
    }

    Copy-Item -Path $Source -Destination $Destination -Recurse -Force
}

function New-DeployBundle {
    param(
        [string]$ImageArchivePath
    )

    Write-Host "[INFO] Rebuilding deploy bundle at $BundleDir..."

    if (Test-Path $BundleDir) {
        Remove-Item $BundleDir -Recurse -Force
    }

    $bundleProjectDir = Join-Path $BundleDir "project"
    New-Item -ItemType Directory -Path $BundleDir | Out-Null
    New-Item -ItemType Directory -Path $bundleProjectDir | Out-Null

    foreach ($dirName in @("backend", "frontend", "nginx")) {
        Copy-BundleResource -Source (Join-Path $ProjectDir $dirName) -Destination $bundleProjectDir
    }

    foreach ($fileName in @("docker-compose.yml", "docker-compose.dev.yml", ".env.example", "backup.sh", "restore.sh", "setup.sh")) {
        Copy-BundleResource -Source (Join-Path $ProjectDir $fileName) -Destination $bundleProjectDir
    }

    Copy-BundleResource -Source $RootDocsDir -Destination $BundleDir
    Copy-BundleResource -Source $RootScriptsDir -Destination $BundleDir
    Copy-BundleResource -Source $ImageArchivePath -Destination $BundleDir

    Write-Host "[INFO] Deploy bundle generated successfully at $BundleDir"
}

# ------------------------------------------------------------------------------
# DOCKER (COMPOSE) WORKFLOW
# ------------------------------------------------------------------------------
function Invoke-DockerCompose {
    param(
        [string]$ComposeAction,
        [string[]]$ExtraArgs = @()
    )

    $composeFile = "docker-compose.yml"
    if ($Dev) {
        $composeFile = "docker-compose.dev.yml"
    }

    $composeCmd = "docker compose -f $ProjectDir\$composeFile"
    Write-Host "[INFO] Running Docker Compose ($composeFile) for Action '$ComposeAction'..."

    switch ($ComposeAction) {
        "build" {
            $noCacheArg = if ($NoCache) { "--no-cache" } else { "" }
            Remove-ProjectImages -IsDev:$Dev
            Write-Host "[INFO] Rebuilding images from source code (Action: build)..."
            Invoke-Expression "$composeCmd build $noCacheArg"
            if ($LASTEXITCODE -ne 0) { Write-Error "[ERROR] Docker Compose build failed." }
            Write-Host "[INFO] Docker Compose build completed successfully."
        }

        "up" {
            if ($Source -eq "code") {
                $noCacheArg = if ($NoCache) { "--no-cache" } else { "" }
                Remove-ProjectImages -IsDev:$Dev
                Write-Host "[INFO] Rebuilding images from source code..."
                Invoke-Expression "$composeCmd build $noCacheArg"
                if ($LASTEXITCODE -ne 0) { Write-Error "[ERROR] Docker Compose build failed." }
            } else {
                # Validate local images exist in bundle mode
                $images = & docker images --format "{{.Repository}}:{{.Tag}}"
                $required = @(
                    "juan-cycling-platform-backend:latest",
                    "juan-cycling-platform-celery-worker:latest",
                    "juan-cycling-platform-celery-beat:latest",
                    "juan-cycling-platform-frontend:latest"
                )
                if ($Dev) {
                    # Dev uses base node:20-alpine or custom dev backend targets
                    $required = @("postgres:16", "redis:7-alpine", "minio/minio:latest")
                }
                foreach ($req in $required) {
                    if ($images -notcontains $req) {
                        Write-Warning "[WARN] Image '$req' is not loaded locally. Trying to load bundle images..."
                        Invoke-ImagesLoad
                        break
                    }
                }
            }

            Invoke-Expression "$composeCmd up -d"
            if ($LASTEXITCODE -ne 0) { Write-Error "[ERROR] Docker Compose up failed." }
            Write-Host "[INFO] Docker Compose up completed successfully."
        }

        "down" {
            $downArgs = ""
            if ($RemoveVolumes) {
                $downArgs = "-v"
            }
            Invoke-Expression "$composeCmd down $downArgs"
            if ($LASTEXITCODE -ne 0) { Write-Error "[ERROR] Docker Compose down failed." }
            Write-Host "[INFO] Docker Compose down completed successfully."
        }

        "restart" {
            Invoke-DockerCompose -ComposeAction "down"
            Invoke-DockerCompose -ComposeAction "up"
        }

        "status" {
            Invoke-Expression "$composeCmd ps"
        }
    }
}

# ------------------------------------------------------------------------------
# PODMAN (NO COMPOSE) WORKFLOW
# ------------------------------------------------------------------------------

# Helper functions for Podman CLI execution
function Get-PodmanOutput {
    param([string[]]$CommandArgs)
    $hadNativePreference = Test-Path variable:PSNativeCommandUseErrorActionPreference
    if ($hadNativePreference) {
        $previousNativePreference = $PSNativeCommandUseErrorActionPreference
        $script:PSNativeCommandUseErrorActionPreference = $false
    }
    try {
        return @(& podman @CommandArgs 2>$null)
    } finally {
        if ($hadNativePreference) {
            $script:PSNativeCommandUseErrorActionPreference = $previousNativePreference
        }
    }
}

function Test-PodmanObjectExists {
    param(
        [string]$Kind,
        [string]$Name
    )
    $items = switch ($Kind) {
        "network" { Get-PodmanOutput -CommandArgs @("network", "ls", "--format", "{{.Name}}") }
        "volume" { Get-PodmanOutput -CommandArgs @("volume", "ls", "--format", "{{.Name}}") }
        "container" { Get-PodmanOutput -CommandArgs @("ps", "-a", "--format", "{{.Names}}") }
        "image" { (Get-PodmanOutput -CommandArgs @("images", "--format", "{{.Repository}}:{{.Tag}}")) | ForEach-Object { $_ -replace '^localhost/', '' -replace '^docker\.io/library/', '' -replace '^docker\.io/', '' } }
        default { Write-Error "[ERROR] Unsupported podman object kind: $Kind" }
    }
    return $items -contains $Name
}

function Remove-ContainerIfExists {
    param([string]$Name)
    if (Test-PodmanObjectExists -Kind "container" -Name $Name) {
        Write-Host "[INFO] Removing existing container: $Name"
        & podman rm -f $Name | Out-Null
    }
}

function Wait-ContainerReady {
    param(
        [string]$ContainerName,
        [string[]]$Command,
        [string]$Label,
        [int]$Retries = 20,
        [int]$DelaySeconds = 2
    )
    Write-Host "[INFO] Waiting for service $Label inside container '$ContainerName' to be ready..."
    for ($attempt = 1; $attempt -le $Retries; $attempt++) {
        $hadNativePreference = Test-Path variable:PSNativeCommandUseErrorActionPreference
        if ($hadNativePreference) {
            $previousNativePreference = $PSNativeCommandUseErrorActionPreference
            $script:PSNativeCommandUseErrorActionPreference = $false
        }
        try {
            & podman exec $ContainerName @Command 1>$null 2>$null
        } finally {
            if ($hadNativePreference) {
                $script:PSNativeCommandUseErrorActionPreference = $previousNativePreference
            }
        }
        $exitCode = $LASTEXITCODE
        if ($exitCode -eq 0) {
            Write-Host "[INFO] Service $Label is ready."
            return
        }
        Start-Sleep -Seconds $DelaySeconds
    }
    Write-Error "[ERROR] Service $Label did not start within the expected time."
}

function Start-ServiceContainer {
    param(
        [string]$Name,
        [string[]]$RunArgs
    )
    Remove-ContainerIfExists -Name $Name
    Write-Host "[INFO] Starting container: $Name"
    & podman run -d --name $Name --restart unless-stopped @RunArgs | Out-Null
    if ($LASTEXITCODE -ne 0) {
        Write-Error "[ERROR] Failed to start container $Name"
    }
}

# Removes existing project images before a source-code build to prevent tag conflicts
function Remove-ProjectImages {
    param([switch]$IsDev)
    $imagesToRemove = if ($IsDev) {
        @(
            "juan-cycling-platform-backend-dev",
            "juan-cycling-platform-celery-worker-dev"
        )
    } else {
        @(
            "juan-cycling-platform-backend",
            "juan-cycling-platform-celery-worker",
            "juan-cycling-platform-celery-beat",
            "juan-cycling-platform-frontend"
        )
    }
    Write-Host "[INFO] Removing existing project images to prevent tag conflicts..."
    foreach ($img in $imagesToRemove) {
        if ($Engine -eq "docker") {
            $ids = @(& docker images -q $img 2>$null)
        } else {
            $ids = Get-PodmanOutput -CommandArgs @("images", "-q", $img)
        }
        foreach ($id in $ids) {
            if ($id) {
                Write-Host "[INFO]   Removing image: $img ($id)"
                if ($Engine -eq "docker") {
                    & docker rmi -f $id | Out-Null
                } else {
                    & podman rmi -f $id | Out-Null
                }
            }
        }
    }
    Write-Host "[INFO] Project image cleanup complete."
}

# The main Podman orchestrator
function Invoke-PodmanNoCompose {
    param(
        [string]$PodmanAction
    )

    switch ($PodmanAction) {
        "build" {
            $noCacheArg = if ($NoCache) { @("--no-cache") } else { @() }
            Remove-ProjectImages -IsDev:$Dev
            if ($Dev) {
                Write-Host "[INFO] Building DEVELOPMENT backend target (Action: build)..."
                & podman build @noCacheArg -t "juan-cycling-platform-backend-dev:latest" --target dev $BackendDir
                if ($LASTEXITCODE -ne 0) { Write-Error "[ERROR] Failed to build backend development image." }
                & podman tag "juan-cycling-platform-backend-dev:latest" "juan-cycling-platform-celery-worker-dev:latest"
            } else {
                Write-Host "[INFO] Building PRODUCTION target images (Action: build)..."
                & podman build @noCacheArg -t "juan-cycling-platform-backend:latest" --target prod $BackendDir
                if ($LASTEXITCODE -ne 0) { Write-Error "[ERROR] Failed to build backend production image." }
                & podman tag "juan-cycling-platform-backend:latest" "juan-cycling-platform-celery-worker:latest"
                & podman tag "juan-cycling-platform-backend:latest" "juan-cycling-platform-celery-beat:latest"

                & podman build @noCacheArg -t "juan-cycling-platform-frontend:latest" $FrontendDir
                if ($LASTEXITCODE -ne 0) { Write-Error "[ERROR] Failed to build frontend production image." }
            }
            Write-Host "[INFO] Podman images built successfully."
        }

        "up" {
            # 1. Source verification / build
            if ($Source -eq "code") {
                Write-Host "[INFO] Rebuilding images from source code..."
                Remove-ProjectImages -IsDev:$Dev
                $noCacheArg = if ($NoCache) { @("--no-cache") } else { @() }
                if ($Dev) {
                    Write-Host "[INFO] Building DEVELOPMENT backend target..."
                    & podman build @noCacheArg -t "juan-cycling-platform-backend-dev:latest" --target dev $BackendDir
                    if ($LASTEXITCODE -ne 0) { Write-Error "[ERROR] Failed to build backend development image." }
                    & podman tag "juan-cycling-platform-backend-dev:latest" "juan-cycling-platform-celery-worker-dev:latest"
                } else {
                    Write-Host "[INFO] Building PRODUCTION target images..."
                    & podman build @noCacheArg -t "juan-cycling-platform-backend:latest" --target prod $BackendDir
                    if ($LASTEXITCODE -ne 0) { Write-Error "[ERROR] Failed to build backend production image." }
                    & podman tag "juan-cycling-platform-backend:latest" "juan-cycling-platform-celery-worker:latest"
                    & podman tag "juan-cycling-platform-backend:latest" "juan-cycling-platform-celery-beat:latest"

                    & podman build @noCacheArg -t "juan-cycling-platform-frontend:latest" $FrontendDir
                    if ($LASTEXITCODE -ne 0) { Write-Error "[ERROR] Failed to build frontend production image." }
                }
            } else {
                # Bundle verification
                # Podman prefixes images with "localhost/", "docker.io/library/" or "docker.io/" — normalise before comparing
                $images = (Get-PodmanOutput -CommandArgs @("images", "--format", "{{.Repository}}:{{.Tag}}")) |
                    ForEach-Object { $_ -replace '^localhost/', '' -replace '^docker\.io/library/', '' -replace '^docker\.io/', '' }
                $reqs = if ($Dev) {
                    @("postgres:16", "redis:7-alpine", "minio/minio:latest")
                } else {
                    @("juan-cycling-platform-backend:latest", "juan-cycling-platform-frontend:latest", "postgres:16", "redis:7-alpine", "minio/minio:latest", "nginx:alpine")
                }
                foreach ($req in $reqs) {
                    if ($images -notcontains $req) {
                        Write-Warning "[WARN] Local image '$req' is missing. Pulling/loading required bundle..."
                        Invoke-ImagesLoad
                        break
                    }
                }
            }

            # 2. Setup networks and volumes
            if (-not (Test-PodmanObjectExists -Kind "network" -Name $NetworkName)) {
                Write-Host "[INFO] Creating network: $NetworkName"
                & podman network create $NetworkName | Out-Null
            }
            foreach ($vol in @($PostgresVolume, $MinioVolume)) {
                if (-not (Test-PodmanObjectExists -Kind "volume" -Name $vol)) {
                    Write-Host "[INFO] Creating volume: $vol"
                    & podman volume create $vol | Out-Null
                }
            }

            # 3. Read environment values for db/credentials configuration
            if (-not (Test-Path $EnvFile)) {
                Write-Host "[INFO] Copying .env from example..."
                Copy-Item $EnvExample $EnvFile
            }
            $EnvMap = Read-EnvFile -Path $EnvFile
            $PostgresUser = Get-EnvValue -EnvMap $EnvMap -Name "POSTGRES_USER" -Default "cycling"
            $PostgresPassword = Get-EnvValue -EnvMap $EnvMap -Name "POSTGRES_PASSWORD" -Required
            $PostgresDb = Get-EnvValue -EnvMap $EnvMap -Name "POSTGRES_DB" -Default "cycling_platform"
            $MinioRootUser = Get-EnvValue -EnvMap $EnvMap -Name "MINIO_ROOT_USER" -Default "minioadmin"
            $MinioRootPassword = Get-EnvValue -EnvMap $EnvMap -Name "MINIO_ROOT_PASSWORD" -Required

            # 4. Start Infrastructure Containers
            $pgPorts = if ($Dev) { @("-p", "5432:5432") } else { @() }
            Start-ServiceContainer -Name $ContainerNames.postgres -RunArgs (@(
                "--network", $NetworkName,
                "--network-alias", "postgres",
                "-e", "POSTGRES_USER=$PostgresUser",
                "-e", "POSTGRES_PASSWORD=$PostgresPassword",
                "-e", "POSTGRES_DB=$PostgresDb",
                "-v", "${PostgresVolume}:/var/lib/postgresql/data"
            ) + $pgPorts + @("postgres:16"))

            $redisPorts = if ($Dev) { @("-p", "6379:6379") } else { @() }
            Start-ServiceContainer -Name $ContainerNames.redis -RunArgs (@(
                "--network", $NetworkName,
                "--network-alias", "redis"
            ) + $redisPorts + @("redis:7-alpine"))

            $minioPorts = if ($Dev) { @("-p", "9000:9000", "-p", "9001:9001") } else { @() }
            Start-ServiceContainer -Name $ContainerNames.minio -RunArgs (@(
                "--network", $NetworkName,
                "--network-alias", "minio",
                "-e", "MINIO_ROOT_USER=$MinioRootUser",
                "-e", "MINIO_ROOT_PASSWORD=$MinioRootPassword",
                "-v", "${MinioVolume}:/data"
            ) + $minioPorts + @("minio/minio:latest", "server", "/data", "--console-address", ":9001"))

            # 5. Wait for infrastructure to be completely running
            Wait-ContainerReady -ContainerName $ContainerNames.postgres -Command @("pg_isready", "-U", $PostgresUser, "-d", $PostgresDb) -Label "Postgres"
            Wait-ContainerReady -ContainerName $ContainerNames.redis -Command @("redis-cli", "ping") -Label "Redis"

            # 6. Start Application Containers
            if ($Dev) {
                # DEVELOPMENT MODE with local volume binds for HMR/Reload
                Write-Host "[INFO] Starting stack in DEVELOPMENT mode..."

                # Backend Dev
                Start-ServiceContainer -Name $ContainerNames.backend -RunArgs @(
                    "--network", $NetworkName,
                    "--network-alias", "backend",
                    "-p", "8000:8000",
                    "--env-file", $EnvFile,
                    "-v", "${BackendDir}:/app",
                    "-v", "${RootScriptsDir}:/workspace/scripts:ro",
                    "-v", "${GarminStreamsDir}:/workspace/garmin_zip_streams:ro",
                    "juan-cycling-platform-backend-dev:latest",
                    "uvicorn", "app.main:app", "--reload", "--host", "0.0.0.0", "--port", "8000"
                )

                # Celery Worker Dev
                Start-ServiceContainer -Name $ContainerNames.worker -RunArgs @(
                    "--network", $NetworkName,
                    "--env-file", $EnvFile,
                    "-v", "${BackendDir}:/app",
                    "-v", "${RootScriptsDir}:/workspace/scripts:ro",
                    "-v", "${GarminStreamsDir}:/workspace/garmin_zip_streams:ro",
                    "juan-cycling-platform-celery-worker-dev:latest",
                    "celery", "-A", "app.celery_app:celery_app", "worker", "--loglevel=debug"
                )

                # Frontend Dev (Node:20 server)
                Start-ServiceContainer -Name $ContainerNames.frontend -RunArgs @(
                    "--network", $NetworkName,
                    "--network-alias", "frontend",
                    "-p", "3000:3000",
                    "-e", "VITE_API_URL=http://backend:8000",
                    "-v", "${FrontendDir}:/app",
                    "node:20-alpine",
                    "sh", "-c", "npm install && npm run dev -- --host"
                )
            } else {
                # PRODUCTION MODE serving static builds with Nginx
                Write-Host "[INFO] Starting stack in PRODUCTION mode..."

                # Frontend Prod
                Start-ServiceContainer -Name $ContainerNames.frontend -RunArgs @(
                    "--network", $NetworkName,
                    "--network-alias", "frontend",
                    "juan-cycling-platform-frontend:latest"
                )

                # Backend Prod
                Start-ServiceContainer -Name $ContainerNames.backend -RunArgs @(
                    "--network", $NetworkName,
                    "--network-alias", "backend",
                    "--env-file", $EnvFile,
                    "-v", "${RootScriptsDir}:/workspace/scripts:ro",
                    "-v", "${GarminStreamsDir}:/workspace/garmin_zip_streams:ro",
                    "juan-cycling-platform-backend:latest",
                    "gunicorn", "app.main:app", "-w", "4", "-k", "uvicorn.workers.UvicornWorker", "--bind", "0.0.0.0:8000"
                )

                # Celery Worker
                Start-ServiceContainer -Name $ContainerNames.worker -RunArgs @(
                    "--network", $NetworkName,
                    "--env-file", $EnvFile,
                    "-v", "${RootScriptsDir}:/workspace/scripts:ro",
                    "-v", "${GarminStreamsDir}:/workspace/garmin_zip_streams:ro",
                    "juan-cycling-platform-celery-worker:latest",
                    "celery", "-A", "app.celery_app:celery_app", "worker", "--loglevel=info"
                )

                # Celery Beat
                Start-ServiceContainer -Name $ContainerNames.beat -RunArgs @(
                    "--network", $NetworkName,
                    "--env-file", $EnvFile,
                    "juan-cycling-platform-celery-beat:latest",
                    "celery", "-A", "app.celery_app:celery_app", "beat", "--loglevel=info"
                )

                # Nginx Reverse Proxy
                Start-ServiceContainer -Name $ContainerNames.nginx -RunArgs @(
                    "--network", $NetworkName,
                    "--network-alias", "nginx",
                    "-p", "${Port}:80",
                    "-v", "${NginxConfig}:/etc/nginx/nginx.conf:ro",
                    "nginx:alpine"
                )
            }

            Write-Host "[INFO] Podman stack up completed successfully."
            if ($Dev) {
                Write-Host "[INFO] Frontend Web: http://localhost:3000"
                Write-Host "[INFO] Backend API Docs: http://localhost:8000/api/docs"
            } else {
                Write-Host "[INFO] Web URL: http://localhost:$Port"
            }
        }

        "down" {
            Write-Host "[INFO] Stopping and cleaning Podman stack..."
            foreach ($name in $ContainerNames.Values) {
                Remove-ContainerIfExists -Name $name
            }
            if (Test-PodmanObjectExists -Kind "network" -Name $NetworkName) {
                Write-Host "[INFO] Removing network: $NetworkName"
                & podman network rm $NetworkName | Out-Null
            }
            if ($RemoveVolumes) {
                foreach ($vol in @($PostgresVolume, $MinioVolume)) {
                    if (Test-PodmanObjectExists -Kind "volume" -Name $vol) {
                        Write-Host "[INFO] Removing volume: $vol"
                        & podman volume rm -f $vol | Out-Null
                    }
                }
            }
            Write-Host "[INFO] Podman stack down completed successfully."
        }

        "restart" {
            Invoke-PodmanNoCompose -PodmanAction "down"
            Invoke-PodmanNoCompose -PodmanAction "up"
        }

        "status" {
            & podman ps -a --filter "name=$NamePrefix-" --format "table {{.Names}}\t{{.Status}}\t{{.Ports}}"
        }
    }
}

# ------------------------------------------------------------------------------
# SHARED IMAGE MANAGEMENT ACTIONS
# ------------------------------------------------------------------------------

# Carga las imágenes desde el tarball comprimido del bundle
function Invoke-ImagesLoad {
    $tarCandidates = @(
        (Join-Path $ScriptFolder "..\cycling-platform-images.tar.gz"),
        (Join-Path $ScriptFolder "..\cycling-platform-images.tar")
    )

    $tarPath = $null
    foreach ($candidate in $tarCandidates) {
        $resolved = (Resolve-Path $candidate -ErrorAction SilentlyContinue).Path
        if ($resolved -and (Test-Path $resolved)) {
            $tarPath = $resolved
            break
        }
    }

    if (-not $tarPath) {
        Write-Error "[ERROR] Image archive not found. Make sure cycling-platform-images.tar.gz or cycling-platform-images.tar exists in the bundle root."
    }

    Write-Host "[INFO] Loading images into $Engine from $tarPath..."
    & $Engine load -i $tarPath
    if ($LASTEXITCODE -ne 0) { Write-Error "[ERROR] Failed to load images using '$Engine'." }
    Write-Host "[INFO] Images successfully loaded."
}

# Exporta y empaqueta todas las imágenes del proyecto
function Invoke-ImagesExport {
    Write-Host "[INFO] Rebuilding project images for export..."

    # Rebuild based on engine
    if ($Engine -eq "docker") {
        $composeFile = if ($Dev) { "docker-compose.dev.yml" } else { "docker-compose.yml" }
        $noCacheArg = if ($NoCache) { "--no-cache" } else { "" }
        Invoke-Expression "docker compose -f $ProjectDir\$composeFile build $noCacheArg"
        if ($LASTEXITCODE -ne 0) { Write-Error "[ERROR] Failed to build images via Docker compose." }
    } else {
        $noCacheArg = if ($NoCache) { @("--no-cache") } else { @() }
        if ($Dev) {
            & podman build @noCacheArg -t "juan-cycling-platform-backend-dev:latest" --target dev $BackendDir
            & podman tag "juan-cycling-platform-backend-dev:latest" "juan-cycling-platform-celery-worker-dev:latest"
        } else {
            & podman build @noCacheArg -t "juan-cycling-platform-backend:latest" --target prod $BackendDir
            & podman tag "juan-cycling-platform-backend:latest" "juan-cycling-platform-celery-worker:latest"
            & podman tag "juan-cycling-platform-backend:latest" "juan-cycling-platform-celery-beat:latest"
            & podman build @noCacheArg -t "juan-cycling-platform-frontend:latest" $FrontendDir
        }
    }

    $tarTmp = Join-Path $ScriptFolder "..\cycling-platform-images.tar"
    $tarGz = "$tarTmp.gz"

    Write-Host "[INFO] Exporting all images to $tarTmp..."
    $imagesToSave = @()
    if ($Dev) {
        $imagesToSave = @(
            "juan-cycling-platform-backend-dev:latest",
            "juan-cycling-platform-celery-worker-dev:latest",
            "postgres:16",
            "redis:7-alpine",
            "minio/minio:latest",
            "node:20-alpine"
        )
    } else {
        $imagesToSave = @(
            "juan-cycling-platform-backend:latest",
            "juan-cycling-platform-celery-worker:latest",
            "juan-cycling-platform-celery-beat:latest",
            "juan-cycling-platform-frontend:latest",
            "postgres:16",
            "redis:7-alpine",
            "nginx:alpine",
            "minio/minio:latest"
        )
    }

    & $Engine save -o $tarTmp $imagesToSave
    if ($LASTEXITCODE -ne 0) { Write-Error "[ERROR] Failed to export images using save command." }

    Write-Host "[INFO] Compressing image tarball with gzip..."
    $bundleArchivePath = $tarTmp
    if (Get-Command gzip -ErrorAction SilentlyContinue) {
        if (Test-Path $tarGz) { Remove-Item $tarGz -Force }
        gzip -1 -f $tarTmp
        Write-Host "[INFO] Compressed bundle successfully generated at $tarGz"
        $bundleArchivePath = $tarGz
    } else {
        Write-Warning "[WARN] 'gzip' command was not found in Windows PATH. Leaving tarball uncompressed at $tarTmp."
    }

    New-DeployBundle -ImageArchivePath $bundleArchivePath
}

# ------------------------------------------------------------------------------
# DATABASE MIGRATIONS AND SEEDING
# ------------------------------------------------------------------------------
function Invoke-DatabaseSeed {
    Write-Host "[INFO] Checking container status for database migrations..."

    # Check active backend container
    $backendName = $ContainerNames.backend
    $isRunning = $false
    if ($Engine -eq "docker") {
        $composeFile = if ($Dev) { "docker-compose.dev.yml" } else { "docker-compose.yml" }
        $state = & docker compose -f $ProjectDir\$composeFile ps backend --format "{{.State}}"
        $isRunning = $state -eq "running"
    } else {
        $state = Get-PodmanOutput -CommandArgs @("container", "inspect", $backendName, "--format", "{{.State.Running}}")
        $isRunning = $state -contains "true"
    }

    if (-not $isRunning) {
        Write-Error "[ERROR] The backend container is not running. Please start the stack first using the 'up' action."
    }

    # 1. Run migrations
    Write-Host "[INFO] Applying Alembic migrations (alembic upgrade head)..."
    if ($Engine -eq "docker") {
        $composeFile = if ($Dev) { "docker-compose.dev.yml" } else { "docker-compose.yml" }
        & docker compose -f $ProjectDir\$composeFile exec -T backend alembic upgrade head
    } else {
        & podman exec $backendName alembic upgrade head
    }
    if ($LASTEXITCODE -ne 0) { Write-Error "[ERROR] Database migrations failed." }
    Write-Host "[INFO] Database migrations successfully applied."

    # 2. Run seeding
    if ($DevSeed -or $Dev) {
        # DEVELOPMENT SEED: Run seed_dev.py
        Write-Host "[INFO] Running development database seeding (seed_dev.py)..."
        if ($Engine -eq "docker") {
            $composeFile = if ($Dev) { "docker-compose.dev.yml" } else { "docker-compose.yml" }
            & docker compose -f $ProjectDir\$composeFile exec -T backend python scripts/seed_dev.py
        } else {
            & podman exec $backendName python scripts/seed_dev.py
        }
        if ($LASTEXITCODE -ne 0) { Write-Error "[ERROR] Seeding script returned a failure code." }
        Write-Host "[INFO] Development seeding completed successfully."
    } else {
        # PRODUCTION SEED: Prompts for credentials interactively
        Write-Host ""
        Write-Host "=========================================================="
        Write-Host "PRODUCTION DATABASE INITIALIZATION"
        Write-Host "=========================================================="
        Write-Host "[INPUT REQUIRED] Please enter the credentials for the primary administrator account."
        Write-Host ""

        $adminEmail = ""
        while (-not $adminEmail) {
            $adminEmail = (Read-Host "Enter production administrator email").Trim()
            if (-not $adminEmail) { Write-Host "[WARN] Email cannot be empty." }
        }

        $adminPassword = ""
        while ($adminPassword.Length -lt 8) {
            $adminPassword = (Read-Host "Enter production administrator password (min 8 characters)").Trim()
            if ($adminPassword.Length -lt 8) { Write-Host "[WARN] Password must be at least 8 characters long." }
        }

        Write-Host ""
        Write-Host "[INFO] Creating production administrator in PostgreSQL securely..."

        # Python inline script to add the user
        $pythonScript = @"
import asyncio
import sys
from app.core.auth import hash_password
from app.core.database import AsyncSessionLocal
from app.modules.auth.models import User, UserRole

async def create_user():
    try:
        async with AsyncSessionLocal() as s:
            # Prevent duplicate creation
            from sqlalchemy import select
            res = await s.execute(select(User).where(User.email == '$adminEmail'))
            if res.scalar_one_or_none():
                print("[WARN] User with email '$adminEmail' already exists.")
                return
            
            u = User(
                email='$adminEmail',
                hashed_password=hash_password('$adminPassword'),
                role=UserRole.admin,
                is_active=True
            )
            s.add(u)
            await s.commit()
            print("[INFO] Successfully created production administrator: $adminEmail")
    except Exception as e:
        print(f"[ERROR] Database insertion failed: {e}")
        sys.exit(1)

asyncio.run(create_user())
"@

        if ($Engine -eq "docker") {
            $composeFile = if ($Dev) { "docker-compose.dev.yml" } else { "docker-compose.yml" }
            & docker compose -f $ProjectDir\$composeFile exec -T backend python -c $pythonScript
        } else {
            & podman exec $backendName python -c $pythonScript
        }

        if ($LASTEXITCODE -ne 0) {
            Write-Error "[ERROR] Failed to securely insert production administrator."
        }
        Write-Host "[INFO] Production initialization successfully completed."
    }
}

# ------------------------------------------------------------------------------
# PURGING AND CLEANUP ACTIONS
# ------------------------------------------------------------------------------

# Purges container images to free space
function Invoke-PurgeImages {
    Write-Host "[INFO] Purging local container images from $Engine..."
    $images = @(
        "juan-cycling-platform-backend",
        "juan-cycling-platform-celery-worker",
        "juan-cycling-platform-celery-beat",
        "juan-cycling-platform-frontend",
        "postgres",
        "redis",
        "nginx",
        "minio/minio",
        "node:20-alpine",
        "juan-cycling-platform-backend-dev",
        "juan-cycling-platform-celery-worker-dev"
    )
    foreach ($img in $images) {
        $existing = if ($Engine -eq "docker") {
            & docker images -q $img
        } else {
            Get-PodmanOutput -CommandArgs @("images", "-q", $img)
        }

        foreach ($id in $existing) {
            if ($id) {
                Write-Host "[INFO] Deleting image $img ($id)..."
                if ($Engine -eq "docker") {
                    & docker rmi -f $id | Out-Null
                } else {
                    & podman rmi -f $id | Out-Null
                }
            }
        }
    }
    Write-Host "[INFO] Image purging successfully completed."
}

# Purges persistent storage volumes
function Invoke-PurgeVolumes {
    Write-Host "[INFO] Purging persistent data volumes for current setup..."
    if ($Engine -eq "docker") {
        $composeFile = if ($Dev) { "docker-compose.dev.yml" } else { "docker-compose.yml" }
        & docker compose -f $ProjectDir\$composeFile down -v | Out-Null
        # Explicit compose prune
        & docker volume prune -f | Out-Null
    } else {
        $vols = @($PostgresVolume, $MinioVolume)
        foreach ($vol in $vols) {
            if (Test-PodmanObjectExists -Kind "volume" -Name $vol) {
                Write-Host "[INFO] Deleting volume $vol..."
                & podman volume rm -f $vol | Out-Null
            }
        }
    }
    Write-Host "[INFO] Volumes purging successfully completed."
}

# Completely wipes containers, networks, volumes, and images
function Invoke-PurgeAll {
    Write-Host "[INFO] Executing COMPLETE PURGE AND CLEANUP..."

    # Stop running containers
    if ($Engine -eq "docker") {
        Invoke-DockerCompose -ComposeAction "down"
    } else {
        Invoke-PodmanNoCompose -PodmanAction "down"
    }

    # Purge volumes
    Invoke-PurgeVolumes

    # Purge images
    Invoke-PurgeImages

    Write-Host "[INFO] COMPLETE CLEANUP WIPE COMPLETED SUCCESSFULLY."
}

# ------------------------------------------------------------------------------
# MAIN EXECUTION ROUTER
# ------------------------------------------------------------------------------

Write-Host "=========================================================="
Write-Host "CYCLING PLATFORM - CONTROLLING '$Action' WITH '$Engine'"
Write-Host "=========================================================="

switch ($Action) {
    "build" {
        if ($Engine -eq "docker") {
            Invoke-DockerCompose -ComposeAction "build"
        } else {
            Invoke-PodmanNoCompose -PodmanAction "build"
        }
    }

    "up" {
        if ($Engine -eq "docker") {
            Invoke-DockerCompose -ComposeAction "up"
        } else {
            Invoke-PodmanNoCompose -PodmanAction "up"
        }
    }

    "down" {
        if ($Engine -eq "docker") {
            Invoke-DockerCompose -ComposeAction "down"
        } else {
            Invoke-PodmanNoCompose -PodmanAction "down"
        }
    }

    "restart" {
        if ($Engine -eq "docker") {
            Invoke-DockerCompose -ComposeAction "restart"
        } else {
            Invoke-PodmanNoCompose -PodmanAction "restart"
        }
    }

    "status" {
        if ($Engine -eq "docker") {
            Invoke-DockerCompose -ComposeAction "status"
        } else {
            Invoke-PodmanNoCompose -PodmanAction "status"
        }
    }

    "load-images" {
        Invoke-ImagesLoad
    }

    "export-images" {
        Invoke-ImagesExport
    }

    "seed" {
        Invoke-DatabaseSeed
    }

    "purge-images" {
        Invoke-PurgeImages
    }

    "purge-volumes" {
        Invoke-PurgeVolumes
    }

    "purge-all" {
        Invoke-PurgeAll
    }
}

Write-Host "=========================================================="
Write-Host "OPERATION COMPLETED SUCCESSFULLY."
Write-Host "=========================================================="
