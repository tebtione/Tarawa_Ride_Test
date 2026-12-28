import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const lockPrefix = '.tarawa-offline-stage-lock-';
const ownerFileName = 'owner.json';

function normalizeDestination(destination) {
  if (typeof destination !== 'string' || destination.trim() === '') {
    throw new TypeError('Staging lock destinations must be non-empty paths.');
  }
  if (destination.split(/[\\/]+/).includes('..')) {
    throw new Error(`Staging lock destination contains a traversal segment: ${destination}`);
  }
  const resolved = path.resolve(destination);
  const name = path.basename(resolved);
  if (!name || name === '.' || name === '..') {
    throw new Error(`Staging lock destination must name a filesystem entry: ${destination}`);
  }
  return { name, parent: path.dirname(resolved) };
}

function fileIdentity(fileStat) {
  return { device: String(fileStat.dev), inode: String(fileStat.ino) };
}

function sameFileIdentity(fileStat, identity) {
  return Boolean(identity) &&
    String(fileStat.dev) === identity.device &&
    String(fileStat.ino) === identity.inode;
}

async function getLockInfo(destination) {
  const requested = normalizeDestination(destination);
  const parentStat = await fs.stat(requested.parent);
  if (!parentStat.isDirectory()) {
    throw new Error(`Staging destination parent is not a directory: ${requested.parent}`);
  }
  const realExistingParent = await fs.realpath(requested.parent);
  const canonicalParent = realExistingParent;
  const canonicalDestination = path.join(canonicalParent, requested.name);
  const existingDestination = await fs.lstat(canonicalDestination).catch((error) => {
    if (error.code === 'ENOENT') {
      return null;
    }
    throw error;
  });
  if (existingDestination?.isSymbolicLink()) {
    throw new Error(`Staging destination must not be a symlink, junction, or reparse point: ${canonicalDestination}`);
  }

  const canonicalKey = process.platform === 'win32'
    ? canonicalDestination.toLowerCase()
    : canonicalDestination;
  const digest = createHash('sha256').update(canonicalKey).digest('hex');
  const lockPath = path.join(realExistingParent, `${lockPrefix}${digest}.lock`);

  return {
    canonicalDestination,
    canonicalKey,
    lockPath,
  };
}

export async function canonicalizeStagingDestination(destination) {
  const info = await getLockInfo(destination);
  return info.canonicalDestination;
}

function lockStateError(message, lockPath, code, cause) {
  const error = new Error(`${message} Lock path: ${lockPath}. Do not remove or replace an uncertain lock; inspect its owner metadata and process state before recovery.`, { cause });
  error.code = code;
  error.lockPath = lockPath;
  return error;
}

async function readVerifiedOwner(lease) {
  const lockStat = await fs.lstat(lease.lockPath).catch((cause) => {
    throw lockStateError('Staging lock disappeared or cannot be inspected.', lease.lockPath, 'ERR_OFFLINE_STAGING_LOCK_LOST', cause);
  });
  if (
    !lockStat.isDirectory() ||
    lockStat.isSymbolicLink() ||
    !sameFileIdentity(lockStat, lease.lockIdentity)
  ) {
    throw lockStateError('Staging lock path is not the acquired directory.', lease.lockPath, 'ERR_OFFLINE_STAGING_LOCK_REPLACED');
  }

  const ownerPath = path.join(lease.lockPath, ownerFileName);
  const ownerStat = await fs.lstat(ownerPath).catch((cause) => {
    throw lockStateError('Staging lock owner metadata is missing or inaccessible.', lease.lockPath, 'ERR_OFFLINE_STAGING_LOCK_AMBIGUOUS', cause);
  });
  if (
    !ownerStat.isFile() ||
    ownerStat.isSymbolicLink() ||
    !sameFileIdentity(ownerStat, lease.ownerIdentity)
  ) {
    throw lockStateError('Staging lock owner metadata is not a regular file.', lease.lockPath, 'ERR_OFFLINE_STAGING_LOCK_AMBIGUOUS');
  }

  let owner;
  try {
    owner = JSON.parse(await fs.readFile(ownerPath, 'utf8'));
  } catch (cause) {
    throw lockStateError('Staging lock owner metadata is malformed or unreadable.', lease.lockPath, 'ERR_OFFLINE_STAGING_LOCK_AMBIGUOUS', cause);
  }
  if (
    owner === null ||
    typeof owner !== 'object' ||
    owner.version !== 1 ||
    owner.runId !== lease.runId ||
    owner.token !== lease.token ||
    owner.destinationKey !== lease.destinationKey
  ) {
    throw lockStateError('Staging lock ownership could not be verified.', lease.lockPath, 'ERR_OFFLINE_STAGING_LOCK_OWNERSHIP');
  }
  return owner;
}

async function acquireOne(info, runId) {
  try {
    await fs.mkdir(info.lockPath, { mode: 0o700 });
  } catch (cause) {
    if (cause.code === 'EEXIST') {
      throw lockStateError('Another staging owner holds this destination, or its lock state is ambiguous.', info.lockPath, 'ERR_OFFLINE_STAGING_LOCKED', cause);
    }
    throw cause;
  }

  const lockStat = await fs.lstat(info.lockPath);
  if (!lockStat.isDirectory() || lockStat.isSymbolicLink()) {
    throw lockStateError('Newly created staging lock is not an ordinary directory.', info.lockPath, 'ERR_OFFLINE_STAGING_LOCK_INITIALIZATION');
  }
  const lease = {
    canonicalDestination: info.canonicalDestination,
    destinationKey: info.canonicalKey,
    lockPath: info.lockPath,
    lockIdentity: fileIdentity(lockStat),
    runId,
    token: randomUUID(),
    released: false,
  };
  const owner = {
    version: 1,
    runId,
    token: lease.token,
    destination: lease.canonicalDestination,
    destinationKey: lease.destinationKey,
    processId: process.pid,
    host: os.hostname(),
    executable: process.execPath,
    startedAt: new Date().toISOString(),
  };
  let ownerHandle;
  try {
    ownerHandle = await fs.open(path.join(lease.lockPath, ownerFileName), 'wx', 0o600);
    lease.ownerIdentity = fileIdentity(await ownerHandle.stat());
    await ownerHandle.writeFile(`${JSON.stringify(owner)}\n`, 'utf8');
    await ownerHandle.sync();
  } catch (cause) {
    throw lockStateError('Exclusive lock was created, but owner metadata could not be committed; the lock is left intact for inspection.', lease.lockPath, 'ERR_OFFLINE_STAGING_LOCK_INITIALIZATION', cause);
  } finally {
    await ownerHandle?.close();
  }

  return lease;
}

export async function getStagingLockPath(destination) {
  return (await getLockInfo(destination)).lockPath;
}

export async function acquireStagingLocks(destinations, { runId = randomUUID() } = {}) {
  if (!Array.isArray(destinations) || destinations.length === 0) {
    throw new TypeError('At least one staging destination is required.');
  }
  const infos = await Promise.all(destinations.map(getLockInfo));
  const uniqueInfos = [...new Map(infos.map((info) => [
    process.platform === 'win32' ? info.lockPath.toLowerCase() : info.lockPath,
    info,
  ])).values()]
    .sort((left, right) => left.canonicalKey.localeCompare(right.canonicalKey));
  const leases = [];

  try {
    for (const info of uniqueInfos) {
      leases.push(await acquireOne(info, runId));
    }
  } catch (cause) {
    const releaseErrors = [];
    for (const lease of leases.reverse()) {
      try {
        await releaseLease(lease);
      } catch (error) {
        releaseErrors.push(error);
      }
    }
    if (releaseErrors.length > 0) {
      throw new AggregateError([cause, ...releaseErrors], 'Staging lock acquisition failed and previously acquired locks could not all be released.');
    }
    throw cause;
  }

  return {
    runId,
    lockPaths: leases.map((lease) => lease.lockPath),
    async verifyOwnership() {
      for (const lease of leases) {
        await readVerifiedOwner(lease);
      }
    },
    async release() {
      const releaseErrors = [];
      for (const lease of [...leases].reverse()) {
        try {
          await releaseLease(lease);
        } catch (error) {
          releaseErrors.push(error);
        }
      }
      if (releaseErrors.length > 0) {
        throw new AggregateError(releaseErrors, 'One or more staging locks could not be safely released.');
      }
    },
  };
}

async function releaseLease(lease) {
  if (lease.released) {
    return;
  }
  await readVerifiedOwner(lease);
  const ownerPath = path.join(lease.lockPath, ownerFileName);
  await fs.unlink(ownerPath);
  try {
    await fs.rmdir(lease.lockPath);
  } catch (cause) {
    throw lockStateError('Verified owner metadata was removed, but the lock directory was not empty or could not be removed.', lease.lockPath, 'ERR_OFFLINE_STAGING_LOCK_RELEASE', cause);
  }
  lease.released = true;
}
