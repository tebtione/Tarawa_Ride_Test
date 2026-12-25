import { link, open, readFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';

const metadataFields = ['runId', 'launcherSha256', 'startedUtc', 'completedUtc'];
const receiverFields = ['identity', 'project', 'operation', 'lookup', 'exitCode', 'appCleanup', 'outcome'];
const cleanupFields = ['artifacts', 'processes', 'pipes'];

function exactValues(value, fields) {
  if (!value || typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype) throw new Error('BLOCKED');
  const keys = Reflect.ownKeys(value);
  const descriptors = Object.getOwnPropertyDescriptors(value);
  if (keys.length !== fields.length || fields.some((field) => !Object.hasOwn(descriptors, field) ||
      !Object.hasOwn(descriptors[field], 'value'))) throw new Error('BLOCKED');
  return Object.fromEntries(fields.map((field) => [field, descriptors[field].value]));
}

function utc(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
}

function assemble(metadataInput, senderInput, receiverInput, cleanupInput) {
  const metadata = exactValues(metadataInput, metadataFields);
  const sender = exactValues(senderInput, ['outcome']);
  const receiver = exactValues(receiverInput, receiverFields);
  const cleanup = exactValues(cleanupInput, cleanupFields);
  if (typeof metadata.runId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(metadata.runId) ||
      typeof metadata.launcherSha256 !== 'string' || !/^[A-F0-9]{64}$/.test(metadata.launcherSha256) ||
      !utc(metadata.startedUtc) || !utc(metadata.completedUtc) || metadata.startedUtc > metadata.completedUtc ||
      sender.outcome !== 'PASS' || receiver.outcome !== 'PASS' || receiver.identity !== 'salut\\trrehearsal' ||
      receiver.project !== 'tarawa-ride-web-test' || receiver.operation !== 'listUsers(1)' ||
      receiver.lookup !== 'SUCCEEDED' || receiver.exitCode !== 0 || receiver.appCleanup !== 'SUCCEEDED' ||
      cleanup.artifacts !== 'CLEAR' || cleanup.processes !== 'CLEAR' || cleanup.pipes !== 'CLEAR') throw new Error('BLOCKED');
  return {
    mode: 'OFFLINE_SYNTHETIC_ONLY', ...metadata,
    identity: receiver.identity, project: receiver.project, operation: receiver.operation,
    lookup: receiver.lookup, nodeExitCode: receiver.exitCode, senderOutcome: sender.outcome,
    receiverOutcome: receiver.outcome, appCleanup: receiver.appCleanup,
    credentialMechanism: 'SHORT_LIVED_IMPERSONATION', cleanup,
  };
}

export async function runOfflineEvidence({ directory, metadata, sender, receiver, cleanup, signal, io = {} }) {
  let temporary;
  let created = false;
  let handle;
  try {
    if (signal?.aborted) throw new Error('BLOCKED');
    const record = assemble(metadata, await sender(), await receiver(), await cleanup());
    if (signal?.aborted) throw new Error('BLOCKED');
    const serialized = `${JSON.stringify(record)}\n`;
    temporary = join(directory, `${record.runId}.tmp`);
    const destination = join(directory, `${record.runId}.json`);
    handle = await (io.open ?? open)(temporary, 'wx', 0o600);
    created = true;
    await handle.writeFile(serialized, 'utf8');
    await handle.sync();
    await handle.close();
    handle = undefined;
    if (signal?.aborted) throw new Error('BLOCKED');
    await (io.link ?? link)(temporary, destination);
    if (signal?.aborted || await readFile(destination, 'utf8') !== serialized) throw new Error('BLOCKED');
    await (io.unlink ?? unlink)(temporary);
    created = false;
    if (signal?.aborted) throw new Error('BLOCKED');
    return { status: 'PASS', evidence: destination };
  } catch {
    return { status: 'BLOCKED' };
  } finally {
    if (handle) { try { await handle.close(); } catch {} }
    if (created) { try { await unlink(temporary); } catch {} }
  }
}