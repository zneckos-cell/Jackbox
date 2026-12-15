[CmdletBinding()]
param([switch]$SkipBuild, [ValidateRange(1, 86400)][int]$RunSeconds)

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$startedHere = $false
Push-Location $root
try {
    # Status and start output contain local credentials. Keep them out of the console.
    $null = & npx --yes supabase@3.6.0 status --output json 2>$null
    if ($LASTEXITCODE -ne 0) {
        $null = & npx --yes supabase@3.6.0 start 2>&1
        if ($LASTEXITCODE -ne 0) { throw 'Lokal Supabase kunde inte starta. Kontrollera Docker Desktop.' }
        $startedHere = $true
    }
    $options = @{ Accounts = $true; SkipBuild = $SkipBuild }
    if ($RunSeconds) { $options.RunSeconds = $RunSeconds }
    & (Join-Path $PSScriptRoot 'Start-LocalGame.ps1') @options
} finally {
    if ($startedHere) {
        $null = & npx --yes supabase@3.6.0 stop --project-id jackbox-local 2>&1
        if ($LASTEXITCODE -ne 0) { Write-Warning 'Den lokala Supabase-miljön kunde inte stoppas automatiskt.' }
    }
    Pop-Location
}
