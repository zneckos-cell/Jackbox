[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../../../..')).Path
. (Join-Path $root 'scripts/Local-SupabaseCli.ps1')
$names = @('JACKBOX_REAL_AUTH_URL', 'JACKBOX_REAL_MAIL_URL', 'JACKBOX_REAL_DB_URL', 'JACKBOX_REAL_KEY')
$previous = @{}
foreach ($name in $names) { $previous[$name] = [Environment]::GetEnvironmentVariable($name, 'Process') }
Push-Location $root
try {
    # Keep local Supabase credentials out of the console.
    $result = Invoke-LocalSupabase status
    if ($result.ExitCode -ne 0) { throw 'Starta den lokala Supabase-miljön först.' }
    $status = $result.Output | ConvertFrom-Json
    $env:JACKBOX_REAL_AUTH_URL = [string]$status.API_URL
    $env:JACKBOX_REAL_MAIL_URL = [string]$status.MAILPIT_URL
    $env:JACKBOX_REAL_DB_URL = [string]$status.DB_URL
    $env:JACKBOX_REAL_KEY = [string]$status.PUBLISHABLE_KEY
    $result = $null
    $status = $null
    & node 'apps/server/tests/real-supabase/browser-guest-link.mjs'
    if ($LASTEXITCODE -ne 0) { throw 'Webbläsarprovet misslyckades.' }
} finally {
    foreach ($name in $names) { [Environment]::SetEnvironmentVariable($name, $previous[$name], 'Process') }
    Pop-Location
}
