[CmdletBinding()]
param([switch]$SkipBuild, [ValidateRange(1, 86400)][int]$RunSeconds)

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
. (Join-Path $PSScriptRoot 'Local-SupabaseCli.ps1')
$startedHere = $false
Push-Location $root
try {
    # Status and start output contain local credentials. Keep them out of the console.
    $status = Invoke-LocalSupabase status
    if ($status.ExitCode -ne 0) {
        Write-Host 'Startar lokal Supabase. Första gången kan det ta några minuter.'
        $start = Invoke-LocalSupabase start
        if ($start.ExitCode -ne 0) { throw 'Lokal Supabase kunde inte starta. Kontrollera Docker Desktop.' }
        $startedHere = $true
    }
    $status = $null
    $options = @{ Accounts = $true; SkipBuild = $SkipBuild }
    if ($RunSeconds) { $options.RunSeconds = $RunSeconds }
    & (Join-Path $PSScriptRoot 'Start-LocalGame.ps1') @options
} finally {
    if ($startedHere) {
        $stop = Invoke-LocalSupabase stop
        if ($stop.ExitCode -ne 0) { Write-Warning 'Den lokala Supabase-miljön kunde inte stoppas automatiskt.' }
    }
    Pop-Location
}
