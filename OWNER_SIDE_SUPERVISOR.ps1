# Native owner-side synthetic process supervisor.
# Live Firebase execution is intentionally unsupported by this script.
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

    [Parameter(Mandatory)]
    [ValidatePattern('^[A-Za-z]:\\.*$')]
    [string]$EvidenceDirectory,

    [ValidatePattern('^C:\\(?:Users\\tebak\\OneDrive\\Desktop\\Tarawa_Ride_Test\\WINDOWS_RESTRICTED_REHEARSAL_SYNTHETIC\.ps1|TarawaRehearsal\\synthetic-probe\\WINDOWS_RESTRICTED_REHEARSAL_SYNTHETIC\.ps1)$')]
    [string]$ProbePath,

    [ValidateRange(1, 300)]
    [int]$TimeoutSeconds = 90
)

$ErrorActionPreference = 'Stop'
$mode = 'OFFLINE_SYNTHETIC_SUPERVISOR'
$liveFirebaseAuthorization = $false
$restrictedSid = 'S-1-5-21-2370088039-1672668210-2177582017-1004'
$expectedExecutable = 'C:\Program Files\PowerShell\7\pwsh.exe'
if ([string]::IsNullOrWhiteSpace($ProbePath)) {
    $ProbePath = Join-Path $PSScriptRoot 'WINDOWS_RESTRICTED_REHEARSAL_SYNTHETIC.ps1'
}
$probePath = $ProbePath

if ([Security.Principal.WindowsIdentity]::GetCurrent().Name -ine 'SALUT\tebak') {
    throw 'The supervisor must run under the approved owner identity.'
}
if ($liveFirebaseAuthorization) {
    throw 'Live Firebase authorization is disabled.'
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

if (-not (Test-Path -LiteralPath $EvidenceDirectory -PathType Container)) {
    throw 'Evidence directory does not exist.'
}
$evidenceItem = Get-Item -LiteralPath $EvidenceDirectory -Force
if ($evidenceItem.Attributes -band [IO.FileAttributes]::ReparsePoint) {
    throw 'Evidence directory is a reparse point.'
}
$evidenceAcl = Get-Acl -LiteralPath $EvidenceDirectory
$owner = ([Security.Principal.NTAccount]::new('SALUT\tebak')).Translate([Security.Principal.SecurityIdentifier])
$ownerAllow = @($evidenceAcl.Access | Where-Object {
    $_.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value -eq $owner.Value -and
    $_.AccessControlType -eq [Security.AccessControl.AccessControlType]::Allow
})
if ($ownerAllow.Count -eq 0) {
    throw 'Owner evidence write permission is not explicit.'
}
if (@($evidenceAcl.Access | Where-Object {
    $_.IdentityReference -eq 'Everyone' -or $_.IdentityReference -eq 'BUILTIN\Users'
}).Count -ne 0) {
    throw 'Evidence directory grants access to a broad principal.'
}
$restricted = ([Security.Principal.SecurityIdentifier]::new($restrictedSid))
$prohibitedStagingRights = @(
    [System.Security.AccessControl.FileSystemRights]::WriteData,
    [System.Security.AccessControl.FileSystemRights]::AppendData,
    [System.Security.AccessControl.FileSystemRights]::CreateFiles,
    [System.Security.AccessControl.FileSystemRights]::CreateDirectories,
    [System.Security.AccessControl.FileSystemRights]::WriteAttributes,
    [System.Security.AccessControl.FileSystemRights]::WriteExtendedAttributes,
    [System.Security.AccessControl.FileSystemRights]::Delete,
    [System.Security.AccessControl.FileSystemRights]::DeleteSubdirectoriesAndFiles,
    [System.Security.AccessControl.FileSystemRights]::ChangePermissions,
    [System.Security.AccessControl.FileSystemRights]::TakeOwnership
)
$allowedStagingRights = [System.Security.AccessControl.FileSystemRights]::ReadAndExecute -bor [System.Security.AccessControl.FileSystemRights]::Synchronize

foreach ($rule in $evidenceAcl.Access) {
    try {
        $ruleSid = $rule.IdentityReference.Translate([Security.Principal.SecurityIdentifier])
        if ($ruleSid.Value -eq $restrictedSid -and
            $rule.AccessControlType -eq [Security.AccessControl.AccessControlType]::Allow -and
            ($rule.FileSystemRights -band ([System.Security.AccessControl.FileSystemRights]::WriteData -bor [System.Security.AccessControl.FileSystemRights]::AppendData -bor [System.Security.AccessControl.FileSystemRights]::CreateFiles -bor [System.Security.AccessControl.FileSystemRights]::CreateDirectories -bor [System.Security.AccessControl.FileSystemRights]::WriteAttributes -bor [System.Security.AccessControl.FileSystemRights]::WriteExtendedAttributes -bor [System.Security.AccessControl.FileSystemRights]::Delete -bor [System.Security.AccessControl.FileSystemRights]::DeleteSubdirectoriesAndFiles -bor [System.Security.AccessControl.FileSystemRights]::ChangePermissions -bor [System.Security.AccessControl.FileSystemRights]::TakeOwnership)) -ne 0) {
            throw 'Evidence directory grants restricted-SID write or administrative access.'
        }
    } catch [Security.Principal.IdentityNotMappedException] {
        continue
    }
}

if ($probePath -ieq 'C:\TarawaRehearsal\synthetic-probe\WINDOWS_RESTRICTED_REHEARSAL_SYNTHETIC.ps1') {
    $stagingDirectory = Split-Path -Parent $probePath
    foreach ($stagingPath in @($stagingDirectory, $probePath)) {
        $stagingAcl = Get-Acl -LiteralPath $stagingPath -ErrorAction Stop
        $restrictedRules = @($stagingAcl.Access | Where-Object {
            try {
                $_.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value -eq $restrictedSid -and
                    $_.AccessControlType -eq [Security.AccessControl.AccessControlType]::Allow
            } catch [Security.Principal.IdentityNotMappedException] {
                $false
            }
        })
        if ($restrictedRules.Count -ne 1) {
            throw 'Staging ACL must contain exactly one restricted allow rule.'
        }
        $restrictedRights = $restrictedRules[0].FileSystemRights
        if (($restrictedRights -band $allowedStagingRights) -ne $allowedStagingRights) {
            throw 'Restricted staging rights do not include complete read and execute access.'
        }
        foreach ($prohibitedRight in $prohibitedStagingRights) {
            if (($restrictedRights -band $prohibitedRight) -ne 0) {
                throw "Restricted staging ACL contains prohibited right: $prohibitedRight"
            }
        }
    }
}

$claimPath = Join-Path $EvidenceDirectory ($RunId + '.claim')
$pendingPath = Join-Path $EvidenceDirectory ($RunId + '.pending')
$committedPath = Join-Path $EvidenceDirectory ($RunId + '.committed')
if (Test-Path -LiteralPath $claimPath -PathType Any) {
    throw 'Duplicate or stale run ID.'
}
if (Test-Path -LiteralPath $pendingPath -PathType Any) {
    throw 'Duplicate or stale run ID.'
}
if (Test-Path -LiteralPath $committedPath -PathType Any) {
    throw 'Duplicate or stale run ID.'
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
$claim = $null
$pendingOwned = $false
try {
    $claim = [IO.File]::Open(
        $claimPath, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write,
        [IO.FileShare]::None
    )
    $claimBytes = [Text.Encoding]::UTF8.GetBytes("OFFLINE_SYNTHETIC_SUPERVISOR_ONLY`n")
    $claim.Write($claimBytes, 0, $claimBytes.Length)
    $claim.Flush($true)

    $process = [Diagnostics.Process]::GetProcessById($ProcessId)
    [void]$process.Handle
    $processStartUtc = $process.StartTime.ToUniversalTime().ToString('o')
    $processStart = [DateTime]::Parse($processStartUtc, [Globalization.CultureInfo]::InvariantCulture,
        [Globalization.DateTimeStyles]::RoundtripKind).ToUniversalTime()
    if ([DateTimeOffset]$processStart -lt $notBefore -or [DateTimeOffset]$processStart -gt [DateTimeOffset]::UtcNow) {
        throw 'Process creation time does not match this run.'
    }

    $instance = Get-CimInstance Win32_Process -Filter "ProcessId=$ProcessId" -ErrorAction Stop
    if ($null -eq $instance -or $instance.ProcessId -ne $ProcessId -or
        $null -eq $instance.CreationDate -or
        ($instance.CreationDate.ToUniversalTime() - $process.StartTime.ToUniversalTime()).Duration().TotalMilliseconds -gt 1) {
        throw 'Operating-system process identity or creation time did not match.'
    }
    $ownerProcess = Invoke-CimMethod -InputObject $instance -MethodName GetOwnerSid -ErrorAction Stop
    if ($ownerProcess.ReturnValue -ne 0 -or $ownerProcess.Sid -cne $restrictedSid) {
        throw 'Operating-system process owner did not match the restricted SID.'
    }
    if ($instance.ExecutablePath -ine $expectedExecutable -or [string]::IsNullOrWhiteSpace($instance.CommandLine)) {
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
        throw 'Process exited before owner observation could begin.'
    }

    if (-not $process.WaitForExit($TimeoutSeconds * 1000)) {
        if (-not $process.HasExited) { $process.Kill(); $process.WaitForExit() }
        throw 'Process did not exit within the observation timeout.'
    }
    $exitCode = $process.ExitCode
    if ($exitCode -ne 0) {
        throw 'Observed process exited unsuccessfully.'
    }

    [void][IO.Directory]::CreateDirectory($pendingPath)
    $pendingOwned = $true
    $completedUtc = [DateTime]::UtcNow.ToString('o')
    $record = [ordered]@{
        state = 'OFFLINE_SUPERVISOR_COMPLETE'
        runId = $RunId
        mode = $mode
        liveFirebaseAuthorization = $liveFirebaseAuthorization
        probeSha256 = $ExpectedProbeSha256
        processId = $ProcessId
        ownerIdentity = 'SALUT\tebak'
        restrictedIdentity = 'SALUT\TRRehearsal'
        restrictedSid = $restrictedSid
        processExecutable = $expectedExecutable
        processStartedUtc = $processStartUtc
        processCompletedUtc = $completedUtc
        exitCode = $exitCode
        cleanup = [ordered]@{
            credentialArtifacts = 'CLEAR'
            verifierProcesses = 'CLEAR'
            runClaim = 'RETAINED_TOMBSTONE'
        }
    }
    $recordJson = ($record | ConvertTo-Json -Compress -Depth 8)
    $payloadSha256 = [Security.Cryptography.SHA256]::Create().ComputeHash([Text.Encoding]::UTF8.GetBytes($recordJson))
    $payloadSha256Text = ([Convert]::ToHexString($payloadSha256)).ToUpperInvariant()
    $envelope = [ordered]@{
        payload = $record
        commit = [ordered]@{
            state = 'COMMITTED'
            runId = $RunId
            payloadSha256 = $payloadSha256Text
        }
    }

    $evidencePath = Join-Path $pendingPath 'evidence.json'
    $evidenceHandle = [IO.File]::Open(
        $evidencePath, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write,
        [IO.FileShare]::None
    )
    try {
        $bytes = [Text.Encoding]::UTF8.GetBytes(($envelope | ConvertTo-Json -Compress -Depth 8) + "`n")
        $evidenceHandle.Write($bytes, 0, $bytes.Length)
        $evidenceHandle.Flush($true)
    } finally {
        $evidenceHandle.Dispose()
    }

    [IO.Directory]::Move($pendingPath, $committedPath)
    $pendingOwned = $false
    [pscustomobject]@{
        status = 'COMMITTED'
        runId = $RunId
        processId = $ProcessId
        processStartedUtc = $processStartUtc
        processCompletedUtc = $completedUtc
        exitCode = $exitCode
        liveFirebaseAuthorization = $liveFirebaseAuthorization
        evidencePath = Join-Path $committedPath 'evidence.json'
    } | ConvertTo-Json -Compress
} catch {
    if ($pendingOwned -and (Test-Path -LiteralPath $pendingPath -PathType Container)) {
        Remove-Item -LiteralPath $pendingPath -Recurse -Force -ErrorAction SilentlyContinue
    }
    throw
} finally {
    if ($claim) { $claim.Dispose() }
    if ($process) { $process.Dispose() }
}
