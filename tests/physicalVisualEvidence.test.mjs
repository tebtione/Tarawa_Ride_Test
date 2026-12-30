import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { runOfflineSupervisor } from '../CANDIDATE_OWNER_SIDE_SUPERVISOR_OFFLINE.mjs';
import { createVisualEvidenceSession, publishVisualEvidence, validateVisualEvidenceBatch } from '../scripts/physical-visual-evidence.mjs';

test('creates distinct, UTC-stamped operator-only visual attestations in memory', () => {
  const session = createVisualEvidenceSession();
  const first = session.observe({ criterion: 'startup', outcome: 'observed' });
  const second = session.observe({ criterion: 'startup', outcome: 'inconclusive' });
  assert.notEqual(first.evidenceId, second.evidenceId);
  assert.equal(first.source, 'operator_attestation');
  assert.equal(first.runId, session.runId);
  assert.equal(validateVisualEvidenceBatch([first, second], session.runId), true);
  assert.ok(Object.isFrozen(first));
});

test('rejects unexpected, malformed, oversized, sensitive and nested inputs', () => {
  const session = createVisualEvidenceSession();
  const inputs = [
    null, [], {}, { criterion: 'startup' }, { criterion: 'startup', outcome: 'observed', extra: 'SYNTH_SECRET_417' },
    { criterion: 'SYNTH_SECRET_417', outcome: 'observed' },
    { criterion: 'startup', outcome: 'SYNTH_SECRET_417'.repeat(1000) },
    { criterion: { encoded: 'U1lOVEhfU0VDUkVUXzQxNw==' }, outcome: 'observed' },
    { criterion: 'startup', outcome: { value: 'observed' } },
    { criterion: 'startup', outcome: 'PASS' },
  ];
  const accessor = { criterion: 'startup' };
  Object.defineProperty(accessor, 'outcome', { get() { throw new Error('SYNTH_ACCESSOR_542'); }, enumerable: true });
  inputs.push(accessor);
  for (const input of inputs) assert.throws(() => session.observe(input), { message: 'Visual evidence rejected.' });
});

test('rejects unauthorized sources, invalid identifiers, timestamps and duplicate evidence', () => {
  const session = createVisualEvidenceSession();
  const record = session.observe({ criterion: 'cancellation', outcome: 'observed' });
  const invalid = [
    { ...record, source: 'automated' }, { ...record, source: 'SYNTH_SOURCE_829' },
    { ...record, runId: 'invalid' }, { ...record, evidenceId: 'invalid' },
    { ...record, observedUtc: '2026-02-30T00:00:00.000Z' },
    { ...record, observedUtc: '2026-12-29T00:00:00Z' },
    { ...record, extra: 'SYNTH_EXTRA_638' },
  ];
  for (const value of invalid) assert.throws(() => validateVisualEvidenceBatch([value], session.runId), { message: 'Visual evidence rejected.' });
  assert.throws(() => validateVisualEvidenceBatch([record], 'invalid'), { message: 'Visual evidence rejected.' });
  assert.throws(() => validateVisualEvidenceBatch([record, record], session.runId), { message: 'Visual evidence rejected.' });
  assert.throws(() => validateVisualEvidenceBatch([], session.runId), { message: 'Visual evidence rejected.' });
  assert.throws(() => validateVisualEvidenceBatch(Array(129).fill(record), session.runId), { message: 'Visual evidence rejected.' });
});

test('publication is always blocked, including incomplete and concurrent requests', async () => {
  const session = createVisualEvidenceSession();
  const record = session.observe({ criterion: 'startup', outcome: 'observed' });
  for (const value of [undefined, null, record, { secret: 'SYNTH_PUBLISH_914' }]) {
    assert.throws(() => publishVisualEvidence(value), { message: 'Visual evidence publication is disabled.' });
  }
  const attempts = await Promise.allSettled(Array.from({ length: 20 }, async () => publishVisualEvidence(record)));
  assert.ok(attempts.every((attempt) => attempt.status === 'rejected' && attempt.reason.message === 'Visual evidence publication is disabled.'));
});

test('publication denial preserves existing evidence and never consults a supplied destination', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'tarawa-visual-denied-'));
  try {
    const existing = join(directory, 'historical.json');
    await writeFile(existing, 'SYNTH_HISTORICAL_782', { flag: 'wx' });
    const options = new Proxy({}, { get() { throw new Error('SYNTH_UNREAD_541'); } });
    assert.throws(() => publishVisualEvidence(options), { message: 'Visual evidence publication is disabled.' });
    assert.deepEqual(await readdir(directory), ['historical.json']);
    assert.equal(await readFile(existing, 'utf8'), 'SYNTH_HISTORICAL_782');
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('interruption after mock atomic publication cannot unlock physical evidence publication', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'tarawa-offline-supervisor-'));
  try {
    const controller = new AbortController();
    const source = new URL('../CANDIDATE_OWNER_SIDE_SUPERVISOR_OFFLINE.mjs', import.meta.url);
    const expectedHash = createHash('sha256').update(await readFile(source)).digest('hex').toUpperCase();
    let published = false;
    const result = await runOfflineSupervisor({
      directory,
      expectedHash,
      signal: controller.signal,
      verifyEvidenceDirectory: async () => ({ ntfsAclVerified: true, ordinaryDirectory: true, reparsePoint: false, ownerOnlyWrite: true, unprivilegedDenied: true }),
      verifyParent: async () => ({ identity: 'salut\\tebak', exitCode: 0, verification: 'INDEPENDENT_PASS' }),
      verifyChild: async () => ({ identity: 'salut\\trrehearsal', project: 'tarawa-ride-web-test', operation: 'listUsers(1)', lookup: 'SUCCEEDED', exitCode: 0, verification: 'INDEPENDENT_PASS' }),
      verifyCredentialIsolation: async () => ({ environment: 'CLEAR', ownerArtifacts: 'DENIED', inheritedHandles: 'NONE' }),
      verifyCleanup: async () => ({ credentialArtifacts: 'CLEAR', verifierProcesses: 'CLEAR', namedPipes: 'CLEAR', runClaim: 'RETAINED_TOMBSTONE' }),
      io: { rename: async (...args) => { await rename(...args); published = true; controller.abort(); } },
    });
    assert.equal(published, true);
    assert.equal(controller.signal.aborted, true);
    assert.ok((await readdir(directory)).some((entry) => entry.endsWith('.committed')));
    assert.notEqual(result.state, 'ACCEPTED');
    assert.throws(() => publishVisualEvidence(result), { message: 'Visual evidence publication is disabled.' });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('rejected synthetic values do not appear in console output', () => {
  const program = "import { createVisualEvidenceSession, publishVisualEvidence } from './scripts/physical-visual-evidence.mjs'; try { createVisualEvidenceSession().observe({ criterion: 'startup', outcome: 'observed', secret: 'SYNTH_STDOUT_309' }); } catch {} try { publishVisualEvidence('SYNTH_STDERR_613'); } catch {}";
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', program], { encoding: 'utf8', windowsHide: true });
  assert.equal(result.status, 0);
  assert.equal(result.stdout, '');
  assert.equal(result.stderr, '');
});