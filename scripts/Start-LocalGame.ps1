[CmdletBinding()]
param(
    [switch]$SkipBuild,
    [switch]$Accounts,
    [switch]$OpenBrowser,
    [ValidateRange(1, 86400)][int]$RunSeconds
)

$ErrorActionPreference = 'Stop'
if ($env:OS -ne 'Windows_NT') { throw 'Windows krävs för DPAPI-skyddet.' }
Add-Type -AssemblyName System.Security
Add-Type -AssemblyName System.IO.Compression.FileSystem
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$build = Join-Path $root 'apps/server/build'
$local = Join-Path $build 'local-game'
$data = Join-Path $local 'data'
$secretsFile = Join-Path $local 'secrets.dpapi'
$marker = Join-Path $local 'jackbox-local-v1'
$lock = $null
$pgStarted = $false
$apiProcess = $null
$webProcess = $null
$pwFile = $null
$savedEnv = @{}
$envNames = @('DATABASE_URL','JACKBOX_GUEST_SECRET','JACKBOX_WEB_SECRET','PORT','JACKBOX_API_URL','JACKBOX_WEB_PORT',
    'JACKBOX_ACCOUNT_ORIGIN','JACKBOX_ACCOUNT_DATABASE_URL','JACKBOX_SUPABASE_URL','JACKBOX_SUPABASE_PUBLISHABLE_KEY')
foreach ($name in $envNames) { $savedEnv[$name] = [Environment]::GetEnvironmentVariable($name, 'Process') }

function Assert-NoReparse([string]$Path) {
    if (Test-Path -LiteralPath $Path) {
        if ((Get-Item -LiteralPath $Path -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) {
            throw 'En lokal arbetskatalog får inte vara en länk eller junction.'
        }
    }
}
function New-SecretText {
    $bytes = New-Object byte[] 32
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes); return [Convert]::ToBase64String($bytes).TrimEnd('=').Replace('+','-').Replace('/','_') }
    finally { [Array]::Clear($bytes, 0, $bytes.Length); $rng.Dispose() }
}
function Get-LoopbackPort {
    $listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 0)
    $listener.Start()
    try { return $listener.LocalEndpoint.Port } finally { $listener.Stop() }
}
function Stop-OwnedProcess($Process) {
    if ($null -ne $Process) {
        try {
            if (-not $Process.HasExited) { Stop-Process -InputObject $Process -Force; $Process.WaitForExit() }
        } catch { Write-Warning 'En egen Node-process kunde inte stoppas.' }
        finally { $Process.Dispose() }
    }
}
function Start-LocalNode([string]$Arguments, [string[]]$RemoveEnvironment) {
    $start = New-Object Diagnostics.ProcessStartInfo
    $start.FileName = $node
    $start.Arguments = $Arguments
    $start.WorkingDirectory = $root
    $start.UseShellExecute = $false
    $start.CreateNoWindow = $true
    foreach ($name in $RemoveEnvironment) { $start.EnvironmentVariables.Remove($name) }
    return [Diagnostics.Process]::Start($start)
}
function Wait-LocalEndpoint([string]$Url, $Process) {
    for ($i = 0; $i -lt 100; $i++) {
        if ($Process.HasExited) { throw 'En startad Node-process avslutades.' }
        try {
            $response = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 2
            if ($response.StatusCode -eq 200) { return }
        } catch { }
        Start-Sleep -Milliseconds 200
    }
    throw 'Den lokala tjänsten svarade inte i tid.'
}
function Assert-BundledPostgres([string]$Archive, [string]$Bin) {
    $expected = 'A8CC32B7B87F849FE02F53A07A08F5F3FEA1941BD607D347F1454E0502806A08'
    if (-not (Test-Path -LiteralPath $Archive -PathType Leaf) -or
        (Get-FileHash -LiteralPath $Archive -Algorithm SHA256).Hash -ne $expected) {
        throw 'Den verifierade EDB-arkivfilen saknas eller har fel checksumma. Se LOCAL_SETUP.md.'
    }
    $zip = [IO.Compression.ZipFile]::OpenRead($Archive)
    $sha = [Security.Cryptography.SHA256]::Create()
    try {
        $checked = 0
        foreach ($entry in $zip.Entries) {
            if ($entry.FullName -notmatch '^pgsql/(bin|lib)/[^/]+\.(exe|dll)$') { continue }
            $relative = $entry.FullName.Substring('pgsql/'.Length).Replace('/', [IO.Path]::DirectorySeparatorChar)
            $file = Join-Path (Split-Path $Bin -Parent) $relative
            if (-not (Test-Path -LiteralPath $file -PathType Leaf)) { throw 'En PostgreSQL-binär saknas.' }
            $stream = $entry.Open()
            try { $archiveHash = [Convert]::ToBase64String($sha.ComputeHash($stream)) } finally { $stream.Dispose() }
            $stream = [IO.File]::OpenRead($file)
            try { $fileHash = [Convert]::ToBase64String($sha.ComputeHash($stream)) } finally { $stream.Dispose() }
            if ($archiveHash -ne $fileHash) { throw 'En PostgreSQL-binär skiljer sig från EDB-arkivet.' }
            $checked++
        }
        if ($checked -lt 3) { throw 'Ogiltigt PostgreSQL-arkiv.' }
    } finally { $sha.Dispose(); $zip.Dispose() }
}

try {
    Assert-NoReparse (Join-Path $root 'apps/server')
    Assert-NoReparse $build
    Assert-NoReparse $local
    if (Test-Path -LiteralPath $local) {
        if (-not (Test-Path -LiteralPath $marker -PathType Leaf)) { throw 'Arbetskatalogen saknar startarens markör.' }
    } else {
        New-Item -ItemType Directory -Path $local -Force | Out-Null
        $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User
        $acl = New-Object Security.AccessControl.DirectorySecurity
        $acl.SetAccessRuleProtection($true, $false)
        $rule = New-Object Security.AccessControl.FileSystemAccessRule(
            $sid, 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow')
        $acl.AddAccessRule($rule)
        Set-Acl -LiteralPath $local -AclObject $acl
        [IO.File]::WriteAllText($marker, '1')
    }
    foreach ($path in @($marker, $data, $secretsFile, (Join-Path $local 'launcher.lock'))) { Assert-NoReparse $path }
    $lock = [IO.File]::Open((Join-Path $local 'launcher.lock'), 'OpenOrCreate', 'ReadWrite', 'None')
    if ($env:JACKBOX_PG_BIN) {
        $bin = (Resolve-Path -LiteralPath $env:JACKBOX_PG_BIN).Path
    } else {
        $pgRoot = Join-Path $build 'pg-local'
        $bin = Join-Path $pgRoot 'binaries/pgsql/bin'
        Assert-BundledPostgres (Join-Path $pgRoot 'postgresql-17.12-4-windows-x64-binaries.zip') $bin
    }
    foreach ($name in @('postgres.exe','initdb.exe','pg_ctl.exe')) {
        if (-not (Test-Path -LiteralPath (Join-Path $bin $name) -PathType Leaf)) { throw 'PostgreSQL-binärer saknas.' }
    }
    if (Test-Path -LiteralPath $secretsFile) {
        $encrypted = [IO.File]::ReadAllBytes($secretsFile)
        $plain = [Security.Cryptography.ProtectedData]::Unprotect($encrypted, $null, 'CurrentUser')
        try { $secrets = [Text.Encoding]::UTF8.GetString($plain) | ConvertFrom-Json }
        finally { [Array]::Clear($plain, 0, $plain.Length) }
        if (-not $secrets.password -or -not $secrets.guest) { throw 'Ogiltig lokal hemlighetsfil.' }
        if (-not $secrets.web) {
            $secrets | Add-Member -NotePropertyName web -NotePropertyValue (New-SecretText)
            $plain = [Text.Encoding]::UTF8.GetBytes(($secrets | ConvertTo-Json -Compress))
            try {
                $encrypted = [Security.Cryptography.ProtectedData]::Protect($plain, $null, 'CurrentUser')
                [IO.File]::WriteAllBytes($secretsFile, $encrypted)
            } finally { [Array]::Clear($plain, 0, $plain.Length) }
        }
    } else {
        if (Test-Path -LiteralPath $data) { throw 'Kluster finns utan motsvarande hemligheter.' }
        $secrets = @{ password = New-SecretText; guest = New-SecretText; web = New-SecretText }
        $plain = [Text.Encoding]::UTF8.GetBytes(($secrets | ConvertTo-Json -Compress))
        try {
            $encrypted = [Security.Cryptography.ProtectedData]::Protect($plain, $null, 'CurrentUser')
            [IO.File]::WriteAllBytes($secretsFile, $encrypted)
        } finally { [Array]::Clear($plain, 0, $plain.Length) }
    }
    if (-not (Test-Path -LiteralPath (Join-Path $data 'PG_VERSION') -PathType Leaf)) {
        if (Test-Path -LiteralPath $data) { throw 'Ofullständigt kluster finns. Granska katalogen innan återställning.' }
        $pwFile = Join-Path $local ('pw-' + [Guid]::NewGuid().ToString('N') + '.tmp')
        try {
            $stream = [IO.File]::Open($pwFile, 'CreateNew', 'Write', 'None')
            try {
                $bytes = [Text.Encoding]::ASCII.GetBytes([string]$secrets.password + "`n")
                try { $stream.Write($bytes, 0, $bytes.Length) } finally { [Array]::Clear($bytes, 0, $bytes.Length) }
            } finally { $stream.Dispose() }
            & (Join-Path $bin 'initdb.exe') -D $data -U jackbox_dev --auth-host=scram-sha-256 --auth-local=scram-sha-256 --pwfile=$pwFile --encoding=UTF8 --locale=C
            if ($LASTEXITCODE -ne 0) { throw 'initdb misslyckades.' }
        } finally {
            if ($pwFile -and (Test-Path -LiteralPath $pwFile)) { Remove-Item -LiteralPath $pwFile -Force }
            $pwFile = $null
        }
    }
    & (Join-Path $bin 'pg_ctl.exe') -D $data status *> $null
    if ($LASTEXITCODE -ne 3) { throw 'Utvecklingsklustret är redan igång eller kan inte kontrolleras.' }
    if (-not $SkipBuild) {
        Push-Location $root
        try {
            & npx.cmd --yes pnpm@11.25.0 --config.verify-deps-before-run=false run build
            if ($LASTEXITCODE -ne 0) { throw 'Kontraktsbygget misslyckades.' }
            & npx.cmd --yes pnpm@11.25.0 --config.verify-deps-before-run=false -r --if-present run build
            if ($LASTEXITCODE -ne 0) { throw 'Workspace-bygget misslyckades.' }
        } finally { Pop-Location }
    }
    $pgPort = Get-LoopbackPort
    $apiPort = Get-LoopbackPort
    while ($apiPort -eq $pgPort) { $apiPort = Get-LoopbackPort }
    if ($Accounts) {
        $webPort = 4173
        $probe = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, $webPort)
        try { $probe.Start() } finally { $probe.Stop() }
        # Capture local credentials without printing them or writing them to disk.
        . (Join-Path $PSScriptRoot 'Local-SupabaseCli.ps1')
        $result = Invoke-LocalSupabase status
        if ($result.ExitCode -ne 0) { throw 'Starta lokal Supabase med Start-LocalAccounts.ps1 först.' }
        $status = $result.Output | ConvertFrom-Json
        if (-not $status.API_URL -or -not $status.DB_URL -or -not $status.PUBLISHABLE_KEY) {
            throw 'Lokala Supabase-uppgifter saknas.'
        }
        foreach ($url in @($status.API_URL, $status.DB_URL)) {
            if (([uri]$url).Host -ne '127.0.0.1') { throw 'Endast lokal Supabase tillåts.' }
        }
        $env:JACKBOX_ACCOUNT_ORIGIN = 'http://127.0.0.1:4173'
        $env:JACKBOX_ACCOUNT_DATABASE_URL = [string]$status.DB_URL
        $env:JACKBOX_SUPABASE_URL = [string]$status.API_URL
        $env:JACKBOX_SUPABASE_PUBLISHABLE_KEY = [string]$status.PUBLISHABLE_KEY
        $result = $null
        $status = $null
    } else {
        $webPort = Get-LoopbackPort
        while ($webPort -eq $pgPort -or $webPort -eq $apiPort) { $webPort = Get-LoopbackPort }
    }
    # Even a timed-out start may have launched this previously stopped cluster.
    $pgStarted = $true
    & (Join-Path $bin 'pg_ctl.exe') -D $data -l (Join-Path $local 'postgres.log') -o "-h 127.0.0.1 -p $pgPort" -w start
    if ($LASTEXITCODE -ne 0) { throw 'PostgreSQL kunde inte starta.' }
    $env:DATABASE_URL = "postgresql://jackbox_dev:$($secrets.password)@127.0.0.1:$pgPort/postgres"
    $env:JACKBOX_GUEST_SECRET = [string]$secrets.guest
    $env:JACKBOX_WEB_SECRET = [string]$secrets.web
    $env:PORT = [string]$apiPort
    $env:JACKBOX_API_URL = "http://127.0.0.1:$apiPort"
    $env:JACKBOX_WEB_PORT = [string]$webPort
    $node = (Get-Command node -ErrorAction Stop).Source
    Push-Location $root
    try {
        & $node 'apps/server/dist/src/main.js' '--migrate'
        if ($LASTEXITCODE -ne 0) { throw 'Databasmigreringen misslyckades.' }
        $apiProcess = Start-LocalNode 'apps/server/dist/src/main.js' @('JACKBOX_WEB_SECRET')
        Wait-LocalEndpoint "$($env:JACKBOX_API_URL)/health" $apiProcess
        $webCode = "import('./apps/web/dist/apps/web/src/preview.js').then(m=>m.startPreview(Number(process.env.JACKBOX_WEB_PORT)))"
        $webProcess = Start-LocalNode ('--input-type=module -e "' + $webCode + '"') @('DATABASE_URL','JACKBOX_GUEST_SECRET','PORT',
            'JACKBOX_ACCOUNT_DATABASE_URL','JACKBOX_SUPABASE_PUBLISHABLE_KEY','JACKBOX_SUPABASE_URL')
        Wait-LocalEndpoint "http://127.0.0.1:$webPort/play/sv" $webProcess
        Write-Host "Jackbox lokalt: http://127.0.0.1:$webPort/play/sv"
        if ($OpenBrowser) {
            try { Start-Process "http://127.0.0.1:$webPort/play/sv" }
            catch { Write-Warning 'Webbläsaren kunde inte öppnas. Använd adressen ovan.' }
        }
        if ($Accounts) { Write-Host "Konton lokalt: http://127.0.0.1:$webPort/accounts/sv" }
        Write-Host 'Låt fönstret vara öppet. Avsluta med Ctrl+C.'
        $watch = [Diagnostics.Stopwatch]::StartNew()
        while (-not $apiProcess.HasExited -and -not $webProcess.HasExited) {
            if ($RunSeconds -and $watch.Elapsed.TotalSeconds -ge $RunSeconds) { break }
            Start-Sleep -Seconds 1
        }
        if ($apiProcess.HasExited -or $webProcess.HasExited) { throw 'En lokal Node-process avslutades oväntat.' }
    } finally { Pop-Location }
} finally {
    Stop-OwnedProcess $webProcess
    Stop-OwnedProcess $apiProcess
    if ($pgStarted) {
        try {
            & (Join-Path $bin 'pg_ctl.exe') -D $data -m fast -w stop
            if ($LASTEXITCODE -ne 0) { Write-Warning 'Det egna PostgreSQL-klustret kunde inte stoppas.' }
        } catch { Write-Warning 'Det egna PostgreSQL-klustret kunde inte stoppas.' }
    }
    if ($pwFile -and (Test-Path -LiteralPath $pwFile)) { Remove-Item -LiteralPath $pwFile -Force }
    if ($lock) { $lock.Dispose() }
    foreach ($name in $envNames) { [Environment]::SetEnvironmentVariable($name, $savedEnv[$name], 'Process') }
    $secrets = $null
}
