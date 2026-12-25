import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const scriptUrl = new URL('../WINDOWS_RESTRICTED_REHEARSAL_SYNTHETIC.ps1', import.meta.url);
const observerUrl = new URL('../WINDOWS_RESTRICTED_PROCESS_OBSERVER.ps1', import.meta.url);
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
