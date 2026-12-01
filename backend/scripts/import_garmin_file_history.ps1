param(
    [int]$UserId = 1,
    [string]$SourceDir,
    [int]$Years = 4,
    [int]$Limit = 0,
    [switch]$DryRun,
    [string]$ExtractOut,
    [switch]$KeepExtracted,
    [string]$PostgresHost = 'localhost',
    [int]$PostgresPort = 5432,
    [string]$PostgresDb = 'cycling_platform',
    [string]$PostgresUser = 'cycling',
    [string]$PostgresPassword = $env:POSTGRES_PASSWORD
)

$ErrorActionPreference = 'Stop'

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$backendDir = (Resolve-Path (Join-Path $scriptDir '..')).Path
$projectDir = (Resolve-Path (Join-Path $backendDir '..')).Path
$repoDir = (Resolve-Path (Join-Path $projectDir '..')).Path
if (-not $SourceDir) { $SourceDir = Join-Path $repoDir 'docs' }
$SourceDir = (Resolve-Path $SourceDir).Path
$pythonExe = Join-Path $backendDir '.venv\Scripts\python.exe'
if (-not (Test-Path $pythonExe)) { throw ('Python virtualenv not found: ' + $pythonExe) }
if (-not $PostgresPassword) { throw 'Pass -PostgresPassword or set POSTGRES_PASSWORD first.' }

function Run-Python {
    param([string[]]$Args)
    & $pythonExe @Args
    if ($LASTEXITCODE -ne 0) {
        throw 'Python command failed.'
    }
}

$env:POSTGRES_HOST = $PostgresHost
$env:POSTGRES_PORT = [string]$PostgresPort
$env:POSTGRES_DB = $PostgresDb
$env:POSTGRES_USER = $PostgresUser
$env:POSTGRES_PASSWORD = $PostgresPassword

$dbCheck = 'import os, psycopg2; conn = psycopg2.connect(host=os.environ[''POSTGRES_HOST''], port=os.environ[''POSTGRES_PORT''], dbname=os.environ[''POSTGRES_DB''], user=os.environ[''POSTGRES_USER''], password=os.environ[''POSTGRES_PASSWORD'']); conn.close(); print(''Database connection: OK'')'
$importCode = 'import sys, os; sys.path.insert(0, os.path.abspath(''scripts/..'')); os.environ[''POSTGRES_HOST'']=os.environ[''POSTGRES_HOST'']; os.environ[''POSTGRES_PORT'']=os.environ[''POSTGRES_PORT'']; os.environ[''POSTGRES_DB'']=os.environ[''POSTGRES_DB'']; os.environ[''POSTGRES_USER'']=os.environ[''POSTGRES_USER'']; os.environ[''POSTGRES_PASSWORD'']=os.environ[''POSTGRES_PASSWORD'']; from scripts import import_garmin_file_history as m; sys.argv = [''import_garmin_file_history.py'', ''--user-id'', str(USER_ID), ''--source-dir'', SOURCE_DIR, ''--years'', str(YEARS)]'

$importCode = $importCode.Replace('USER_ID', [string]$UserId)
$importCode = $importCode.Replace('SOURCE_DIR', $SourceDir.Replace('\', '\\'))
$importCode = $importCode.Replace('YEARS', [string]$Years)
if ($Limit -gt 0) { $importCode += ', ''--limit'', ''' + [string]$Limit + ''' }
if ($DryRun) { $importCode += ', ''--dry-run''' }
if ($ExtractOut) { $importCode += ', ''--extract-out'', ''' + $ExtractOut.Replace('\', '\\') + ''' }
if ($KeepExtracted) { $importCode += ', ''--keep-extracted''' }
$importCode += '; m.asyncio.run(m.main())'

Write-Host 'Backend dir:' $backendDir
Write-Host 'Source dir:' $SourceDir
Write-Host 'User id:' $UserId

Push-Location $backendDir
try {
    Run-Python @('-c', $dbCheck)
    Write-Host `nRunning historical import...
    Run-Python @('-c', $importCode)
} finally {
    Pop-Location
}

if ($DryRun) {
    Write-Host `nDry run completed. No database changes were committed.
}
