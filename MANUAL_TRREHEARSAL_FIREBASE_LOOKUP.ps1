# Synthetic-only gate. Run in the existing restricted PowerShell 7 session.
# This does not deliver a real credential or perform a Firebase lookup.
$ErrorActionPreference = 'Stop'
$pwsh = 'C:\Program Files\PowerShell\7\pwsh.exe'

if ($PSVersionTable.PSVersion.Major -ne 7 -or
    -not (Get-Command Start-Process).Parameters.ContainsKey('Environment')) {
    throw 'PowerShell 7.4 or newer is required.'
}
if ([Security.Principal.WindowsIdentity]::GetCurrent().Name -ine 'SALUT\TRRehearsal' -or
    $env:USERPROFILE -ine 'C:\Users\TRRehearsal') {
    throw 'Run this gate in the verified SALUT\TRRehearsal session.'
}

$child = @'
if ($PSVersionTable.PSVersion.Major -ne 7 -or
    [Security.Principal.WindowsIdentity]::GetCurrent().Name -ine 'SALUT\TRRehearsal' -or
    $env:USERPROFILE -ine 'C:\Users\TRRehearsal') { exit 1 }
if ($env:TR_REHEARSAL_SYNTHETIC -cne 'synthetic-delivery-check') { exit 2 }
if ($env:GOOGLE_APPLICATION_CREDENTIALS -or $env:REHEARSAL_FIREBASE_ACCESS_TOKEN) { exit 3 }
exit 0
'@
$encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($child))
$process = Start-Process -FilePath $pwsh -ArgumentList @(
    '-NoProfile', '-NonInteractive', '-EncodedCommand', $encoded
) -Environment @{
    TR_REHEARSAL_SYNTHETIC = 'synthetic-delivery-check'
    GOOGLE_APPLICATION_CREDENTIALS = $null
    REHEARSAL_FIREBASE_ACCESS_TOKEN = $null
} -Wait -PassThru -NoNewWindow

if ($process.ExitCode -ne 0) {
    throw "Restricted synthetic child check failed with exit code $($process.ExitCode)."
}
Write-Output 'Restricted synthetic child check passed; real credential delivery remains blocked.'
