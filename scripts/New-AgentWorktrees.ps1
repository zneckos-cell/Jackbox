# Creates separate worktrees for approved agent branches. No reset, merge, push or overwrite.
[CmdletBinding()]
param(
    [string[]]$Agents = @('drawing-engine','web','auth-profiles','multiplayer')
)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$known = @('drawing-engine','drawing-ui','web','auth-profiles','multiplayer','game-engine','drawing-sync','awards','draw-and-vote','drawing-relay','drawing-studio','testing')
if (-not (Get-Command git -ErrorAction SilentlyContinue)) { throw 'Git not found.' }
$toplevel = & git -C $root rev-parse --show-toplevel
if ($LASTEXITCODE -ne 0) { throw 'Run Initialize-Project.ps1 and commit your reviewed architecture first.' }
if ((Resolve-Path -LiteralPath $toplevel).Path -ne $root) { throw 'Run from the project root, not a parent repository.' }
# Refuse invocation from a linked worktree. The root .git should be a directory.
if (-not (Test-Path -LiteralPath (Join-Path $root '.git') -PathType Container)) { throw 'Run this only in the primary repository, not a linked worktree.' }
$head = & git -C $root rev-parse --verify HEAD
if ($LASTEXITCODE -ne 0) { throw 'Create the first reviewed Git commit before creating worktrees.' }
$status = & git -C $root status --porcelain
if ($LASTEXITCODE -ne 0) { throw 'Could not check repository status.' }
if ($status) { throw 'Primary repository has uncommitted files. Review and commit or otherwise resolve before creating worktrees.' }
$parent = Split-Path -Parent $root
$name = Split-Path -Leaf $root
$worktreeRoot = Join-Path $parent "$name-worktrees"
$uniqueAgents = @($Agents | Select-Object -Unique)
if ($uniqueAgents.Count -eq 0) { throw 'Select at least one agent.' }
# Validate all targets before making any changes.
foreach ($agent in $uniqueAgents) {
    if ($known -cnotcontains $agent) { throw "Unknown agent '$agent'. Allowed: $($known -join ', ')." }
    $path = Join-Path $worktreeRoot $agent
    if (Test-Path -LiteralPath $path) { throw "Target exists: $path. No files overwritten. Use git worktree list or choose a new agent." }
}
if (-not (Test-Path -LiteralPath $worktreeRoot)) { New-Item -ItemType Directory -Path $worktreeRoot | Out-Null }
Write-Host "New branches will start from $head. Existing branches keep their own HEAD."
foreach ($agent in $uniqueAgents) {
    $branch = "feature/$agent"
    $path = Join-Path $worktreeRoot $agent
    & git -C $root show-ref --verify --quiet "refs/heads/$branch"
    $exists = $LASTEXITCODE
    if ($exists -eq 0) {
        & git -C $root worktree add -- $path $branch
    } elseif ($exists -eq 1) {
        & git -C $root worktree add -b $branch -- $path $head
    } else {
        throw "Could not inspect branch $branch."
    }
    if ($LASTEXITCODE -ne 0) { throw "Could not create $agent. Any earlier worktrees are intact. Inspect git worktree list." }
    Write-Host "Agent $agent : $path"
}
& git -C $root worktree list
if ($LASTEXITCODE -ne 0) { throw 'Could not list worktrees.' }
