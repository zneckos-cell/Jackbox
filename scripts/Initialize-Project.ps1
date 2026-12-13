# Initializes an extracted scaffold WITHOUT installing software, committing or pushing.
[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$required = @('AGENTS.md','README.md','docs/START_HERE.md','docs/CONTRACTS.md','package.json','pnpm-workspace.yaml','apps/web','modules/drawing-engine','games/draw-and-vote','games/drawing-relay')
foreach ($item in $required) {
    if (-not (Test-Path -LiteralPath (Join-Path $root $item))) { throw "Missing $item. Extract the entire ZIP before running." }
}
if (-not (Get-Command git -ErrorAction SilentlyContinue)) { throw 'Git not found. Install Git for Windows, reopen PowerShell, and retry.' }
# Avoid accidentally initializing inside another Git repository.
$existing = & git -C $root rev-parse --show-toplevel 2>$null
if ($LASTEXITCODE -eq 0) {
    $existingPath = (Resolve-Path -LiteralPath $existing).Path
    if ($existingPath -ne $root) { throw "This folder is inside a different Git repository ($existingPath). Move the scaffold or decide explicitly before proceeding." }
    Write-Host "Git repository already initialized: $root"
} else {
    & git -C $root init -b main
    if ($LASTEXITCODE -ne 0) { throw 'Git initialization failed. Ensure your Git supports init -b.' }
}
foreach ($tool in @('node','pnpm')) {
    if (Get-Command $tool -ErrorAction SilentlyContinue) {
        & $tool --version
        if ($LASTEXITCODE -ne 0) { Write-Warning "$tool could not report its version." }
    } else { Write-Warning "$tool is not installed or not in PATH. Install it before development." }
}
Write-Host "Open $root in Codex. Read docs/START_HERE.md and start docs/agent-prompts/00-architecture.md."
Write-Host 'No packages installed, files committed, remote created or data uploaded.'
