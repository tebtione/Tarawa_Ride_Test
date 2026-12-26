[CmdletBinding()]
param(
    [Parameter(Mandatory)]
    [ValidateRange(1, 2147483647)]
    [int]$ProcessId,

    [Parameter(Mandatory)]
    [ValidatePattern('^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$')]
    [string]$RunId,

    [Parameter(Mandatory)]
    [string]$NotBeforeUtc,

    [Parameter(Mandatory)]
    [ValidatePattern('^[A-F0-9]{64}$')]
    [string]$ExpectedProbeSha256,

    [ValidatePattern('^C:\\(?:Users\\tebak\\OneDrive\\Desktop\\Tarawa_Ride_Test\\WINDOWS_RESTRICTED_REHEARSAL_SYNTHETIC\.ps1|TarawaRehearsal\\synthetic-probe\\WINDOWS_RESTRICTED_REHEARSAL_SYNTHETIC\.ps1)$')]
    [string]$ProbePath
)

$ErrorActionPreference = 'Stop'
if ([string]::IsNullOrWhiteSpace($ProbePath)) {
    $ProbePath = Join-Path $PSScriptRoot 'WINDOWS_RESTRICTED_REHEARSAL_SYNTHETIC.ps1'
}
$probePath = $ProbePath
$expectedExecutable = 'C:\Program Files\PowerShell\7\pwsh.exe'
$restrictedSid = 'S-1-5-21-2370088039-1672668210-2177582017-1004'

if ([Security.Principal.WindowsIdentity]::GetCurrent().Name -ine 'SALUT\tebak') {
    throw 'The observer must run under the approved owner identity.'
}

$notBefore = [DateTimeOffset]::MinValue
if (-not [DateTimeOffset]::TryParseExact(
    $NotBeforeUtc, 'o', [Globalization.CultureInfo]::InvariantCulture,
    [Globalization.DateTimeStyles]::None, [ref]$notBefore
) -or $notBefore.Offset -ne [TimeSpan]::Zero) {
    throw 'Invalid owner-generated UTC start boundary.'
}
$now = [DateTimeOffset]::UtcNow
if ($notBefore -gt $now -or ($now - $notBefore).TotalMinutes -gt 5) {
    throw 'The owner-generated start boundary is outside the observation window.'
}
if ((Get-FileHash -LiteralPath $probePath -Algorithm SHA256).Hash -cne $ExpectedProbeSha256) {
    throw 'Probe hash does not match the approved value.'
}

if (-not ('TarawaCommandLineArguments' -as [type])) {
    Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class TarawaCommandLineArguments {
    [DllImport("shell32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    public static extern IntPtr CommandLineToArgvW(string commandLine, out int argc);
    [DllImport("kernel32.dll")]
    public static extern IntPtr LocalFree(IntPtr memory);
}
'@
}

$process = $null
try {
    $process = [Diagnostics.Process]::GetProcessById($ProcessId)
    [void]$process.Handle
    $creationUtc = $process.StartTime.ToUniversalTime()
    if ($creationUtc -lt $notBefore.UtcDateTime -or $creationUtc -gt [DateTime]::UtcNow) {
        throw 'Process creation time does not match this run.'
    }

    $instance = Get-CimInstance Win32_Process -Filter "ProcessId=$ProcessId" -ErrorAction Stop
    if ($null -eq $instance -or $instance.ProcessId -ne $ProcessId -or
        $null -eq $instance.CreationDate -or
        ($instance.CreationDate.ToUniversalTime() - $creationUtc).Duration().TotalMilliseconds -gt 1) {
        throw 'Operating-system process identity or creation time did not match.'
    }
    $owner = Invoke-CimMethod -InputObject $instance -MethodName GetOwnerSid -ErrorAction Stop
    if ($owner.ReturnValue -ne 0 -or $owner.Sid -cne $restrictedSid) {
        throw 'Operating-system process owner did not match the restricted SID.'
    }
    if ($instance.ExecutablePath -ine $expectedExecutable -or
        [string]::IsNullOrWhiteSpace($instance.CommandLine)) {
        throw 'Operating-system executable or arguments did not match.'
    }

    [int]$argumentCount = 0
    $argumentPointer = [TarawaCommandLineArguments]::CommandLineToArgvW(
        $instance.CommandLine, [ref]$argumentCount
    )
    if ($argumentPointer -eq [IntPtr]::Zero) {
        throw 'Could not inspect process arguments.'
    }
    try {
        $arguments = @(
            for ($index = 0; $index -lt $argumentCount; $index++) {
                [Runtime.InteropServices.Marshal]::PtrToStringUni(
                    [Runtime.InteropServices.Marshal]::ReadIntPtr($argumentPointer, $index * [IntPtr]::Size)
                )
            }
        )
    } finally {
        [void][TarawaCommandLineArguments]::LocalFree($argumentPointer)
    }
    if ($arguments.Count -ne 9 -or
        $arguments[0] -ine $expectedExecutable -or
        $arguments[1] -ine '-NoProfile' -or
        $arguments[2] -ine '-NonInteractive' -or
        $arguments[3] -ine '-File' -or
        $arguments[4] -ine $probePath -or
        $arguments[5] -ine '-RunId' -or
        $arguments[6] -cne $RunId -or
        $arguments[7] -ine '-ObservationSeconds' -or
        $arguments[8] -cne '60') {
        throw 'Operating-system process arguments do not match the approved run.'
    }
    if ($process.HasExited) {
        throw 'Process exited before its identity could be established.'
    }
    if (-not $process.WaitForExit(90000)) {
        throw 'Process did not exit within the observation timeout.'
    }
    if ($process.ExitCode -ne 0) {
        throw 'Observed process exited unsuccessfully.'
    }
    [pscustomobject]@{
        mode = 'OFFLINE_SYNTHETIC_PROCESS_OBSERVATION_ONLY'
        runId = $RunId
        processId = $ProcessId
        processCreatedUtc = $creationUtc.ToString('o')
        ownerSid = $owner.Sid
        exitCode = $process.ExitCode
        observedExitUtc = [DateTime]::UtcNow.ToString('o')
        probeSha256 = $ExpectedProbeSha256
        liveFirebaseAuthorization = $false
    } | ConvertTo-Json -Compress
} finally {
    if ($process) { $process.Dispose() }
}
