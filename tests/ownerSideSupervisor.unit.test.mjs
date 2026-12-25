import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  createRunId,
  interpretSupervisorRecord,
  recoverSupervisorRun,
  runOfflineSupervisor,
} from '../CANDIDATE_OWNER_SIDE_SUPERVISOR_OFFLINE.mjs';

const supervisorUrl = new URL('../CANDIDATE_OWNER_SIDE_SUPERVISOR_OFFLINE.mjs', import.meta.url);
const expectedHash = createHash('sha256').update(await readFile(supervisorUrl)).digest('hex').toUpperCase();

function request(directory, runId = createRunId()) {
  return {
    directory,
    runId,
    expectedHash,
    verifyEvidenceDirectory: async () => ({
      ntfsAclVerified: true,
      ordinaryDirectory: true,
      reparsePoint: false,
      ownerOnlyWrite: true,
      unprivilegedDenied: true,
    }),
    verifyParent: async () => ({
      identity: 'salut\\tebak',
      exitCode: 0,
      verification: 'INDEPENDENT_PASS',
    }),
    verifyChild: async () => ({
      identity: 'salut\\trrehearsal',
      project: 'tarawa-ride-web-test',
      operation: 'listUsers(1)',
      lookup: 'SUCCEEDED',
      exitCode: 0,
      verification: 'INDEPENDENT_PASS',
    }),
    verifyCredentialIsolation: async () => ({
      environment: 'CLEAR',
      ownerArtifacts: 'DENIED',
      inheritedHandles: 'NONE',
    }),
    verifyCleanup: async () => ({
      credentialArtifacts: 'CLEAR',
      verifierProcesses: 'CLEAR',
      namedPipes: 'CLEAR',
      runClaim: 'RETAINED_TOMBSTONE',
    }),
  };
}

async function inTemporaryDirectory(callback) {
  const directory = await mkdtemp(join(tmpdir(), 'tarawa-offline-supervisor-'));
  try { await callback(directory); } finally { await rm(directory, { recursive: true, force: true }); }
}

test('generates unique run IDs and UTC start/completion timestamps', async () => {
  await inTemporaryDirectory(async (directory) => {
    const input = request(directory);
    delete input.runId;
    const result = await runOfflineSupervisor(input);
    assert.equal(result.state, 'COMMITTED');
    assert.match(result.runId, /^[0-9a-f-]{36}$/);
    assert.notEqual(result.runId, await createRunId());
    assert.equal(new Date(result.startedUtc).toISOString(), result.startedUtc);
    assert.equal(new Date(result.completedUtc).toISOString(), result.completedUtc);
    assert.ok(result.completedUtc >= result.startedUtc);
  });
});

test('commits only independent owner and restricted process verification', async () => {
  await inTemporaryDirectory(async (directory) => {
    const input = request(directory);
    const result = await runOfflineSupervisor(input);
    assert.equal(result.state, 'COMMITTED');
    const content = await readFile(join(result.evidence, 'evidence.json'), 'utf8');
    assert.equal(interpretSupervisorRecord(content), 'COMMITTED');
    assert.deepEqual((await readdir(directory)).sort(), [
      `${input.runId}.claim`,
      `${input.runId}.committed`,
    ]);
  });
});

for (const [name, mutate] of [
  ['incorrect parent identity', (input) => { input.verifyParent = async () => ({ identity: 'salut\\other', exitCode: 0, verification: 'INDEPENDENT_PASS' }); }],
  ['incorrect child identity', (input) => { input.verifyChild = async () => ({ identity: 'salut\\other', project: 'tarawa-ride-web-test', operation: 'listUsers(1)', lookup: 'SUCCEEDED', exitCode: 0, verification: 'INDEPENDENT_PASS' }); }],
  ['parent nonzero exit', (input) => { input.verifyParent = async () => ({ identity: 'salut\\tebak', exitCode: 1, verification: 'INDEPENDENT_PASS' }); }],
  ['child nonzero exit', (input) => { input.verifyChild = async () => ({ identity: 'salut\\trrehearsal', project: 'tarawa-ride-web-test', operation: 'listUsers(1)', lookup: 'SUCCEEDED', exitCode: 1, verification: 'INDEPENDENT_PASS' }); }],
  ['credential isolation failure', (input) => { input.verifyCredentialIsolation = async () => ({ environment: 'PRESENT', ownerArtifacts: 'ALLOWED', inheritedHandles: 'PRESENT' }); }],
  ['sensitive field', (input) => { input.verifyChild = async () => ({ identity: 'salut\\trrehearsal', project: 'tarawa-ride-web-test', operation: 'listUsers(1)', lookup: 'SUCCEEDED', exitCode: 0, verification: 'INDEPENDENT_PASS', accessToken: 'synthetic-sensitive-value' }); }],
]) {
  test(`blocks ${name}`, async () => {
    await inTemporaryDirectory(async (directory) => {
      const input = request(directory);
      mutate(input);
      assert.equal(
        (await runOfflineSupervisor(input)).state,
        name === 'credential isolation failure' ? 'PENDING_CLEANUP' : 'FAILED',
      );
      assert.equal((await readdir(directory)).some((name) => name.endsWith('.committed')), false);
    });
  });
}

test('rejects unauthorized evidence directory verification', async () => {
  await inTemporaryDirectory(async (directory) => {
    const input = request(directory);
    input.verifyEvidenceDirectory = async () => ({
      ntfsAclVerified: false,
      ordinaryDirectory: true,
      reparsePoint: false,
      ownerOnlyWrite: false,
      unprivilegedDenied: false,
    });
    assert.equal((await runOfflineSupervisor(input)).state, 'UNAUTHORIZED');
  });
});

test('rejects duplicate run IDs', async () => {
  await inTemporaryDirectory(async (directory) => {
    const input = request(directory);
    assert.equal((await runOfflineSupervisor(input)).state, 'COMMITTED');
    let parentCalled = false;
    input.verifyParent = async () => { parentCalled = true; throw new Error('unexpected'); };
    assert.equal((await runOfflineSupervisor(input)).state, 'FAILED');
    assert.equal(parentCalled, false);
  });
});

test('detects corrupted evidence and never recovers it as committed', async () => {
  await inTemporaryDirectory(async (directory) => {
    const input = request(directory);
    const result = await runOfflineSupervisor(input);
    const evidencePath = join(result.evidence, 'evidence.json');
    const envelope = JSON.parse(await readFile(evidencePath, 'utf8'));
    envelope.payload.child.lookup = 'FAILED';
    await writeFile(evidencePath, `${JSON.stringify(envelope)}\n`);
    assert.equal((await recoverSupervisorRun(directory, input.runId)).state, 'INCOMPLETE');
  });
});

test('process interruption leaves no committed record', async () => {
  await inTemporaryDirectory(async (directory) => {
    const input = request(directory);
    const controller = new AbortController();
    input.signal = controller.signal;
    input.verifyCleanup = async () => {
      controller.abort();
      return { credentialArtifacts: 'CLEAR', verifierProcesses: 'CLEAR', namedPipes: 'CLEAR', runClaim: 'RETAINED_TOMBSTONE' };
    };
    assert.equal((await runOfflineSupervisor(input)).state, 'INTERRUPTED');
    assert.equal((await readdir(directory)).some((name) => name.endsWith('.committed')), false);
  });
});

test('cleanup failure is pending cleanup and staging cleanup failure is not committed', async () => {
  await inTemporaryDirectory(async (directory) => {
    const input = request(directory);
    input.verifyCleanup = async () => ({
      credentialArtifacts: 'FAILED',
      verifierProcesses: 'CLEAR',
      namedPipes: 'CLEAR',
      runClaim: 'RETAINED_TOMBSTONE',
    });
    assert.equal((await runOfflineSupervisor(input)).state, 'PENDING_CLEANUP');
  });
});

test('crash-left pending evidence remains incomplete', async () => {
  await inTemporaryDirectory(async (directory) => {
    const runId = createRunId();
    await mkdir(join(directory, `${runId}.pending`));
    await writeFile(join(directory, `${runId}.pending`, 'evidence.json'), 'partial');
    assert.equal((await recoverSupervisorRun(directory, runId)).state, 'INCOMPLETE');
  });
});
