[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../../../..')).Path
$base = (Resolve-Path -LiteralPath (Join-Path $root 'apps/server/build/pg-local')).Path
$bin = if ($env:JACKBOX_PG_BIN) { (Resolve-Path -LiteralPath $env:JACKBOX_PG_BIN).Path } else { Join-Path $base 'binaries/pgsql/bin' }
$work = Join-Path $base ('browser-smoke-' + [Guid]::NewGuid().ToString('N'))
$data = Join-Path $work 'data'
$pwFile = Join-Path $work 'password.txt'
$previousUrl = $env:JACKBOX_TEST_PG_URL
$started = $false
$listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 0)
$listener.Start()
try { $port = $listener.LocalEndpoint.Port } finally { $listener.Stop() }
$bytes = New-Object byte[] 32
$rng = [Security.Cryptography.RandomNumberGenerator]::Create()
try { $rng.GetBytes($bytes); $password = [Convert]::ToBase64String($bytes).TrimEnd('=').Replace('+','-').Replace('/','_') }
finally { [Array]::Clear($bytes, 0, $bytes.Length); $rng.Dispose() }

try {
    New-Item -ItemType Directory -Path $work | Out-Null
    $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User
    $acl = New-Object Security.AccessControl.DirectorySecurity
    $acl.SetAccessRuleProtection($true, $false)
    $rule = New-Object Security.AccessControl.FileSystemAccessRule($sid, 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow')
    $acl.AddAccessRule($rule)
    Set-Acl -LiteralPath $work -AclObject $acl
    [IO.File]::WriteAllText($pwFile, $password, [Text.Encoding]::ASCII)
    try {
        & (Join-Path $bin 'initdb.exe') -D $data -U jackbox_smoke --auth=scram-sha-256 --pwfile=$pwFile --encoding=UTF8 --no-locale | Out-Null
        if ($LASTEXITCODE -ne 0) { throw 'initdb failed' }
    } finally { if (Test-Path -LiteralPath $pwFile) { Remove-Item -LiteralPath $pwFile -Force } }
    & (Join-Path $bin 'pg_ctl.exe') -D $data -l (Join-Path $work 'postgres.log') -o "-h 127.0.0.1 -p $port" -w start
    if ($LASTEXITCODE -ne 0) { throw 'postgres start failed' }
    $started = $true
    $env:JACKBOX_TEST_PG_URL = "postgresql://jackbox_smoke:${password}@127.0.0.1:$port/postgres"
    & node (Join-Path $PSScriptRoot 'browser-smoke.mjs')
    if ($LASTEXITCODE -ne 0) { throw 'browser smoke failed' }
} finally {
    $env:JACKBOX_TEST_PG_URL = $previousUrl
    $password = $null
    if ($started) {
        & (Join-Path $bin 'pg_ctl.exe') -D $data -m fast -w stop
        if ($LASTEXITCODE -ne 0) { Write-Warning 'Own PostgreSQL cluster did not stop.' }
    }
    if (Test-Path -LiteralPath $work) {
        $resolved = (Resolve-Path -LiteralPath $work).Path
        if ((Split-Path $resolved -Parent) -ne $base -or (Split-Path $resolved -Leaf) -notmatch '^browser-smoke-[0-9a-f]{32}$') { throw 'Unsafe cleanup path' }
        if (Test-Path -LiteralPath $data) {
            & (Join-Path $bin 'pg_ctl.exe') -D $data status 2>&1 | Out-Null
            if ($LASTEXITCODE -eq 3) { Remove-Item -LiteralPath $resolved -Recurse -Force }
            else { Write-Warning 'Cluster status is uncertain. Temporary data retained.' }
        } else { Remove-Item -LiteralPath $resolved -Recurse -Force }
    }
}
