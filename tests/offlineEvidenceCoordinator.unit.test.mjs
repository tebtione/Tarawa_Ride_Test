import assert from 'node:assert/strict';
import { link, mkdtemp, open, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { runOfflineEvidence } from './offlineEvidenceCoordinator.mjs';

const runId = '01234567-89ab-4cde-8f01-23456789abcd';
function input(directory) {
  return {
    directory,
    metadata: { runId, launcherSha256: 'A'.repeat(64), startedUtc: '2026-12-23T12:00:00.000Z', completedUtc: '2026-12-23T12:00:01.000Z' },
    sender: async () => ({ outcome: 'PASS' }),
    receiver: async () => ({ identity: 'salut\\trrehearsal', project: 'tarawa-ride-web-test', operation: 'listUsers(1)', lookup: 'SUCCEEDED', exitCode: 0, appCleanup: 'SUCCEEDED', outcome: 'PASS' }),
    cleanup: async () => ({ artifacts: 'CLEAR', processes: 'CLEAR', pipes: 'CLEAR' }),
  };
}

async function inTemporaryDirectory(callback) {
  const directory = await mkdtemp(join(tmpdir(), 'tarawa-offline-coordinator-'));
  try { await callback(directory); } finally { await rm(directory, { recursive: true, force: true }); }
}

test('joins mocked sender, receiver and cleanup outcomes into persisted synthetic evidence', async () => {
  await inTemporaryDirectory(async (directory) => {
    const result = await runOfflineEvidence(input(directory));
    assert.equal(result.status, 'PASS');
    const record = JSON.parse(await readFile(result.evidence, 'utf8'));
    assert.equal(record.mode, 'OFFLINE_SYNTHETIC_ONLY');
    assert.equal(record.senderOutcome, 'PASS');
    assert.equal(record.receiverOutcome, 'PASS');
    assert.deepEqual(record.cleanup, { artifacts: 'CLEAR', processes: 'CLEAR', pipes: 'CLEAR' });
    assert.deepEqual(await readdir(directory), [`${runId}.json`]);
  });
});

for (const [name, changes] of [
  ['wrong identity', { identity: 'salut\\other' }],
  ['wrong project', { project: 'other-project' }],
  ['nonzero exit', { exitCode: 1 }],
  ['receiver failure', { outcome: 'FAIL' }],
  ['incomplete receiver', { lookup: undefined }],
  ['sensitive extra field', { accessToken: 'synthetic-sensitive-value' }],
  ['sensitive field value', { operation: 'synthetic-sensitive-value' }],
]) {
  test(`blocks ${name}`, async () => {
    await inTemporaryDirectory(async (directory) => {
      const request = input(directory);
      const original = await request.receiver();
      request.receiver = async () => ({ ...original, ...changes });
      assert.deepEqual(await runOfflineEvidence(request), { status: 'BLOCKED' });
      assert.deepEqual(await readdir(directory), []);
    });
  });
}

for (const [name, update] of [
  ['sender failure', (request) => { request.sender = async () => ({ outcome: 'FAIL' }); }],
  ['sender interruption', (request) => { request.sender = async () => { throw new Error('synthetic interruption'); }; }],
  ['missing cleanup', (request) => { request.cleanup = async () => ({ artifacts: 'CLEAR', processes: 'CLEAR' }); }],
  ['cleanup failure', (request) => { request.cleanup = async () => ({ artifacts: 'FAILED', processes: 'CLEAR', pipes: 'CLEAR' }); }],
  ['denied write', (request) => { request.io = { open: async () => { throw new Error('synthetic denial'); } }; }],
  ['commit failure', (request) => { request.io = { link: async () => { throw new Error('synthetic disk failure'); } }; }],
  ['temporary cleanup failure', (request) => { request.io = { unlink: async () => { throw new Error('synthetic cleanup failure'); } }; }],
]) {
  test(`blocks ${name}`, async () => {
    await inTemporaryDirectory(async (directory) => {
      const request = input(directory);
      update(request);
      assert.deepEqual(await runOfflineEvidence(request), { status: 'BLOCKED' });
      assert.equal((await readdir(directory)).some((name) => name.endsWith('.tmp')), false);
    });
  });
}

test('interruption before commit blocks and cleans temporary evidence', async () => {
  await inTemporaryDirectory(async (directory) => {
    const request = input(directory);
    const controller = new AbortController();
    request.signal = controller.signal;
    request.io = { open: async (...args) => { const handle = await open(...args); controller.abort(); return handle; } };
    assert.deepEqual(await runOfflineEvidence(request), { status: 'BLOCKED' });
    assert.deepEqual(await readdir(directory), []);
  });
});

test('interruption after commit returns blocked even if a record exists', async () => {
  await inTemporaryDirectory(async (directory) => {
    const request = input(directory);
    const controller = new AbortController();
    request.signal = controller.signal;
    request.io = { link: async (...args) => { await link(...args); controller.abort(); } };
    assert.deepEqual(await runOfflineEvidence(request), { status: 'BLOCKED' });
    assert.deepEqual(await readdir(directory), [`${runId}.json`]);
  });
});

test('pre-existing evidence is not overwritten', async () => {
  await inTemporaryDirectory(async (directory) => {
    const request = input(directory);
    assert.equal((await runOfflineEvidence(request)).status, 'PASS');
    assert.deepEqual(await runOfflineEvidence(request), { status: 'BLOCKED' });
  });
});