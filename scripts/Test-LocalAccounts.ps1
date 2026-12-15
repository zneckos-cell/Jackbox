[CmdletBinding()]
param([switch]$SkipBuild, [switch]$Browser)

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
. (Join-Path $PSScriptRoot 'Local-SupabaseCli.ps1')
$names = @('JACKBOX_REAL_AUTH_URL', 'JACKBOX_REAL_MAIL_URL', 'JACKBOX_REAL_DB_URL', 'JACKBOX_REAL_KEY')
$previous = @{}
foreach ($name in $names) { $previous[$name] = [Environment]::GetEnvironmentVariable($name, 'Process') }
Push-Location $root
try {
    if (-not $SkipBuild) {
        & npx.cmd --yes pnpm@11.25.0 --config.verify-deps-before-run=false run build
        if ($LASTEXITCODE -ne 0) { throw 'Kontraktsbygget misslyckades.' }
        & npx.cmd --yes pnpm@11.25.0 --config.verify-deps-before-run=false --filter '@jackbox/authentication' --filter '@jackbox/profiles' --filter '@jackbox/server' run build
        if ($LASTEXITCODE -ne 0) { throw 'Kontobygget misslyckades.' }
    }
    # Capture the CLI output in memory because it contains local credentials.
    $result = Invoke-LocalSupabase status
    if ($result.ExitCode -ne 0) { throw 'Starta den lokala Supabase-miljön först.' }
    $status = $result.Output | ConvertFrom-Json
    $env:JACKBOX_REAL_AUTH_URL = [string]$status.API_URL
    $env:JACKBOX_REAL_MAIL_URL = [string]$status.MAILPIT_URL
    $env:JACKBOX_REAL_DB_URL = [string]$status.DB_URL
    $env:JACKBOX_REAL_KEY = [string]$status.PUBLISHABLE_KEY
    $result = $null
    $status = $null
    if ($Browser) {
        & node 'apps/server/tests/real-supabase/browser.mjs'
    } else {
        & node 'apps/server/tests/real-supabase/verify.mjs'
    }
    if ($LASTEXITCODE -ne 0) { throw 'Det lokala kontoprovet misslyckades.' }
} finally {
    foreach ($name in $names) { [Environment]::SetEnvironmentVariable($name, $previous[$name], 'Process') }
    Pop-Location
}
