param(
    [Parameter(Mandatory)]
    [ValidateSet('Sender', 'Receiver')]
    [string]$Role,
    [Parameter(Mandatory)]
    [ValidateSet('Synthetic', 'Live')]
    [string]$Mode,
    [Parameter(Mandatory)]
    [ValidatePattern('^tarawa-(synthetic|firebase)-[0-9a-f]{32}$')]
    [string]$PipeName
)

$ErrorActionPreference = 'Stop'
if ($PSVersionTable.PSVersion.Major -ne 7 -or $PSVersionTable.PSVersion -lt [version]'7.5') { throw 'PowerShell 7.5 or newer is required.' }
if ($Mode -eq 'Live') { throw 'Live Firebase execution is disabled. Use Synthetic mode only until a separately approved owner-side supervisor is integrated.' }
$prefix = if ($Mode -eq 'Synthetic') { 'tarawa-synthetic-' } else { 'tarawa-firebase-' }
if (-not $PipeName.StartsWith($prefix, [StringComparison]::Ordinal)) { throw 'Pipe name does not match the selected mode.' }

function Clear-ChildEnvironment([Diagnostics.ProcessStartInfo]$StartInfo) {
    foreach ($name in @(
        'GOOGLE_APPLICATION_CREDENTIALS', 'GOOGLE_OAUTH_ACCESS_TOKEN', 'REHEARSAL_FIREBASE_ACCESS_TOKEN',
        'FIREBASE_CONFIG', 'NODE_OPTIONS', 'NODE_DEBUG', 'DEBUG', 'NODE_EXTRA_CA_CERTS', 'NODE_TLS_REJECT_UNAUTHORIZED',
        'HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY'
    )) { [void]$StartInfo.Environment.Remove($name) }
}

function Get-ImpersonatedPayload {
    $providerSource = @'
const { GoogleAuth } = require('google-auth-library');
(async () => {
  const auth = new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/cloud-platform'] });
  const client = await auth.getClient();
  const result = await client.request({
    url: 'https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/tarawa-ride-rehearsal-auth@tarawa-ride-web-test.iam.gserviceaccount.com:generateAccessToken',
    method: 'POST',
    data: { scope: ['https://www.googleapis.com/auth/cloud-platform'], lifetime: '300s' },
    timeout: 30000,
    retry: false,
  });
  const token = result.data.accessToken;
  const expiry = Date.parse(result.data.expireTime);
  const remaining = expiry - Date.now();
  if (typeof token !== 'string' || !token || !Number.isFinite(expiry) || remaining < 60000 || remaining > 360000) throw new Error('Invalid credential response');
  process.stdout.write(JSON.stringify({ token, expiry }));
})().catch(() => { process.exitCode = 1; });
'@
    $start = [Diagnostics.ProcessStartInfo]::new('C:\Program Files\nodejs\node.exe')
    $start.WorkingDirectory = 'C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test'
    $start.UseShellExecute = $false
    $start.CreateNoWindow = $true
    $start.RedirectStandardOutput = $true
    $start.RedirectStandardError = $true
    $start.ArgumentList.Add('-e')
    $start.ArgumentList.Add($providerSource)
    Clear-ChildEnvironment $start
    $provider = [Diagnostics.Process]::new()
    $provider.StartInfo = $start
    $buffer = [IO.MemoryStream]::new()
    $started = $false
    try {
        if (-not $provider.Start()) { throw 'Credential provider could not start.' }
        $started = $true
        $copy = $provider.StandardOutput.BaseStream.CopyToAsync($buffer)
        $stderr = $provider.StandardError.ReadToEndAsync()
        if (-not $provider.WaitForExit(45000)) { throw 'Credential provider timed out.' }
        [void]$copy.GetAwaiter().GetResult()
        [void]$stderr.GetAwaiter().GetResult()
        if ($provider.ExitCode -ne 0 -or $buffer.Length -eq 0 -or $buffer.Length -gt 8192) { throw 'Credential provider failed.' }
        return ,$buffer.ToArray()
    } finally {
        if ($started -and -not $provider.HasExited) { $provider.Kill(); $provider.WaitForExit() }
        if ($buffer.Capacity -gt 0) { [Array]::Clear($buffer.GetBuffer(), 0, $buffer.Capacity) }
        $buffer.Dispose()
        $provider.Dispose()
    }
}

function Read-PipeBytes([IO.Pipes.PipeStream]$Pipe, [int]$Length, [Threading.CancellationToken]$Token) {
    $bytes = [byte[]]::new($Length)
    $offset = 0
    try {
        while ($offset -lt $Length) {
            $count = $Pipe.ReadAsync($bytes, $offset, $Length - $offset, $Token).GetAwaiter().GetResult()
            if ($count -eq 0) { throw 'Pipe closed early.' }
            $offset += $count
        }
        return ,$bytes
    } catch {
        [Array]::Clear($bytes, 0, $bytes.Length)
        throw
    }
}

$owner = ([Security.Principal.NTAccount]::new('SALUT\tebak')).Translate([Security.Principal.SecurityIdentifier])
$restricted = ([Security.Principal.NTAccount]::new('SALUT\TRRehearsal')).Translate([Security.Principal.SecurityIdentifier])
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$rights = [IO.Pipes.PipeAccessRights]::ReadData -bor [IO.Pipes.PipeAccessRights]::WriteData -bor
    [IO.Pipes.PipeAccessRights]::ReadAttributes -bor [IO.Pipes.PipeAccessRights]::WriteAttributes -bor
    [IO.Pipes.PipeAccessRights]::Synchronize
$timeout = [Threading.CancellationTokenSource]::new([TimeSpan]::FromMinutes(3))
$pipe = $null
[byte[]]$payload = $null

try {
    if ($Role -eq 'Sender') {
        if ($identity.User -ne $owner) { throw 'Sender must run as the owner.' }
        $acl = [IO.Pipes.PipeSecurity]::new()
        $acl.SetAccessRuleProtection($true, $false)
        $acl.AddAccessRule([IO.Pipes.PipeAccessRule]::new($owner, [IO.Pipes.PipeAccessRights]::FullControl, [Security.AccessControl.AccessControlType]::Allow))
        $acl.AddAccessRule([IO.Pipes.PipeAccessRule]::new($restricted, $rights, [Security.AccessControl.AccessControlType]::Allow))
        $pipe = [IO.Pipes.NamedPipeServerStreamAcl]::Create(
            $PipeName, [IO.Pipes.PipeDirection]::InOut, 1, [IO.Pipes.PipeTransmissionMode]::Byte,
            [IO.Pipes.PipeOptions]::Asynchronous, 0, 0, $acl, [IO.HandleInheritability]::None, [IO.Pipes.PipeAccessRights]0
        )
        Write-Output "$Mode pipe ready: $PipeName"
        [void]$pipe.WaitForConnectionAsync($timeout.Token).GetAwaiter().GetResult()
        $handshake = Read-PipeBytes $pipe 1 $timeout.Token
        if ($handshake[0] -ne 1) { throw 'Invalid pipe handshake.' }
        $peer = ([Security.Principal.NTAccount]::new($pipe.GetImpersonationUserName())).Translate([Security.Principal.SecurityIdentifier])
        if ($peer -ne $restricted) { throw 'Unexpected pipe client identity.' }
        $payload = if ($Mode -eq 'Synthetic') { [Text.Encoding]::UTF8.GetBytes('synthetic-delivery-check') } else { Get-ImpersonatedPayload }
        if ($payload.Length -eq 0 -or $payload.Length -gt 8192) { throw 'Invalid payload size.' }
        $length = [BitConverter]::GetBytes([int]$payload.Length)
        [void]$pipe.WriteAsync($length, 0, $length.Length, $timeout.Token).GetAwaiter().GetResult()
        [void]$pipe.WriteAsync($payload, 0, $payload.Length, $timeout.Token).GetAwaiter().GetResult()
        [void]$pipe.FlushAsync($timeout.Token).GetAwaiter().GetResult()
        $ack = Read-PipeBytes $pipe 1 $timeout.Token
        if ($ack[0] -ne 2) { throw 'Restricted verifier did not acknowledge success.' }
        Write-Output "PASS: $Mode owner-to-restricted verification."
    } else {
        if ($identity.User -ne $restricted -or $env:USERPROFILE -ine 'C:\Users\TRRehearsal') { throw 'Receiver must run in the restricted profile.' }
        $pipe = [IO.Pipes.NamedPipeClientStream]::new(
            '.', $PipeName, $rights, [IO.Pipes.PipeOptions]::Asynchronous,
            [Security.Principal.TokenImpersonationLevel]::Impersonation, [IO.HandleInheritability]::None
        )
        $pipe.Connect(30000)
        if (-not ('TarawaSyntheticPipeNative' -as [type])) {
            Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;
public static class TarawaSyntheticPipeNative {
    [DllImport("kernel32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static extern bool GetNamedPipeServerProcessId(SafePipeHandle pipe, out uint processId);
}
'@
        }
        [uint32]$serverProcessId = 0
        if (-not [TarawaSyntheticPipeNative]::GetNamedPipeServerProcessId($pipe.SafePipeHandle, [ref]$serverProcessId)) { throw 'Pipe server identification failed.' }
        $server = Get-CimInstance Win32_Process -Filter "ProcessId=$serverProcessId"
        $serverOwner = Invoke-CimMethod -InputObject $server -MethodName GetOwnerSid
        if ($serverOwner.ReturnValue -ne 0 -or $serverOwner.Sid -ne $owner.Value) { throw 'Unexpected pipe server identity.' }
        $handshake = [byte[]]@(1)
        [void]$pipe.WriteAsync($handshake, 0, 1, $timeout.Token).GetAwaiter().GetResult()
        [void]$pipe.FlushAsync($timeout.Token).GetAwaiter().GetResult()
        $length = [BitConverter]::ToInt32((Read-PipeBytes $pipe 4 $timeout.Token), 0)
        if ($length -le 0 -or $length -gt 8192) { throw 'Invalid payload size.' }
        $payload = Read-PipeBytes $pipe $length $timeout.Token
        $nodeSource = @'
const { execFileSync } = require('node:child_process');
const mode = process.argv[1];
let identity = 'UNVERIFIED';
let lookup = 'NOT_ATTEMPTED';
let appCleanup = 'NOT_APPLICABLE';
(async () => {
  const actualIdentity = execFileSync('C:\\Windows\\System32\\whoami.exe', [], { encoding: 'utf8' }).trim().toLowerCase();
  if (actualIdentity !== 'salut\\trrehearsal') throw new Error('Unexpected identity');
  identity = actualIdentity;
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  const payload = Buffer.concat(chunks).toString('utf8');
  if (mode === 'Synthetic') {
    if (payload !== 'synthetic-delivery-check') throw new Error('Invalid synthetic payload');
  } else if (mode === 'Live') {
    const data = JSON.parse(payload);
    if (typeof data.token !== 'string' || !data.token || !Number.isFinite(data.expiry) || data.expiry - Date.now() < 30000 || data.expiry - Date.now() > 360000) throw new Error('Invalid credential');
    const { initializeApp, deleteApp } = require('firebase-admin/app');
    const { getAuth } = require('firebase-admin/auth');
    const credential = { getAccessToken: async () => {
      const expiresIn = Math.floor((data.expiry - Date.now()) / 1000);
      if (expiresIn <= 0) throw new Error('Credential expired');
      return { access_token: data.token, expires_in: expiresIn };
    } };
    const app = initializeApp({ projectId: 'tarawa-ride-web-test', credential });
    try {
      const auth = getAuth(app);
      lookup = 'FAILED';
      await auth.listUsers(1);
      lookup = 'SUCCEEDED';
    } finally {
      appCleanup = 'FAILED';
      await deleteApp(app);
      appCleanup = 'SUCCEEDED';
    }
  } else { throw new Error('Invalid mode'); }
})().catch(() => { process.exitCode = 1; }).finally(() => {
  if (mode === 'Live') {
    process.stdout.write(JSON.stringify({
      identity, project: 'tarawa-ride-web-test', serviceAccount: 'tarawa-ride-rehearsal-auth',
      lookup, appCleanup, completedUtc: new Date().toISOString(),
    }));
  } else if (!process.exitCode) {
    process.stdout.write('PASS');
  }
});
'@
        $start = [Diagnostics.ProcessStartInfo]::new('C:\Program Files\nodejs\node.exe')
        $start.WorkingDirectory = 'C:\TarawaRehearsal\work'
        $start.UseShellExecute = $false
        $start.CreateNoWindow = $true
        $start.RedirectStandardInput = $true
        $start.RedirectStandardOutput = $true
        $start.RedirectStandardError = $true
        $start.ArgumentList.Add('-e')
        $start.ArgumentList.Add($nodeSource)
        $start.ArgumentList.Add($Mode)
        Clear-ChildEnvironment $start
        $node = [Diagnostics.Process]::new()
        $node.StartInfo = $start
        $started = $false
        try {
            if (-not $node.Start()) { throw 'Restricted Node process could not start.' }
            $started = $true
            $stdout = $node.StandardOutput.ReadToEndAsync()
            $stderr = $node.StandardError.ReadToEndAsync()
            [void]$node.StandardInput.BaseStream.WriteAsync($payload, 0, $payload.Length, $timeout.Token).GetAwaiter().GetResult()
            $node.StandardInput.Close()
            if (-not $node.WaitForExit(60000)) { throw 'Restricted Node process timed out.' }
            $result = $stdout.GetAwaiter().GetResult()
            [void]$stderr.GetAwaiter().GetResult()
            if ($Mode -eq 'Live') {
                try { $evidence = $result | ConvertFrom-Json -DateKind String -ErrorAction Stop }
                catch { throw 'Restricted Node returned invalid sanitized evidence.' }
                if ($evidence.identity -cnotin @('salut\trrehearsal', 'UNVERIFIED') -or
                    $evidence.project -cne 'tarawa-ride-web-test' -or
                    $evidence.serviceAccount -cne 'tarawa-ride-rehearsal-auth' -or
                    $evidence.lookup -cnotin @('NOT_ATTEMPTED', 'FAILED', 'SUCCEEDED') -or
                    $evidence.appCleanup -cnotin @('NOT_APPLICABLE', 'FAILED', 'SUCCEEDED') -or
                    $evidence.completedUtc -cnotmatch '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$') {
                    throw 'Restricted Node returned invalid sanitized evidence.'
                }
                Write-Output ("EVIDENCE identity={0} project={1} service_account={2} lookup={3} exit_code={4} completed_utc={5} app_cleanup={6}" -f
                    $evidence.identity, $evidence.project, $evidence.serviceAccount, $evidence.lookup, $node.ExitCode, $evidence.completedUtc, $evidence.appCleanup)
                if ($node.ExitCode -ne 0 -or $evidence.identity -cne 'salut\trrehearsal' -or
                    $evidence.lookup -cne 'SUCCEEDED' -or $evidence.appCleanup -cne 'SUCCEEDED') {
                    throw 'Restricted Node verification failed; see sanitized evidence.'
                }
            } elseif ($node.ExitCode -ne 0 -or $result -cne 'PASS') {
                throw 'Restricted Node verification failed.'
            }
        } finally {
            if ($started -and -not $node.HasExited) { $node.Kill(); $node.WaitForExit() }
            $node.Dispose()
        }
        $ack = [byte[]]@(2)
        [void]$pipe.WriteAsync($ack, 0, 1, $timeout.Token).GetAwaiter().GetResult()
        [void]$pipe.FlushAsync($timeout.Token).GetAwaiter().GetResult()
        Write-Output "PASS: $Mode restricted Node verification."
    }
} finally {
    if ($payload) { [Array]::Clear($payload, 0, $payload.Length) }
    if ($pipe) { $pipe.Dispose() }
    $timeout.Dispose()
    $identity.Dispose()
}
