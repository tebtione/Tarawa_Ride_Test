import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import test from 'node:test';

const pwsh = 'C:\\Program Files\\PowerShell\\7\\pwsh.exe';
const supported = process.platform === 'win32' && existsSync(pwsh);

function runTransport(mode, failLookup = false) {
  const command = String.raw`
$ErrorActionPreference = 'Stop'
$source = Get-Content -Raw -LiteralPath '.\MANUAL_TRREHEARSAL_PIPE_CHECK.ps1'
$account = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$jsIdentity = $account.ToLowerInvariant().Replace('\', '\\')
$source = $source.Replace("'SALUT\tebak'", "'$account'").Replace("'SALUT\TRRehearsal'", "'$account'")
$source = $source.Replace("'C:\Users\TRRehearsal'", "'$env:USERPROFILE'")
$source = $source.Replace("'C:\TarawaRehearsal\work'", "'$((Get-Location).Path)'")
$source = $source.Replace("'C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test'", "'$((Get-Location).Path)'")
$source = $source.Replace('salut\\trrehearsal', $jsIdentity)
$source = $source.Replace("'salut\trrehearsal'", "'$($account.ToLowerInvariant())'")
$source = $source.Replace("const { GoogleAuth } = require('google-auth-library');", "class GoogleAuth { async getClient() { return { request: async o => { if (!o.url.includes('tarawa-ride-rehearsal-auth@tarawa-ride-web-test.iam.gserviceaccount.com') || o.data.lifetime !== '300s') throw Error('bad request'); return {data: {accessToken: 'synthetic-only-test', expireTime: new Date(Date.now() + 300000).toISOString()}}; } }; } }")
$source = $source.Replace("const { initializeApp, deleteApp } = require('firebase-admin/app');", "const initializeApp = o => { if (o.projectId !== 'tarawa-ride-web-test') throw Error('bad project'); return o; }; const deleteApp = async () => {};")
$source = $source.Replace("const { getAuth } = require('firebase-admin/auth');", "const getAuth = app => ({ listUsers: async n => { if (n !== 1 || (await app.credential.getAccessToken()).access_token !== 'synthetic-only-test') throw Error('bad lookup'); ${failLookup ? "throw Error('synthetic failure');" : ''} } });")
$mode = '${mode}'
$prefix = if ($mode -eq 'Synthetic') { 'tarawa-synthetic-' } else { 'tarawa-firebase-' }
$name = $prefix + [guid]::NewGuid().ToString('N')
$job = Start-Job -ScriptBlock { param($text, $pipeName, $testMode) & ([scriptblock]::Create($text)) -Role Sender -Mode $testMode -PipeName $pipeName } -ArgumentList $source, $name, $mode
try {
    $ready = $false
    for ($i = 0; $i -lt 600; $i++) {
        $messages = @(Receive-Job -Job $job)
        if ($messages | Where-Object { $_ -like "$mode pipe ready:*" }) { $ready = $true; break }
        if ($job.State -ne 'Running') { throw 'Sender exited before opening the pipe.' }
        Start-Sleep -Milliseconds 100
    }
    if (-not $ready) { throw 'Sender did not open the pipe.' }
    & ([scriptblock]::Create($source)) -Role Receiver -Mode $mode -PipeName $name
    if (-not (Wait-Job -Job $job -Timeout 20)) { throw 'Sender timed out.' }
    Receive-Job -Job $job -ErrorAction Stop
    if ($job.State -ne 'Completed') { throw 'Sender failed.' }
} finally {
    if ($job.State -eq 'Running') { Stop-Job -Job $job }
    Remove-Job -Job $job -Force
}`;
  try {
    return execFileSync(pwsh, [
      '-NoProfile', '-NonInteractive', '-EncodedCommand',
      Buffer.from(command, 'utf16le').toString('base64'),
    ], { encoding: 'utf8', timeout: 180_000, stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (error) {
    const failure = new Error('Transport harness failed');
    failure.stdout = error.stdout;
    throw failure;
  }
}

test('synthetic pipe delivers to the same-identity Node verifier', { skip: !supported }, () => {
  const output = runTransport('Synthetic');
  assert.match(output, /PASS: Synthetic restricted Node verification/);
  assert.match(output, /PASS: Synthetic owner-to-restricted verification/);
});

test('live flow remains fail-closed before transport', { skip: !supported }, () => {
  const name = 'tarawa-firebase-' + '0123456789abcdef0123456789abcdef';
  assert.throws(() => execFileSync(pwsh, [
    '-NoProfile', '-NonInteractive', '-File', '.\\MANUAL_TRREHEARSAL_PIPE_CHECK.ps1',
    '-Role', 'Sender', '-Mode', 'Live', '-PipeName', name,
  ], { encoding: 'utf8', timeout: 20_000 }), (error) => {
    assert.match(error.stderr, /Live Firebase execution is disabled/);
    assert.doesNotMatch(error.stdout || '', /pipe ready|PASS|synthetic-only-test/);
    return true;
  });
});

test('live lookup failure cannot start a mocked Firebase operation', { skip: !supported }, () => {
  assert.throws(() => execFileSync(pwsh, [
    '-NoProfile', '-NonInteractive', '-File', '.\\MANUAL_TRREHEARSAL_PIPE_CHECK.ps1',
    '-Role', 'Receiver', '-Mode', 'Live',
    '-PipeName', 'tarawa-firebase-0123456789abcdef0123456789abcdef',
  ], { encoding: 'utf8', timeout: 20_000 }), (error) => {
    assert.match(error.stderr, /Live Firebase execution is disabled/);
    assert.doesNotMatch(error.stdout || '', /lookup=|synthetic-only-test/);
    return true;
  });
});
