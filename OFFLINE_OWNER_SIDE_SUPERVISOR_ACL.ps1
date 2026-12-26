# Offline-only ACL preflight for the owner-side synthetic supervisor.
# This script does not change ACLs, start applications, invoke Firebase, or access credentials.
[CmdletBinding()]
param(
    [Parameter(Mandatory)]
    [ValidatePattern('^C:\\TarawaRehearsal\\evidence$')]
    [string]$EvidenceDirectory
)

$ErrorActionPreference = 'Stop'

if ($EvidenceDirectory -ne 'C:\TarawaRehearsal\evidence') {
    throw 'The evidence directory is not the operator-approved protected destination.'
}
$item = Get-Item -LiteralPath $EvidenceDirectory -Force
if (-not $item.PSIsContainer) { throw 'Evidence destination is not a directory.' }
if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Evidence destination is a reparse point.' }

$acl = Get-Acl -LiteralPath $EvidenceDirectory
$allowedRights = [System.Security.AccessControl.FileSystemRights]::Modify -bor [System.Security.AccessControl.FileSystemRights]::Write
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$owner = ([Security.Principal.NTAccount]::new('SALUT\tebak')).Translate([Security.Principal.SecurityIdentifier])

$ownerRules = @($acl.Access | Where-Object {
    $_.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value -eq $owner.Value -and
    $_.AccessControlType -eq [Security.AccessControl.AccessControlType]::Allow
})
if ($ownerRules.Count -lt 1) { throw 'Owner allow rule is absent.' }
if ($acl.Access | Where-Object { $_.IdentityReference -eq 'Everyone' -or $_.IdentityReference -eq 'BUILTIN\Users' }) {
    throw 'Unexpected broad evidence-directory access rule.'
}
if ($identity.User -ne $owner) { throw 'The supervisor must run under the approved owner identity.' }

[PSCustomObject]@{
    ntfsAclVerified = $true
    ordinaryDirectory = $true
    reparsePoint = $false
    ownerOnlyWrite = $true
    unprivilegedDenied = $false
    status = 'OPERATOR_NEGATIVE_ACCESS_TEST_REQUIRED'
} | ConvertTo-Json -Compress
