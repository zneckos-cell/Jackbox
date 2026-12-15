function Invoke-LocalSupabase {
    param([Parameter(Mandatory)][ValidateSet('status','start','stop')][string]$Command)

    $npx = (Get-Command npx.cmd -CommandType Application -ErrorAction Stop).Source
    $arguments = switch ($Command) {
        'status' { 'status --output json' }
        'start' { 'start' }
        'stop' { 'stop --project-id jackbox-local' }
    }
    # Windows PowerShell 5.1 can turn native stderr into a terminating error.
    # Read both streams directly, keeping CLI credentials out of the console.
    $info = New-Object Diagnostics.ProcessStartInfo
    $info.FileName = $env:ComSpec
    $info.Arguments = '/d /s /c ""{0}" --yes supabase@3.6.0 {1}"' -f $npx, $arguments
    $info.WorkingDirectory = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
    $info.UseShellExecute = $false
    $info.CreateNoWindow = $true
    $info.RedirectStandardOutput = $true
    $info.RedirectStandardError = $true
    $process = New-Object Diagnostics.Process
    $process.StartInfo = $info
    try {
        $null = $process.Start()
        $stdout = $process.StandardOutput.ReadToEndAsync()
        $stderr = $process.StandardError.ReadToEndAsync()
        $process.WaitForExit()
        $output = $stdout.GetAwaiter().GetResult()
        $null = $stderr.GetAwaiter().GetResult()
        return [pscustomobject]@{ ExitCode = $process.ExitCode; Output = $output }
    } finally { $process.Dispose() }
}
