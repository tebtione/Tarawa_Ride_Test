import { createHash } from 'node:crypto';
import { lstat, mkdir, open, readFile, realpath, readdir, rename, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const candidatePath = fileURLToPath(import.meta.url);
const expectedProject = 'tarawa-ride-web-test';
const expectedIdentity = 'salut\\trrehearsal';

function exact(input, fields) {
  if (!input || typeof input !== 'object' || Object.getPrototypeOf(input) !== Object.prototype) throw new Error('INVALID');
  const descriptors = Object.getOwnPropertyDescriptors(input);
  if (Reflect.ownKeys(input).length !== fields.length || fields.some((field) =>
    !Object.hasOwn(descriptors, field) || !Object.hasOwn(descriptors[field], 'value'))) throw new Error('INVALID');
  return Object.fromEntries(fields.map((field) => [field, descriptors[field].value]));
}

function isUtc(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
}

export function interpretSyntheticRecord(content) {
  try {
    if (typeof content !== 'string' || content.length > 8192) return 'INCOMPLETE';
    const envelope = exact(JSON.parse(content), ['payload', 'commit']);
    if (`${JSON.stringify(envelope)}\n` !== content) return 'INCOMPLETE';
    const record = exact(envelope.payload, ['state', 'runId', 'launcherSha256', 'startedUtc', 'completedUtc',
      'identity', 'project', 'operation', 'lookup', 'nodeExitCode', 'sender', 'receiver', 'appCleanup',
      'credentialMechanism', 'cleanup']);
    const commit = exact(envelope.commit, ['state', 'runId', 'payloadSha256']);
    const cleanup = exact(record.cleanup, ['runId', 'credentialArtifacts', 'verifierProcesses', 'namedPipes', 'runClaim']);
    if (record.state !== 'OFFLINE_SYNTHETIC_COMPLETE' || typeof record.runId !== 'string' ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(record.runId) ||
        typeof record.launcherSha256 !== 'string' || !/^[A-F0-9]{64}$/.test(record.launcherSha256) ||
        !isUtc(record.startedUtc) || !isUtc(record.completedUtc) || record.completedUtc < record.startedUtc ||
        record.identity !== expectedIdentity || record.project !== expectedProject || record.operation !== 'listUsers(1)' ||
        record.lookup !== 'SUCCEEDED' || record.nodeExitCode !== 0 || record.sender !== 'SUCCEEDED' ||
        record.receiver !== 'SUCCEEDED' || record.appCleanup !== 'SUCCEEDED' || record.credentialMechanism !== 'SYNTHETIC_ONLY' ||
        cleanup.runId !== record.runId || cleanup.credentialArtifacts !== 'CLEAR' || cleanup.verifierProcesses !== 'CLEAR' ||
        cleanup.namedPipes !== 'CLEAR' || cleanup.runClaim !== 'RETAINED_TOMBSTONE' ||
        commit.state !== 'COMMITTED' || commit.runId !== record.runId || typeof commit.payloadSha256 !== 'string' ||
        !/^[A-F0-9]{64}$/.test(commit.payloadSha256) ||
        createHash('sha256').update(`${JSON.stringify(record)}\n`).digest('hex').toUpperCase() !== commit.payloadSha256) {
      return 'INCOMPLETE';
    }
    return 'COMMITTED';
  } catch { return 'INCOMPLETE'; }
}

export async function recoverSyntheticRun(directory, runId) {
  if (typeof runId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(runId)) {
    return { state: 'INCOMPLETE' };
  }
  const final = join(directory, `${runId}.committed`);
  try {
    const directoryStat = await lstat(final);
    if (!directoryStat.isDirectory() || directoryStat.isSymbolicLink()) return { state: 'INCOMPLETE' };
    const entries = (await readdir(final)).sort();
    if (entries.length !== 1 || entries[0] !== 'evidence.json') return { state: 'INCOMPLETE' };
    const evidencePath = join(final, 'evidence.json');
    const evidenceStat = await lstat(evidencePath);
    if (!evidenceStat.isFile() || evidenceStat.isSymbolicLink() || evidenceStat.size > 8192) return { state: 'INCOMPLETE' };
    const content = await readFile(evidencePath, 'utf8');
    const state = interpretSyntheticRecord(content);
    if (state !== 'COMMITTED' || JSON.parse(content).payload.runId !== runId) return { state: 'INCOMPLETE' };
    return { state: 'COMMITTED', evidence: final };
  } catch { return { state: 'INCOMPLETE' }; }
}

async function writeExclusive(path, contents, openFile) {
  const handle = await openFile(path, 'wx', 0o600);
  try { await handle.writeFile(contents, 'utf8'); await handle.sync(); } finally { await handle.close(); }
}

export async function runSyntheticCandidate({ directory, runId, expectedHash, sender, receiver, cleanup, signal, io = {} }) {
  let pending;
  let pendingOwned = false;
  let final;
  const execute = async () => {
    try {
      if (signal?.aborted) return { state: 'INTERRUPTED' };
      if (typeof runId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(runId) ||
          typeof expectedHash !== 'string' || !/^[A-F0-9]{64}$/.test(expectedHash)) return { state: 'INCOMPLETE' };
      const actualHash = createHash('sha256').update(await readFile(candidatePath)).digest('hex').toUpperCase();
      if (actualHash !== expectedHash) return { state: 'FAILED' };
      const parent = await realpath(tmpdir());
      const target = await realpath(directory);
      const rel = relative(parent, target);
      if (!rel || rel.startsWith(`..${sep}`) || rel === '..' || dirname(rel) !== '.' ||
          !basename(target).startsWith('tarawa-offline-candidate-')) return { state: 'FAILED' };
      const openFile = io.open ?? open;
      const claim = join(target, `${runId}.claim`);
      await writeExclusive(claim, 'OFFLINE_SYNTHETIC_ONLY\n', openFile);
      pending = join(target, `${runId}.pending`);
      final = join(target, `${runId}.committed`);
      await (io.mkdir ?? mkdir)(pending);
      pendingOwned = true;
      try { await lstat(final); return { state: 'FAILED' }; }
      catch (error) { if (error.code !== 'ENOENT') throw error; }
      const startedUtc = new Date().toISOString();
      const sent = exact(await sender(), ['runId', 'outcome']);
      if (sent.runId !== runId || sent.outcome !== 'SUCCEEDED') return { state: 'FAILED' };
      if (signal?.aborted) return { state: 'INTERRUPTED' };
      const received = exact(await receiver(), ['runId', 'identity', 'project', 'operation', 'lookup', 'exitCode', 'appCleanup', 'outcome']);
      if (received.runId !== runId || received.identity !== expectedIdentity || received.project !== expectedProject ||
          received.operation !== 'listUsers(1)' || received.lookup !== 'SUCCEEDED' || received.exitCode !== 0 ||
          received.appCleanup !== 'SUCCEEDED' || received.outcome !== 'SUCCEEDED') return { state: 'FAILED' };
      if (signal?.aborted) return { state: 'INTERRUPTED' };
      if (typeof cleanup !== 'function') return { state: 'PENDING_CLEANUP' };
      let inspected;
      try { inspected = exact(await cleanup(), ['runId', 'credentialArtifacts', 'verifierProcesses', 'namedPipes', 'runClaim']); }
      catch { return { state: 'PENDING_CLEANUP' }; }
        if (inspected.runId !== runId || inspected.credentialArtifacts !== 'CLEAR' ||
          inspected.verifierProcesses !== 'CLEAR' || inspected.namedPipes !== 'CLEAR' ||
          inspected.runClaim !== 'RETAINED_TOMBSTONE') {
        return { state: 'PENDING_CLEANUP' };
      }
      if (signal?.aborted) return { state: 'INTERRUPTED' };
      const completedUtc = new Date().toISOString();
      if (!isUtc(startedUtc) || !isUtc(completedUtc) || completedUtc < startedUtc) return { state: 'FAILED' };
      const record = {
        state: 'OFFLINE_SYNTHETIC_COMPLETE', runId, launcherSha256: actualHash,
        startedUtc, completedUtc, identity: expectedIdentity, project: expectedProject,
        operation: 'listUsers(1)', lookup: 'SUCCEEDED', nodeExitCode: 0,
        sender: 'SUCCEEDED', receiver: 'SUCCEEDED', appCleanup: 'SUCCEEDED',
        credentialMechanism: 'SYNTHETIC_ONLY', cleanup: inspected,
      };
      const payload = `${JSON.stringify(record)}\n`;
      const envelope = `${JSON.stringify({
        payload: record,
        commit: {
          state: 'COMMITTED', runId,
          payloadSha256: createHash('sha256').update(payload).digest('hex').toUpperCase(),
        },
      })}\n`;
      if (interpretSyntheticRecord(envelope) !== 'COMMITTED') return { state: 'FAILED' };
      const evidenceFile = join(pending, 'evidence.json');
      const handle = await openFile(evidenceFile, 'wx', 0o600);
      try { await handle.writeFile(envelope, 'utf8'); await handle.sync(); } finally { await handle.close(); }
      if (signal?.aborted) return { state: 'INTERRUPTED' };
      await (io.rename ?? rename)(pending, final);
      pendingOwned = false;
      const committed = await recoverSyntheticRun(target, runId);
      if (committed.state !== 'COMMITTED') return { state: 'FAILED' };
      return { state: 'COMMITTED', evidence: final };
    } catch {
      if (final) {
        const recovered = await recoverSyntheticRun(dirname(final), runId);
        if (recovered.state === 'COMMITTED') {
          pendingOwned = false;
          return recovered;
        }
      }
      return { state: signal?.aborted ? 'INTERRUPTED' : 'FAILED' };
    }
  };
  const result = await execute();
  if (pendingOwned) {
    try {
      await (io.rm ?? rm)(pending, { recursive: true, force: false });
      pendingOwned = false;
    } catch {
      return { state: 'PENDING_CLEANUP' };
    }
  }
  return result;
}