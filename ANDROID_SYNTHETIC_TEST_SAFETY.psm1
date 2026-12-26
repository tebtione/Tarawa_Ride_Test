Set-StrictMode -Version Latest

function New-AndroidSyntheticDeadline {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)][ValidateRange(1, 1800)][int]$DurationSeconds,
        [long]$StartTimestamp = [Diagnostics.Stopwatch]::GetTimestamp(),
        [long]$Frequency = [Diagnostics.Stopwatch]::Frequency,
        [DateTimeOffset]$StartedUtc = [DateTimeOffset]::MinValue
    )

    if ($Frequency -le 0) { throw 'A positive monotonic clock frequency is required.' }
    if ($StartedUtc -eq [DateTimeOffset]::MinValue) { $StartedUtc = [DateTimeOffset]::UtcNow }
    $deadlineDelta = [decimal]$DurationSeconds * [decimal]$Frequency
    if ($deadlineDelta -gt [long]::MaxValue - $StartTimestamp) {
        throw 'The requested deadline overflows the monotonic timestamp range.'
    }

    [pscustomobject]@{
        Version = 1
        StartedUtc = $StartedUtc.ToUniversalTime().ToString('o')
        DeadlineUtc = $StartedUtc.AddSeconds($DurationSeconds).ToUniversalTime().ToString('o')
        DurationSeconds = $DurationSeconds
        StartTimestamp = $StartTimestamp
        DeadlineTimestamp = [long]($StartTimestamp + $deadlineDelta)
        StopwatchFrequency = $Frequency
        LiveFirebaseAuthorization = $false
    }
}

function Get-AndroidSyntheticActionDecision {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)][long]$NowTimestamp,
        [Parameter(Mandatory)][long]$DeadlineTimestamp,
        [Parameter(Mandatory)][bool]$WatchdogHealthy,
        [Parameter(Mandatory)][string]$Action
    )

    if ($Action -ne 'ForceStopSynthetic' -and -not $WatchdogHealthy) {
        return [pscustomobject]@{ Allowed = $false; CleanupOnly = $true; Reason = 'WatchdogUnavailable' }
    }
    if ($Action -eq 'ForceStopOriginal') {
        return [pscustomobject]@{ Allowed = $false; CleanupOnly = $true; Reason = 'OriginalPackageProtected' }
    }
    if ($NowTimestamp -ge $DeadlineTimestamp -and $Action -ne 'ForceStopSynthetic') {
        return [pscustomobject]@{ Allowed = $false; CleanupOnly = $true; Reason = 'DeadlineExpired' }
    }
    return [pscustomobject]@{ Allowed = $true; CleanupOnly = ($Action -eq 'ForceStopSynthetic'); Reason = 'Authorized' }
}

function Select-AndroidSyntheticLogLine {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)][string]$Line,
        [Parameter(Mandatory)][string[]]$KnownProcessIds
    )

    if ($Line -notmatch '^\s*\d\d-\d\d\s+\d\d:\d\d:\d\d\.\d+\s+(?<pid>\d+)\s+\d+\s+[VDIWEF]\s+') {
        return $null
    }
    if ($Matches.pid -notin $KnownProcessIds) { return $null }

    $safe = $Line -replace '(?i)[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}', '[REDACTED_EMAIL]'
    $safe = $safe -replace '(?i)(idToken|accessToken|refreshToken|cookie|password|authorization|cardNumber|payment)[=: ]+[^\s,;]+', '$1=[REDACTED]'
    $safe = $safe -replace '(?<!\d)\+?\d[\d ()-]{7,}\d(?!\d)', '[REDACTED_NUMBER]'
    return $safe
}

Export-ModuleMember -Function New-AndroidSyntheticDeadline, Get-AndroidSyntheticActionDecision, Select-AndroidSyntheticLogLine