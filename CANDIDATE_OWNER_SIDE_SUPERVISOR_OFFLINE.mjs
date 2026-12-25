import { createHash, randomUUID } from 'node:crypto';
import { lstat, mkdir, open, readFile, realpath, readdir, rename, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const supervisorPath = fileURLToPath(import.meta.url);
const expectedProject = 'tarawa-ride-web-test';
const expectedParentIdentity = 'salut\\tebak';
const expectedChildIdentity = 'salut\\trrehearsal';

function exact(input, fields) {
  if (!input || typeof input !== 'object' || Object.getPrototypeOf(input) !== Object.prototype) throw new Error('INVALID');
  const descriptors = Object.getOwnPropertyDescriptors(input);
  if (Reflect.ownKeys(input).length !== fields.length || fields.some((field) =>
    !Object.hasOwn(descriptors, field) || !Object.hasOwn(descriptors[field], 'value'))) throw new Error('INVALID');
  return Object.fromEntries(fields.map((field) => [field, descriptors[field].value]));
}

export function utcTimestamp() {
  return new Date().toISOString();
}

export function createRunId() {
  return randomUUID();
}

function isUtc(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
}

function isRunId(value) {
  return typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value);
}

export function interpretSupervisorRecord(content) {
  try {
    if (typeof content !== 'string' || content.length > 8192) return 'INCOMPLETE';
    const envelope = exact(JSON.parse(content), ['payload', 'commit']);
    if (`${JSON.stringify(envelope)}\n` !== content) return 'INCOMPLETE';
    const record = exact(envelope.payload, [
      'state', 'runId', 'launcherSha256', 'startedUtc', 'completedUtc',
      'parent', 'child', 'cleanup', 'credentialIsolation',
    ]);
    const parent = exact(record.parent, ['identity', 'exitCode', 'verification']);
    const child = exact(record.child, ['identity', 'project', 'operation', 'lookup', 'exitCode', 'verification']);
    const cleanup = exact(record.cleanup, ['credentialArtifacts', 'verifierProcesses', 'namedPipes', 'runClaim']);
    const credentialIsolation = exact(record.credentialIsolation, ['environment', 'ownerArtifacts', 'inheritedHandles']);
    const commit = exact(envelope.commit, ['state', 'runId', 'payloadSha256']);
    if (record.state !== 'OFFLINE_SUPERVISOR_COMPLETE' || !isRunId(record.runId) ||
        typeof record.launcherSha256 !== 'string' || !/^[A-F0-9]{64}$/.test(record.launcherSha256) ||
        !isUtc(record.startedUtc) || !isUtc(record.completedUtc) || record.completedUtc < record.startedUtc ||
        parent.identity !== expectedParentIdentity || parent.exitCode !== 0 || parent.verification !== 'INDEPENDENT_PASS' ||
        child.identity !== expectedChildIdentity || child.project !== expectedProject || child.operation !== 'listUsers(1)' ||
        child.lookup !== 'SUCCEEDED' || child.exitCode !== 0 || child.verification !== 'INDEPENDENT_PASS' ||
        credentialIsolation.environment !== 'CLEAR' || credentialIsolation.ownerArtifacts !== 'DENIED' ||
        credentialIsolation.inheritedHandles !== 'NONE' ||
        cleanup.credentialArtifacts !== 'CLEAR' || cleanup.verifierProcesses !== 'CLEAR' ||
        cleanup.namedPipes !== 'CLEAR' || cleanup.runClaim !== 'RETAINED_TOMBSTONE' ||
        commit.state !== 'COMMITTED' || commit.runId !== record.runId ||
        typeof commit.payloadSha256 !== 'string' || !/^[A-F0-9]{64}$/.test(commit.payloadSha256) ||
        createHash('sha256').update(`${JSON.stringify(record)}\n`).digest('hex').toUpperCase() !== commit.payloadSha256) {
      return 'INCOMPLETE';
    }
    return 'COMMITTED';
  } catch {
    return 'INCOMPLETE';
  }
}

export async function recoverSupervisorRun(directory, runId) {
  if (!isRunId(runId)) return { state: 'INCOMPLETE' };
  const final = join(directory, `${runId}.committed`);
  try {
    const stat = await lstat(final);
    if (!stat.isDirectory() || stat.isSymbolicLink()) return { state: 'INCOMPLETE' };
    const entries = (await readdir(final)).sort();
    if (entries.length !== 1 || entries[0] !== 'evidence.json') return { state: 'INCOMPLETE' };
    const evidencePath = join(final, 'evidence.json');
    const evidenceStat = await lstat(evidencePath);
    if (!evidenceStat.isFile() || evidenceStat.isSymbolicLink() || evidenceStat.size > 8192) return { state: 'INCOMPLETE' };
    const content = await readFile(evidencePath, 'utf8');
    if (interpretSupervisorRecord(content) !== 'COMMITTED') return { state: 'INCOMPLETE' };
    if (JSON.parse(content).payload.runId !== runId) return { state: 'INCOMPLETE' };
    return { state: 'COMMITTED', evidence: final };
  } catch {
    return { state: 'INCOMPLETE' };
  }
}

async function writeExclusive(path, contents, openFile) {
  const handle = await openFile(path, 'wx', 0o600);
  try {
    await handle.writeFile(contents, 'utf8');
    await handle.sync();
  } finally {
    await handle.close();
  }
}

export async function runOfflineSupervisor({
  directory,
  runId = createRunId(),
  expectedHash,
  verifyEvidenceDirectory,
  verifyParent,
  verifyChild,
  verifyCredentialIsolation,
  verifyCleanup,
  signal,
  io = {},
}) {
  let pending;
  let pendingOwned = false;
  let final;
  const execute = async () => {
    try {
      if (signal?.aborted) return { state: 'INTERRUPTED' };
      if (!isRunId(runId) || typeof expectedHash !== 'string' || !/^[A-F0-9]{64}$/.test(expectedHash)) {
        return { state: 'INCOMPLETE' };
      }
      const actualHash = createHash('sha256').update(await readFile(supervisorPath)).digest('hex').toUpperCase();
      if (actualHash !== expectedHash) return { state: 'FAILED' };
      const parent = await realpath(tmpdir());
      const target = await realpath(directory);
      const rel = relative(parent, target);
      if (!rel || rel.startsWith(`..${sep}`) || rel === '..' || dirname(rel) !== '.' ||
          !basename(target).startsWith('tarawa-offline-supervisor-')) return { state: 'FAILED' };
      if (typeof verifyEvidenceDirectory !== 'function') return { state: 'UNAUTHORIZED' };
      const dirVerification = exact(await verifyEvidenceDirectory(target), [
        'ntfsAclVerified', 'ordinaryDirectory', 'reparsePoint', 'ownerOnlyWrite', 'unprivilegedDenied',
      ]);
      if (dirVerification.ntfsAclVerified !== true || dirVerification.ordinaryDirectory !== true ||
          dirVerification.reparsePoint !== false || dirVerification.ownerOnlyWrite !== true ||
          dirVerification.unprivilegedDenied !== true) return { state: 'UNAUTHORIZED' };

      const openFile = io.open ?? open;
      const claim = join(target, `${runId}.claim`);
      await writeExclusive(claim, 'OFFLINE_SUPERVISOR_ONLY\n', openFile);
      pending = join(target, `${runId}.pending`);
      final = join(target, `${runId}.committed`);
      await (io.mkdir ?? mkdir)(pending);
      pendingOwned = true;
      try { await lstat(final); return { state: 'FAILED' }; }
      catch (error) { if (error.code !== 'ENOENT') throw error; }

      const startedUtc = utcTimestamp();
      if (typeof verifyParent !== 'function') return { state: 'FAILED' };
      const parentResult = exact(await verifyParent(), ['identity', 'exitCode', 'verification']);
      if (parentResult.identity !== expectedParentIdentity || parentResult.exitCode !== 0 ||
          parentResult.verification !== 'INDEPENDENT_PASS') return { state: 'FAILED' };
      if (signal?.aborted) return { state: 'INTERRUPTED' };
      if (typeof verifyChild !== 'function') return { state: 'FAILED' };
      const childResult = exact(await verifyChild(), [
        'identity', 'project', 'operation', 'lookup', 'exitCode', 'verification',
      ]);
      if (childResult.identity !== expectedChildIdentity || childResult.project !== expectedProject ||
          childResult.operation !== 'listUsers(1)' || childResult.lookup !== 'SUCCEEDED' ||
          childResult.exitCode !== 0 || childResult.verification !== 'INDEPENDENT_PASS') return { state: 'FAILED' };
      if (signal?.aborted) return { state: 'INTERRUPTED' };
      if (typeof verifyCredentialIsolation !== 'function') return { state: 'PENDING_CLEANUP' };
      let credentialIsolation;
      try {
        credentialIsolation = exact(await verifyCredentialIsolation(), ['environment', 'ownerArtifacts', 'inheritedHandles']);
      } catch {
        return { state: 'PENDING_CLEANUP' };
      }
      if (credentialIsolation.environment !== 'CLEAR' || credentialIsolation.ownerArtifacts !== 'DENIED' ||
          credentialIsolation.inheritedHandles !== 'NONE') return { state: 'PENDING_CLEANUP' };
      if (typeof verifyCleanup !== 'function') return { state: 'PENDING_CLEANUP' };
      let cleanup;
      try {
        cleanup = exact(await verifyCleanup(), ['credentialArtifacts', 'verifierProcesses', 'namedPipes', 'runClaim']);
      } catch {
        return { state: 'PENDING_CLEANUP' };
      }
      if (cleanup.credentialArtifacts !== 'CLEAR' || cleanup.verifierProcesses !== 'CLEAR' ||
          cleanup.namedPipes !== 'CLEAR' || cleanup.runClaim !== 'RETAINED_TOMBSTONE') {
        return { state: 'PENDING_CLEANUP' };
      }
      if (signal?.aborted) return { state: 'INTERRUPTED' };

      const completedUtc = utcTimestamp();
      if (completedUtc < startedUtc) return { state: 'FAILED' };
      const record = {
        state: 'OFFLINE_SUPERVISOR_COMPLETE',
        runId,
        launcherSha256: actualHash,
        startedUtc,
        completedUtc,
        parent: parentResult,
        child: childResult,
        cleanup,
        credentialIsolation,
      };
      const payload = `${JSON.stringify(record)}\n`;
      const envelope = `${JSON.stringify({
        payload: record,
        commit: {
          state: 'COMMITTED',
          runId,
          payloadSha256: createHash('sha256').update(payload).digest('hex').toUpperCase(),
        },
      })}\n`;
      if (interpretSupervisorRecord(envelope) !== 'COMMITTED') return { state: 'FAILED' };
      const evidenceFile = join(pending, 'evidence.json');
      const handle = await openFile(evidenceFile, 'wx', 0o600);
      try {
        await handle.writeFile(envelope, 'utf8');
        await handle.sync();
      } finally {
        await handle.close();
      }
      if (signal?.aborted) return { state: 'INTERRUPTED' };
      await (io.rename ?? rename)(pending, final);
      pendingOwned = false;
      const committed = await recoverSupervisorRun(target, runId);
      if (committed.state !== 'COMMITTED') return { state: 'FAILED' };
      return { state: 'COMMITTED', evidence: final, runId, startedUtc, completedUtc };
    } catch {
      if (final) {
        const recovered = await recoverSupervisorRun(dirname(final), runId);
        if (recovered.state === 'COMMITTED') return recovered;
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
