# Credential-free synthetic restricted-process probe.
# This script only reports Windows process metadata. It does not create evidence,
# contact Firebase, access credentials, start the application, or modify PostgreSQL.
[CmdletBinding()]
param(
    [Parameter(Mandatory)]
    [ValidatePattern('^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$')]
    [string]$RunId,

    [ValidateRange(0,60)]
    [int]$ObservationSeconds = 0,

    [ValidatePattern('^C:\\TarawaRehearsal\\synthetic-owner-marker-[0-9a-f]{32}\.txt$')]
    [string]$OwnerMarkerPath = ''
)

$ErrorActionPreference = 'Stop'

if ([Security.Principal.WindowsIdentity]::GetCurrent().Name -ine 'SALUT\TRRehearsal') {
    throw 'Wrong Windows identity.'
}
if ($env:USERPROFILE -ine 'C:\Users\TRRehearsal') {
    throw 'Wrong restricted profile.'
}

foreach ($name in @(
    'GOOGLE_APPLICATION_CREDENTIALS',
    'GOOGLE_OAUTH_ACCESS_TOKEN',
    'REHEARSAL_FIREBASE_ACCESS_TOKEN',
    'FIREBASE_CONFIG',
    'NODE_OPTIONS',
    'NODE_DEBUG',
    'NODE_EXTRA_CA_CERTS'
)) {
    if (-not [string]::IsNullOrWhiteSpace([Environment]::GetEnvironmentVariable($name, 'Process'))) {
        throw "Unexpected credential or runtime override: $name"
    }

}

$ownerMarkerStatus = 'NOT_REQUESTED'
if ($OwnerMarkerPath) {
    $marker = $null
    try {
        $marker = [IO.File]::Open(
            $OwnerMarkerPath,
            [IO.FileMode]::Open,
            [IO.FileAccess]::Read,
            [IO.FileShare]::ReadWrite
        )
        throw 'Synthetic owner marker was accessible to the restricted process.'
    } catch [UnauthorizedAccessException] {
        $ownerMarkerStatus = 'DENIED'
    } catch [IO.FileNotFoundException] {
        $ownerMarkerStatus = 'NOT_FOUND'
    } catch [IO.DirectoryNotFoundException] {
        $ownerMarkerStatus = 'NOT_FOUND'
    } finally {
        if ($marker) { $marker.Dispose() }
    }
    if ($ownerMarkerStatus -ne 'DENIED') {
        throw "Synthetic owner marker isolation check failed: $ownerMarkerStatus"
    }
}

$startedUtc = [DateTime]::UtcNow.ToString('o')
$process = [Diagnostics.Process]::GetCurrentProcess()
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$processId = $process.Id

$startRecord = [pscustomobject]@{
    mode = 'OFFLINE_SYNTHETIC_ONLY'
    runId = $RunId
    identity = $identity.Name
    sid = $identity.User.Value
    processId = $processId
    startedUtc = $startedUtc
    status = 'STARTED'
    credentialMarkers = 'CLEAR'
    firebaseRequested = $false
    databaseRequested = $false
    ownerMarkerStatus = $ownerMarkerStatus
}
'SYNTHETIC_CHILD_PRECHECK=' + ($startRecord | ConvertTo-Json -Compress)

if ($ObservationSeconds -gt 0) {
    Start-Sleep -Seconds $ObservationSeconds
}

$completedRecord = [pscustomobject]@{
    mode = 'OFFLINE_SYNTHETIC_ONLY'
    runId = $RunId
    identity = $identity.Name
    sid = $identity.User.Value
    processId = $processId
    startedUtc = $startedUtc
    completedUtc = [DateTime]::UtcNow.ToString('o')
    exitStatus = 'SUCCEEDED'
    credentialMarkers = 'CLEAR'
    firebaseRequested = $false
    databaseRequested = $false
    ownerMarkerStatus = $ownerMarkerStatus
}
'SYNTHETIC_CHILD_COMPLETED=' + ($completedRecord | ConvertTo-Json -Compress)
