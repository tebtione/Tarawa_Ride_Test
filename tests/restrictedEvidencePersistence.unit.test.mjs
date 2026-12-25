import assert from 'node:assert/strict';
import { mkdtemp, open, link, readFile, readdir, rm, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

const fields = [
  'runId', 'launcherSha256', 'identity', 'project', 'operation', 'lookup',
  'sender', 'receiver', 'nodeExitCode', 'startedUtc', 'completedUtc',
  'credentialMechanism', 'appCleanup',
];

function sanitizedEvidence(input) {
  if (!input || typeof input !== 'object' || Object.getPrototypeOf(input) !== Object.prototype) throw new Error('BLOCKED');
  const keys = Reflect.ownKeys(input);
  const descriptors = Object.getOwnPropertyDescriptors(input);
  if (keys.length !== fields.length || fields.some((field) => !Object.hasOwn(descriptors, field) ||
      !Object.hasOwn(descriptors[field], 'value'))) throw new Error('BLOCKED');
  const evidence = Object.fromEntries(fields.map((field) => [field, descriptors[field].value]));
  const iso = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
  const valid = typeof evidence.runId === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(evidence.runId) &&
    typeof evidence.launcherSha256 === 'string' && /^[A-F0-9]{64}$/.test(evidence.launcherSha256) &&
    evidence.identity === 'salut\\trrehearsal' && evidence.project === 'tarawa-ride-web-test' &&
    evidence.operation === 'listUsers(1)' && evidence.lookup === 'SUCCEEDED' &&
    evidence.sender === 'PASS' && evidence.receiver === 'PASS' && evidence.nodeExitCode === 0 &&
    iso(evidence.startedUtc) && iso(evidence.completedUtc) && evidence.startedUtc <= evidence.completedUtc &&
    evidence.credentialMechanism === 'SHORT_LIVED_IMPERSONATION' && evidence.appCleanup === 'SUCCEEDED';
  if (!valid) throw new Error('BLOCKED');
  return evidence;
}

async function persistSyntheticEvidence(directory, input, options = {}) {
  const evidence = sanitizedEvidence(input);
  if (options.signal?.aborted) throw new Error('BLOCKED');
  const temporary = join(directory, `${evidence.runId}.tmp`);
  const destination = join(directory, `${evidence.runId}.json`);
  let handle;
  let created = false;
  try {
    handle = await (options.openFile ?? open)(temporary, 'wx', 0o600);
    created = true;
    await handle.writeFile(`${JSON.stringify(evidence)}\n`, 'utf8');
    await handle.sync();
    await handle.close();
    handle = undefined;
    if (options.signal?.aborted) throw new Error('BLOCKED');
    await (options.commit ?? link)(temporary, destination);
    if (options.signal?.aborted) throw new Error('BLOCKED');
    if ((await readFile(destination, 'utf8')) !== `${JSON.stringify(evidence)}\n`) throw new Error('BLOCKED');
    return 'PERSISTED';
  } finally {
    try { if (handle) await handle.close(); } finally { if (created) await unlink(temporary); }
  }
}

function evidence() {
  return {
    runId: '01234567-89ab-4cde-8f01-23456789abcd',
    launcherSha256: 'A'.repeat(64),
    identity: 'salut\\trrehearsal',
    project: 'tarawa-ride-web-test',
    operation: 'listUsers(1)',
    lookup: 'SUCCEEDED',
    sender: 'PASS',
    receiver: 'PASS',
    nodeExitCode: 0,
    startedUtc: '2026-12-23T12:00:00.000Z',
    completedUtc: '2026-12-23T12:00:01.000Z',
    credentialMechanism: 'SHORT_LIVED_IMPERSONATION',
    appCleanup: 'SUCCEEDED',
  };
}

async function withDirectory(callback) {
  const directory = await mkdtemp(join(tmpdir(), 'tarawa-evidence-synthetic-'));
  try { await callback(directory); } finally { await rm(directory, { recursive: true, force: true }); }
}

test('synthetic evidence is persisted and read back', async () => {
  await withDirectory(async (directory) => {
    const record = evidence();
    assert.equal(await persistSyntheticEvidence(directory, record), 'PERSISTED');
    assert.deepEqual(JSON.parse(await readFile(join(directory, `${record.runId}.json`), 'utf8')), record);
    assert.deepEqual(await readdir(directory), [`${record.runId}.json`]);
  });
});

for (const [name, change] of [
  ['incorrect identity', { identity: 'salut\\other' }],
  ['incorrect project', { project: 'wrong-project' }],
  ['nonzero Node exit', { nodeExitCode: 1 }],
  ['failed sender', { sender: 'FAIL' }],
  ['failed receiver', { receiver: 'FAIL' }],
  ['failed app cleanup', { appCleanup: 'FAILED' }],
  ['sensitive extra field', { accessToken: 'synthetic-sensitive-value' }],
  ['sensitive value in approved field', { operation: 'synthetic-sensitive-value' }],
]) {
  test(`rejects ${name} without persistence`, async () => {
    await withDirectory(async (directory) => {
      await assert.rejects(persistSyntheticEvidence(directory, { ...evidence(), ...change }), /BLOCKED/);
      assert.deepEqual(await readdir(directory), []);
    });
  });
}

test('access denied blocks persistence', async () => {
  await withDirectory(async (directory) => {
    await assert.rejects(persistSyntheticEvidence(directory, evidence(), {
      openFile: async () => { throw Object.assign(new Error('synthetic denial'), { code: 'EACCES' }); },
    }));
    assert.deepEqual(await readdir(directory), []);
  });
});

test('rejects hidden serialization hooks and accessors', async () => {
  await withDirectory(async (directory) => {
    const withHook = evidence();
    Object.defineProperty(withHook, 'toJSON', { value: () => ({ accessToken: 'synthetic-sensitive-value' }) });
    const withAccessor = evidence();
    Object.defineProperty(withAccessor, 'identity', { get: () => 'salut\\trrehearsal' });
    await assert.rejects(persistSyntheticEvidence(directory, withHook), /BLOCKED/);
    await assert.rejects(persistSyntheticEvidence(directory, withAccessor), /BLOCKED/);
    assert.deepEqual(await readdir(directory), []);
  });
});

test('commit failure removes the temporary artifact and cannot report success', async () => {
  await withDirectory(async (directory) => {
    await assert.rejects(persistSyntheticEvidence(directory, evidence(), {
      commit: async () => { throw Object.assign(new Error('synthetic disk failure'), { code: 'ENOSPC' }); },
    }));
    assert.deepEqual(await readdir(directory), []);
  });
});

test('write failure removes the temporary artifact and cannot report success', async () => {
  await withDirectory(async (directory) => {
    await assert.rejects(persistSyntheticEvidence(directory, evidence(), {
      openFile: async (...args) => {
        const handle = await open(...args);
        return { writeFile: async () => { throw new Error('synthetic write failure'); }, close: () => handle.close() };
      },
    }));
    assert.deepEqual(await readdir(directory), []);
  });
});

test('interruption before commit removes the temporary artifact and cannot report success', async () => {
  await withDirectory(async (directory) => {
    const controller = new AbortController();
    await assert.rejects(persistSyntheticEvidence(directory, evidence(), {
      signal: controller.signal,
      openFile: async (...args) => { const handle = await open(...args); controller.abort(); return handle; },
    }), /BLOCKED/);
    assert.deepEqual(await readdir(directory), []);
  });
});

test('interruption after commit cannot report success and preserves the committed record', async () => {
  await withDirectory(async (directory) => {
    const controller = new AbortController();
    const record = evidence();
    await assert.rejects(persistSyntheticEvidence(directory, record, {
      signal: controller.signal,
      commit: async (...args) => { await link(...args); controller.abort(); },
    }), /BLOCKED/);
    assert.deepEqual(await readdir(directory), [`${record.runId}.json`]);
  });
});

test('existing evidence cannot be overwritten', async () => {
  await withDirectory(async (directory) => {
    const record = evidence();
    await persistSyntheticEvidence(directory, record);
    await assert.rejects(persistSyntheticEvidence(directory, record));
    assert.deepEqual(await readdir(directory), [`${record.runId}.json`]);
  });
});