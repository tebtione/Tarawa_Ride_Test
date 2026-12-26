# Strict parser for one restricted synthetic supervisor handoff line.
[CmdletBinding()]
param(
    [Parameter(Mandatory)]
    [string]$JsonInput
)

$ErrorActionPreference = 'Stop'

if ([string]::IsNullOrWhiteSpace($JsonInput)) {
    throw 'JSON input is empty.'
}
if ([Security.Principal.WindowsIdentity]::GetCurrent().Name -ine 'SALUT\tebak') {
    throw 'JSON input must be parsed in the owner terminal.'
}

try {
    $input = $JsonInput | ConvertFrom-Json -AsHashtable -ErrorAction Stop
}
catch {
    throw 'Invalid JSON handoff.'
}

$approvedHash = 'C76B6F99B6BEBAB23EAD6894C4F2023FFCC64A42495176968C49D87E61D61306'
$expectedFields = @('Status', 'Identity', 'ProcessId', 'RunId', 'StagedHash', 'liveFirebaseAuthorization')
if (@($input.Keys).Count -ne $expectedFields.Count) {
    throw 'JSON handoff has missing or unexpected fields.'
}
foreach ($field in $expectedFields) {
    if (-not $input.ContainsKey($field)) {
        throw "Missing JSON handoff field: $field"
    }
}

if ($input.Status -cne 'RESTRICTED_PROBE_STARTED') { throw 'Unexpected restricted handoff status.' }
if ($input.Identity -ine 'SALUT\TRRehearsal') { throw 'Unexpected restricted identity.' }
if ($input.ProcessId -isnot [long] -and $input.ProcessId -isnot [int]) { throw 'Invalid process ID type.' }
if ([long]$input.ProcessId -le 0 -or [long]$input.ProcessId -gt 2147483647) { throw 'Invalid process ID.' }
if ($input.RunId -isnot [string] -or $input.RunId -notmatch '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$') {
    throw 'Invalid run ID.'
}
if ($input.StagedHash -isnot [string] -or $input.StagedHash -cne $approvedHash) {
    throw 'Invalid staged probe hash.'
}
if ($input.liveFirebaseAuthorization -isnot [bool] -or $input.liveFirebaseAuthorization) {
    throw 'Live Firebase authorization must be false.'
}

$stagedProbe = 'C:\TarawaRehearsal\synthetic-probe\WINDOWS_RESTRICTED_REHEARSAL_SYNTHETIC.ps1'
if (-not (Test-Path -LiteralPath $stagedProbe -PathType Leaf)) {
    throw 'Staged probe is missing.'
}
$actualHash = (Get-FileHash -LiteralPath $stagedProbe -Algorithm SHA256 -ErrorAction Stop).Hash
if ($actualHash -cne $approvedHash) {
    throw 'Staged probe hash mismatch.'
}

[pscustomobject]@{
    Status = $input.Status
    Identity = $input.Identity
    ProcessId = [int]$input.ProcessId
    RunId = $input.RunId
    StagedHash = $actualHash
    liveFirebaseAuthorization = $false
} | ConvertTo-Json -Compress
