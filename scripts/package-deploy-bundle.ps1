param(
    [string]$BundleDir = (Join-Path $PSScriptRoot "../deploy-bundle"),
    [string]$OutputPath = "",
    [switch]$CleanTransientFiles
)

$ErrorActionPreference = "Stop"

$resolvedBundleDir = (Resolve-Path $BundleDir -ErrorAction SilentlyContinue).Path
if (-not $resolvedBundleDir) {
    Write-Error "[ERROR] Deploy bundle not found at $BundleDir. Generate it first with '.\scripts\script-maestro.ps1 -Action export-images'."
}

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$timestamp = Get-Date -Format "yyyyMMdd-HHmmss"

if (-not $OutputPath) {
    $OutputPath = Join-Path $repoRoot ("deploy-bundle-{0}.zip" -f $timestamp)
}

$resolvedOutputParent = Split-Path -Parent $OutputPath
if (-not (Test-Path $resolvedOutputParent)) {
    New-Item -ItemType Directory -Path $resolvedOutputParent -Force | Out-Null
}

if (Test-Path $OutputPath) {
    Remove-Item $OutputPath -Force
}

if ($CleanTransientFiles) {
    Write-Host "[INFO] Removing transient files from deploy bundle before compression..."
    Get-ChildItem -Path $resolvedBundleDir -Directory -Recurse -Force |
        Where-Object { $_.Name -in @("node_modules", ".vite") } |
        ForEach-Object { Remove-Item $_.FullName -Recurse -Force }

    Get-ChildItem -Path $resolvedBundleDir -File -Recurse -Force |
        Where-Object { $_.Name -in @("tsconfig.tsbuildinfo") } |
        ForEach-Object { Remove-Item $_.FullName -Force }
}

Write-Host "[INFO] Compressing deploy bundle from $resolvedBundleDir"
Write-Host "[INFO] Output zip: $OutputPath"

Compress-Archive -Path (Join-Path $resolvedBundleDir "*") -DestinationPath $OutputPath -CompressionLevel Optimal

Write-Host "[INFO] Deploy bundle zip created successfully."
