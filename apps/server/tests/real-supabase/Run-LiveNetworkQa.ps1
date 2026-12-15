[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../../../..')).Path
. (Join-Path $root 'scripts/Local-SupabaseCli.ps1')
$previous = [Environment]::GetEnvironmentVariable('JACKBOX_REAL_DB_URL', 'Process')
Push-Location $root
try {
    $result = Invoke-LocalSupabase status
    if ($result.ExitCode -ne 0) { throw 'Starta den lokala Supabase-miljön först.' }
    $status = $result.Output | ConvertFrom-Json
    $env:JACKBOX_REAL_DB_URL = [string]$status.DB_URL
    $result = $null
    $status = $null
    & node 'apps/server/tests/real-supabase/live-network-qa.mjs'
    if ($LASTEXITCODE -ne 0) { throw 'Nätverksprovet misslyckades.' }
} finally {
    [Environment]::SetEnvironmentVariable('JACKBOX_REAL_DB_URL', $previous, 'Process')
    Pop-Location
}
