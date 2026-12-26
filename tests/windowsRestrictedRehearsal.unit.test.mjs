import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const scriptUrl = new URL('../WINDOWS_RESTRICTED_REHEARSAL_SYNTHETIC.ps1', import.meta.url);
const observerUrl = new URL('../WINDOWS_RESTRICTED_PROCESS_OBSERVER.ps1', import.meta.url);
const pipeLauncherUrl = new URL('../MANUAL_TRREHEARSAL_PIPE_CHECK.ps1', import.meta.url);
const ownerSupervisorUrl = new URL('../OWNER_SIDE_SUPERVISOR.ps1', import.meta.url);
const processObserverUrl = new URL('../WINDOWS_RESTRICTED_PROCESS_OBSERVER.ps1', import.meta.url);
const inputParserUrl = new URL('../PARSE_OWNER_SUPERVISOR_INPUT.ps1', import.meta.url);
const pwsh = 'C:\\Program Files\\PowerShell\\7\\pwsh.exe';
const windows = process.platform === 'win32' && existsSync(pwsh);
const ownerContext = windows &&
  execFileSync('whoami.exe', [], { encoding: 'utf8' }).trim().toLowerCase() === 'salut\\tebak';
const runId = '01234567-89ab-4cde-8f01-23456789abcd';

function dotNetUtc(date) {
  return date.toISOString().replace('Z', '0000+00:00');
}

async function observe(processId, notBefore = dotNetUtc(new Date(Date.now() - 60_000))) {
  const expectedHash = createHash('sha256').update(await readFile(scriptUrl)).digest('hex').toUpperCase();
  return spawnSync(pwsh, [
    '-NoProfile', '-NonInteractive', '-File', fileURLToPath(observerUrl),
    '-ProcessId', String(processId), '-RunId', runId, '-NotBeforeUtc', notBefore,
    '-ExpectedProbeSha256', expectedHash,
  ], { encoding: 'utf8', timeout: 20_000 });
}

test('supervisor uses separate LiteralPath checks and no duplicate binding AST', { skip: !windows }, () => {
  const command = `
    $ErrorActionPreference = 'Stop'
    $claim = 'C:\\TarawaRehearsal\\supervisor-evidence\\synthetic.claim'
    $pending = 'C:\\TarawaRehearsal\\supervisor-evidence\\synthetic.pending'
    $committed = 'C:\\TarawaRehearsal\\supervisor-evidence\\synthetic.committed'
    if (Test-Path -LiteralPath $claim -PathType Any) { exit 1 }
    if (Test-Path -LiteralPath $pending -PathType Any) { exit 1 }
    if (Test-Path -LiteralPath $committed -PathType Any) { exit 1 }
    $source = Get-Content -Raw -LiteralPath '.\\OWNER_SIDE_SUPERVISOR.ps1'
    if ($source -match 'Test-Path -LiteralPath $claimPath -or') { exit 1 }
  `;
  const result = spawnSync(pwsh, ['-NoProfile', '-NonInteractive', '-Command', command],
    { encoding: 'utf8', timeout: 20_000 });
  assert.equal(result.status, 0, result.stderr);
});

test('PowerShell resolves full FileSystemRights type and rejects invalid IO alias', { skip: !windows }, () => {
  const command = `
    $ErrorActionPreference = 'Stop'
    [void][System.Security.AccessControl.FileSystemRights]::ReadAndExecute
    [void][System.Security.AccessControl.FileSystemRights]::Synchronize
    [void][System.Security.AccessControl.FileSystemRights]::WriteData
    $source = Get-Content -Raw -LiteralPath '.\\OFFLINE_OWNER_SIDE_SUPERVISOR_ACL.ps1'
    $source += Get-Content -Raw -LiteralPath '.\\OWNER_SIDE_SUPERVISOR.ps1'
    if ($source -match '\\[IO\\.FileSystemRights\\]') { exit 1 }
  `;
  const result = spawnSync(pwsh, ['-NoProfile', '-NonInteractive', '-Command', command],
    { encoding: 'utf8', timeout: 20_000 });
  assert.equal(result.status, 0, result.stderr);
});

test('owner supervisor validates individual prohibited staging rights', async () => {
  const supervisor = await readFile(ownerSupervisorUrl, 'utf8');
  for (const right of [
    'WriteData', 'AppendData', 'CreateFiles', 'CreateDirectories', 'WriteAttributes',
    'WriteExtendedAttributes', 'Delete', 'DeleteSubdirectoriesAndFiles',
    'ChangePermissions', 'TakeOwnership',
  ]) {
    assert.ok(supervisor.includes(right), `missing explicit prohibited-right check: ${right}`);
  }
  assert.ok(supervisor.includes('ReadAndExecute'));
  assert.ok(supervisor.includes('Synchronize'));
});

test('strict owner input parser rejects malformed restricted handoffs', { skip: !ownerContext }, async () => {
  const hash = 'C76B6F99B6BEBAB23EAD6894C4F2023FFCC64A42495176968C49D87E61D61306';
  const runId = 'dc5c698d-1ae3-4348-96cb-3a7a81fc0ee5';
  const valid = JSON.stringify({ Status: 'RESTRICTED_PROBE_STARTED', Identity: 'SALUT\\TRRehearsal',
    ProcessId: 4060, RunId: runId, StagedHash: hash, liveFirebaseAuthorization: false });
  const mutations = [
    '{bad json',
    JSON.stringify({ ...JSON.parse(valid), Status: 'FAILED' }),
    JSON.stringify({ ...JSON.parse(valid), Identity: 'SALUT\\Other' }),
    JSON.stringify({ ...JSON.parse(valid), ProcessId: -4060 }),
    JSON.stringify({ ...JSON.parse(valid), RunId: 'old-run-id' }),
    JSON.stringify({ ...JSON.parse(valid), StagedHash: '0'.repeat(64) }),
    JSON.stringify({ ...JSON.parse(valid), liveFirebaseAuthorization: true }),
  ];
  for (const input of mutations) {
    const result = spawnSync(pwsh, ['-NoProfile', '-NonInteractive', '-File', fileURLToPath(inputParserUrl),
      '-JsonInput', input], { encoding: 'utf8', timeout: 20_000 });
    assert.notEqual(result.status, 0);
  }
});

test('strict owner input parser source rejects extra fields and stale timestamps', async () => {
  const source = await readFile(inputParserUrl, 'utf8');
  assert.match(source, /expectedFields/);
  assert.match(source, /Missing JSON handoff field/);
  assert.match(source, /liveFirebaseAuthorization/);
  assert.doesNotMatch(source, /NotBeforeUtc/);
});

test('owner supervisor and observer allow only approved probe paths', async () => {
  const supervisor = await readFile(ownerSupervisorUrl, 'utf8');
  const observer = await readFile(processObserverUrl, 'utf8');
  assert.ok(supervisor.includes('synthetic-probe'));
  assert.ok(observer.includes('synthetic-probe'));
  assert.ok(supervisor.includes('WINDOWS_RESTRICTED_REHEARSAL_SYNTHETIC.ps1'));
  assert.ok(observer.includes('WINDOWS_RESTRICTED_REHEARSAL_SYNTHETIC.ps1'));
  assert.ok(supervisor.includes('[string]$ProbePath'));
  assert.ok(observer.includes('[string]$ProbePath'));
});

test('owner-side supervisor source is synthetic-only and owner-bound', async () => {
  const source = await readFile(ownerSupervisorUrl, 'utf8');
  assert.match(source, /OFFLINE_SYNTHETIC_SUPERVISOR/);
  assert.match(source, /liveFirebaseAuthorization = \$false/);
  assert.match(source, /WAIT|WaitForExit|TimeoutSeconds/i);
  assert.match(source, /Duplicate or stale run ID/);
  assert.match(source, /restricted-SID write or administrative access/);
  assert.doesNotMatch(source, /tarawa-ride-web-test.*listUsers|InitializeApp|Get-ImpersonatedPayload|generateAccessToken/i);
});

test('owner-side supervisor runtime rejects an incorrect owner or process', { skip: !windows }, async () => {
  const { mkdtemp, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const directory = await mkdtemp(join(tmpdir(), 'tarawa-owner-supervisor-'));
  try {
    const notBefore = new Date().toISOString().replace('Z', '0000+00:00');
    const result = spawnSync(pwsh, [
      '-NoProfile', '-NonInteractive', '-File', fileURLToPath(ownerSupervisorUrl),
      '-ProcessId', String(process.pid), '-RunId', runId,
      '-NotBeforeUtc', notBefore,
      '-ExpectedProbeSha256', '0'.repeat(64),
      '-EvidenceDirectory', directory,
    ], { encoding: 'utf8', timeout: 20_000 });
    assert.notEqual(result.status, 0);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('pipe launcher source fails closed for Live mode', async () => {
  const source = await readFile(pipeLauncherUrl, 'utf8');
  assert.match(source, /Live Firebase execution is disabled/);
  assert.match(source, /Use Synthetic mode only/);
});

test('pipe launcher runtime rejects Live mode before transport', { skip: !windows }, () => {
  const result = spawnSync(pwsh, [
    '-NoProfile', '-NonInteractive', '-File', fileURLToPath(pipeLauncherUrl),
    '-Role', 'Sender', '-Mode', 'Live', '-PipeName', 'tarawa-firebase-0123456789abcdef0123456789abcdef',
  ], { encoding: 'utf8', timeout: 20_000 });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Live Firebase execution is disabled/);
});

test('restricted rehearsal probe is credential-free and synthetic-only', async () => {
  const source = await readFile(scriptUrl, 'utf8');
  assert.match(source, /OFFLINE_SYNTHETIC_ONLY/);
  assert.match(source, /firebaseRequested = \$false/);
  assert.match(source, /databaseRequested = \$false/);
  assert.match(source, /Wrong Windows identity/);
  assert.match(source, /ObservationSeconds/);
  assert.match(source, /SYNTHETIC_CHILD_PRECHECK=/);
  assert.match(source, /SYNTHETIC_CHILD_COMPLETED=/);
  assert.match(source, /OwnerMarkerPath/);
  assert.match(source, /ownerMarkerStatus/);
  assert.doesNotMatch(source, /Get-Content.*rehearsal_operator\.pw/i);
  assert.doesNotMatch(source, /InitializeApp|listUsers|CREATE DATABASE|Invoke-WebRequest/i);
});

test('probe never assigns the read-only PowerShell PID variable', { skip: !windows }, () => {
  const path = fileURLToPath(scriptUrl).replaceAll("'", "''");
  const command = `
    $tokens=$null; $errors=$null
    $ast=[System.Management.Automation.Language.Parser]::ParseFile('${path}',[ref]$tokens,[ref]$errors)
    if ($errors.Count) { exit 2 }
    $bad=$ast.FindAll({param($n)
      $n -is [System.Management.Automation.Language.AssignmentStatementAst] -and
      $n.Left -is [System.Management.Automation.Language.VariableExpressionAst] -and
      $n.Left.VariablePath.UserPath -ieq 'PID'
    },$true)
    if ($bad.Count) { exit 1 }
  `;
  const result = spawnSync(pwsh, ['-NoProfile', '-NonInteractive', '-Command', command],
    { encoding: 'utf8', timeout: 20_000 });
  assert.equal(result.status, 0, result.stderr);
});

test('probe refuses execution in the owner account', { skip: !ownerContext }, () => {
  const result = spawnSync(pwsh, ['-NoProfile', '-NonInteractive', '-File', fileURLToPath(scriptUrl),
    '-RunId', runId], { encoding: 'utf8', timeout: 20_000 });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Wrong Windows identity/);
  assert.doesNotMatch(result.stdout, /SYNTHETIC_CHILD_COMPLETED/);
});

test('observer independently rejects a process owned by the wrong account', { skip: !ownerContext }, async () => {
  const result = await observe(process.pid);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /owner did not match the restricted SID/);
  assert.doesNotMatch(result.stdout, /OFFLINE_SYNTHETIC_PROCESS_OBSERVATION_ONLY/);
});

test('observer rejects an old start boundary, a stale PID and a missing process', { skip: !ownerContext }, async () => {
  const stale = await observe(process.pid, dotNetUtc(new Date(Date.now() - 6 * 60_000)));
  assert.notEqual(stale.status, 0);
  assert.match(stale.stderr, /outside the observation window/);
  const oldProcess = await observe(process.pid, dotNetUtc(new Date(Date.now() - 100)));
  assert.notEqual(oldProcess.status, 0);
  assert.match(oldProcess.stderr, /creation time does not match this run/);
  const missing = await observe(2147483647);
  assert.notEqual(missing.status, 0);
  assert.doesNotMatch(missing.stdout, /OFFLINE_SYNTHETIC_PROCESS_OBSERVATION_ONLY/);
});

test('observer rejects a process that exited before inspection', { skip: !ownerContext }, async () => {
  const child = spawnSync(process.execPath, ['-e', 'process.exit(17)'], { encoding: 'utf8', timeout: 20_000 });
  assert.equal(child.status, 17);
  const result = await observe(child.pid);
  assert.notEqual(result.status, 0);
  assert.doesNotMatch(result.stdout, /OFFLINE_SYNTHETIC_PROCESS_OBSERVATION_ONLY/);
});
