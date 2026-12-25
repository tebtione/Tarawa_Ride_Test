import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, open, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { interpretSyntheticRecord, recoverSyntheticRun, runSyntheticCandidate } from '../CANDIDATE_RESTRICTED_LOOKUP_OFFLINE.mjs';

const runId = '01234567-89ab-4cde-8f01-23456789abcd';
const candidateUrl = new URL('../CANDIDATE_RESTRICTED_LOOKUP_OFFLINE.mjs', import.meta.url);
const expectedHash = createHash('sha256').update(await readFile(candidateUrl)).digest('hex').toUpperCase();

function request(directory) {
  return {
    directory, runId, expectedHash,
    sender: async () => ({ runId, outcome: 'SUCCEEDED' }),
    receiver: async () => ({ runId, identity: 'salut\\trrehearsal', project: 'tarawa-ride-web-test',
      operation: 'listUsers(1)', lookup: 'SUCCEEDED', exitCode: 0, appCleanup: 'SUCCEEDED', outcome: 'SUCCEEDED' }),
    cleanup: async () => ({ runId, credentialArtifacts: 'CLEAR', verifierProcesses: 'CLEAR', namedPipes: 'CLEAR', runClaim: 'RETAINED_TOMBSTONE' }),
  };
}

async function inTemporaryDirectory(callback) {
  const directory = await mkdtemp(join(tmpdir(), 'tarawa-offline-candidate-'));
  try { await callback(directory); } finally { await rm(directory, { recursive: true, force: true }); }
}

function runCrashedCandidate(directory, phase) {
  const renameAction = phase === 'after-rename'
    ? 'await rename(...args); process.exit(23);'
    : 'process.exit(23);';
  const openAction = phase === 'during-write'
    ? `open: async (path, ...args) => {
        const handle = await open(path, ...args);
        if (path.endsWith('.claim')) return handle;
        return { writeFile: async () => { await handle.writeFile('{"partial":'); process.exit(24); }, sync: () => handle.sync(), close: () => handle.close() };
      },`
    : '';
  const source = `
    import { open, rename } from 'node:fs/promises';
    import { runSyntheticCandidate } from ${JSON.stringify(candidateUrl.href)};
    await runSyntheticCandidate({
      directory: ${JSON.stringify(directory)}, runId: ${JSON.stringify(runId)}, expectedHash: ${JSON.stringify(expectedHash)},
      sender: async () => ({ runId: ${JSON.stringify(runId)}, outcome: 'SUCCEEDED' }),
      receiver: async () => ({ runId: ${JSON.stringify(runId)}, identity: 'salut\\\\trrehearsal', project: 'tarawa-ride-web-test', operation: 'listUsers(1)', lookup: 'SUCCEEDED', exitCode: 0, appCleanup: 'SUCCEEDED', outcome: 'SUCCEEDED' }),
      cleanup: async () => ({ runId: ${JSON.stringify(runId)}, credentialArtifacts: 'CLEAR', verifierProcesses: 'CLEAR', namedPipes: 'CLEAR', runClaim: 'RETAINED_TOMBSTONE' }),
      io: { ${openAction} rename: async (...args) => { ${renameAction} } },
    });
  `;
  return spawnSync(process.execPath, ['--input-type=module', '-e', source], { encoding: 'utf8', timeout: 20_000 });
}

test('finalizes strictly synthetic sender, receiver and cleanup evidence', async () => {
  await inTemporaryDirectory(async (directory) => {
    const result = await runSyntheticCandidate(request(directory));
    assert.equal(result.state, 'COMMITTED');
    const content = await readFile(join(result.evidence, 'evidence.json'), 'utf8');
    assert.equal(interpretSyntheticRecord(content), 'COMMITTED');
    const record = JSON.parse(content).payload;
    assert.equal(record.launcherSha256, expectedHash);
    assert.equal(record.credentialMechanism, 'SYNTHETIC_ONLY');
    assert.deepEqual((await readdir(directory)).sort(), [`${runId}.claim`, `${runId}.committed`]);
    assert.equal((await recoverSyntheticRun(directory, runId)).state, 'COMMITTED');
  });
});

for (const [name, changes] of [
  ['wrong identity', { identity: 'salut\\other' }],
  ['wrong project', { project: 'wrong-project' }],
  ['nonzero Node exit', { exitCode: 1 }],
  ['receiver failure', { outcome: 'FAILED' }],
  ['conflicting run ID', { runId: '01234567-89ab-4cde-8f01-23456789abce' }],
  ['sensitive extra field', { accessToken: 'synthetic-sensitive-value' }],
  ['sensitive approved field', { operation: 'synthetic-sensitive-value' }],
  ['missing evidence', { lookup: undefined }],
]) {
  test(`blocks ${name}`, async () => {
    await inTemporaryDirectory(async (directory) => {
      const input = request(directory);
      const result = await input.receiver();
      input.receiver = async () => ({ ...result, ...changes });
      assert.equal((await runSyntheticCandidate(input)).state, 'FAILED');
      assert.equal((await readdir(directory)).some((name) => name.endsWith('.committed')), false);
    });
  });
}

test('rejects sender failure without invoking receiver', async () => {
  await inTemporaryDirectory(async (directory) => {
    const input = request(directory);
    let receiverCalled = false;
    input.sender = async () => ({ runId, outcome: 'FAILED' });
    input.receiver = async () => { receiverCalled = true; throw new Error('unexpected'); };
    assert.equal((await runSyntheticCandidate(input)).state, 'FAILED');
    assert.equal(receiverCalled, false);
  });
});

for (const [name, mutate, expected] of [
  ['wrong hash', (input) => { input.expectedHash = '0'.repeat(64); }, 'FAILED'],
  ['invalid run ID', (input) => { input.runId = '../invalid'; }, 'INCOMPLETE'],
  ['missing cleanup', (input) => { input.cleanup = undefined; }, 'PENDING_CLEANUP'],
  ['failed cleanup', (input) => { input.cleanup = async () => ({ runId, credentialArtifacts: 'FAILED', verifierProcesses: 'CLEAR', namedPipes: 'CLEAR', runClaim: 'RETAINED_TOMBSTONE' }); }, 'PENDING_CLEANUP'],
  ['denied evidence directory', (input) => { input.io = { open: async () => { throw new Error('synthetic denial'); } }; }, 'FAILED'],
  ['commit failure after lookup', (input) => { input.io = { rename: async () => { throw new Error('synthetic failure'); } }; }, 'FAILED'],
]) {
  test(`blocks ${name}`, async () => {
    await inTemporaryDirectory(async (directory) => {
      const input = request(directory);
      mutate(input);
      assert.equal((await runSyntheticCandidate(input)).state, expected);
      assert.equal((await readdir(directory)).some((name) => name.endsWith('.committed')), false);
    });
  });
}

test('rejects duplicate run ID before executing mocks', async () => {
  await inTemporaryDirectory(async (directory) => {
    const input = request(directory);
    assert.equal((await runSyntheticCandidate(input)).state, 'COMMITTED');
    let called = false;
    input.sender = async () => { called = true; return { runId, outcome: 'SUCCEEDED' }; };
    assert.equal((await runSyntheticCandidate(input)).state, 'FAILED');
    assert.equal(called, false);
  });
});

test('concurrent duplicate run IDs allow only one transaction', async () => {
  await inTemporaryDirectory(async (directory) => {
    const results = await Promise.all([
      runSyntheticCandidate(request(directory)),
      runSyntheticCandidate(request(directory)),
    ]);
    assert.deepEqual(results.map((result) => result.state).sort(), ['COMMITTED', 'FAILED']);
    assert.equal((await recoverSyntheticRun(directory, runId)).state, 'COMMITTED');
  });
});

test('rejects a stale partial file before invoking mocks and does not delete it', async () => {
  await inTemporaryDirectory(async (directory) => {
    const path = join(directory, `${runId}.pending`);
    await mkdir(path);
    await writeFile(join(path, 'evidence.json'), 'partial');
    const input = request(directory);
    let called = false;
    input.sender = async () => { called = true; return { runId, outcome: 'SUCCEEDED' }; };
    assert.equal((await runSyntheticCandidate(input)).state, 'FAILED');
    assert.equal(called, false);
    assert.equal(await readFile(join(path, 'evidence.json'), 'utf8'), 'partial');
  });
});

test('interruption before finalization leaves no final record', async () => {
  await inTemporaryDirectory(async (directory) => {
    const input = request(directory);
    const controller = new AbortController();
    input.signal = controller.signal;
    input.cleanup = async () => { controller.abort(); return { runId, credentialArtifacts: 'CLEAR', verifierProcesses: 'CLEAR', namedPipes: 'CLEAR', runClaim: 'RETAINED_TOMBSTONE' }; };
    assert.equal((await runSyntheticCandidate(input)).state, 'INTERRUPTED');
    assert.equal((await readdir(directory)).some((name) => name.endsWith('.committed')), false);
  });
});

test('partial write is removed and never reported as verified', async () => {
  await inTemporaryDirectory(async (directory) => {
    const input = request(directory);
    input.io = { open: async (path, ...args) => {
      const handle = await open(path, ...args);
      if (path.endsWith('.claim')) return handle;
      return { writeFile: async () => { await handle.writeFile('{"state":'); throw new Error('synthetic interruption'); },
        sync: () => handle.sync(), close: () => handle.close() };
    } };
    assert.equal((await runSyntheticCandidate(input)).state, 'FAILED');
    assert.deepEqual(await readdir(directory), [`${runId}.claim`]);
  });
});

test('interruption during a partial write cleans staging and remains interrupted', async () => {
  await inTemporaryDirectory(async (directory) => {
    const input = request(directory);
    const controller = new AbortController();
    input.signal = controller.signal;
    input.io = { open: async (path, ...args) => {
      const handle = await open(path, ...args);
      if (path.endsWith('.claim')) return handle;
      return { writeFile: async () => { await handle.writeFile('{"payload":'); controller.abort(); throw new Error('simulated interruption'); },
        sync: () => handle.sync(), close: () => handle.close() };
    } };
    assert.equal((await runSyntheticCandidate(input)).state, 'INTERRUPTED');
    assert.deepEqual((await readdir(directory)).sort(), [`${runId}.claim`]);
    assert.equal((await recoverSyntheticRun(directory, runId)).state, 'INCOMPLETE');
  });
});

test('staging cleanup failure is explicitly pending cleanup', async () => {
  await inTemporaryDirectory(async (directory) => {
    const input = request(directory);
    input.receiver = async () => { throw new Error('synthetic receiver interruption'); };
    input.io = { rm: async () => { throw new Error('synthetic cleanup denial'); } };
    assert.equal((await runSyntheticCandidate(input)).state, 'PENDING_CLEANUP');
    assert.equal((await readdir(directory)).includes(`${runId}.pending`), true);
    assert.equal((await recoverSyntheticRun(directory, runId)).state, 'INCOMPLETE');
  });
});

test('interruption after atomic rename recovers committed state from final evidence', async () => {
  await inTemporaryDirectory(async (directory) => {
    const input = request(directory);
    const controller = new AbortController();
    input.signal = controller.signal;
    input.io = { rename: async (...args) => { await rename(...args); controller.abort(); } };
    assert.equal((await runSyntheticCandidate(input)).state, 'COMMITTED');
    assert.equal((await readdir(directory)).includes(`${runId}.committed`), true);
    assert.equal((await recoverSyntheticRun(directory, runId)).state, 'COMMITTED');
  });
});

test('atomic rename followed by a thrown interruption recovers committed state', async () => {
  await inTemporaryDirectory(async (directory) => {
    const input = request(directory);
    input.io = { rename: async (...args) => { await rename(...args); throw new Error('simulated post-commit crash'); } };
    assert.equal((await runSyntheticCandidate(input)).state, 'COMMITTED');
    assert.equal((await recoverSyntheticRun(directory, runId)).state, 'COMMITTED');
  });
});

test('incomplete, payload-only, or unexpected records cannot be interpreted as committed', () => {
  for (const content of ['', '{', '{}', '{"payload":{"state":"OFFLINE_SYNTHETIC_COMPLETE"}}',
    '{"payload":{"state":"OFFLINE_SYNTHETIC_COMPLETE"},"commit":{"state":"COMMITTED"}}',
    '{"payload":{"state":"OFFLINE_SYNTHETIC_COMPLETE","accessToken":"synthetic-sensitive-value"},"commit":{}}']) {
    assert.equal(interpretSyntheticRecord(content), 'INCOMPLETE');
  }
});

test('duplicate JSON keys cannot be interpreted as committed', async () => {
  await inTemporaryDirectory(async (directory) => {
    const result = await runSyntheticCandidate(request(directory));
    const content = await readFile(join(result.evidence, 'evidence.json'), 'utf8');
    const duplicate = content.replace('{"payload":', '{"payload":{},"payload":');
    assert.notEqual(duplicate, content);
    assert.equal(interpretSyntheticRecord(duplicate), 'INCOMPLETE');
  });
});

test('commit checksum detects record corruption', async () => {
  await inTemporaryDirectory(async (directory) => {
    const result = await runSyntheticCandidate(request(directory));
    const recordPath = join(result.evidence, 'evidence.json');
    const envelope = JSON.parse(await readFile(recordPath, 'utf8'));
    envelope.payload.lookup = 'FAILED';
    await writeFile(recordPath, JSON.stringify(envelope));
    assert.equal(interpretSyntheticRecord(await readFile(recordPath, 'utf8')), 'INCOMPLETE');
    assert.equal((await recoverSyntheticRun(directory, runId)).state, 'INCOMPLETE');
  });
});

test('crash-left pending directory is incomplete and never recovered as committed', async () => {
  await inTemporaryDirectory(async (directory) => {
    await mkdir(join(directory, `${runId}.pending`));
    await writeFile(join(directory, `${runId}.pending`, 'evidence.json'), '{"partial":');
    assert.equal((await recoverSyntheticRun(directory, runId)).state, 'INCOMPLETE');
  });
});

test('real child-process exit during write recovers only as incomplete', async () => {
  await inTemporaryDirectory(async (directory) => {
    const child = runCrashedCandidate(directory, 'during-write');
    assert.equal(child.status, 24);
    assert.equal((await recoverSyntheticRun(directory, runId)).state, 'INCOMPLETE');
    assert.equal((await readdir(directory)).includes(`${runId}.committed`), false);
  });
});

test('real child-process exit after rename recovers committed state', async () => {
  await inTemporaryDirectory(async (directory) => {
    const child = runCrashedCandidate(directory, 'after-rename');
    assert.equal(child.status, 23);
    assert.equal((await recoverSyntheticRun(directory, runId)).state, 'COMMITTED');
  });
});

test('real child-process exit before rename leaves unaccepted pending evidence', async () => {
  await inTemporaryDirectory(async (directory) => {
    const child = runCrashedCandidate(directory, 'before-rename');
    assert.equal(child.status, 23);
    assert.equal((await recoverSyntheticRun(directory, runId)).state, 'INCOMPLETE');
    assert.equal((await readdir(directory)).includes(`${runId}.pending`), true);
  });
});