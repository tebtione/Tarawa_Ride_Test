import { createHash } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { appendFile, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { DOMImplementation, DOMParser, XMLSerializer } from '@xmldom/xmldom';

export const SYNTHETIC_PACKAGE = 'com.tarawaride.app.offline';
export const SYNTHETIC_COMPONENT = `${SYNTHETIC_PACKAGE}/.MainActivity`;
export const APPROVED_DEVICE_SERIAL = 'ZD222N3P6S';
const SAFETY_CLEANUP_ACTIONS = new Set(['forceStopSynthetic', 'verifyCleanup', 'verifyIsolation', 'readSyntheticPid']);
const SCRIPT_PATH = fileURLToPath(import.meta.url);
const MAX_INTERACTIVE_MINUTES = 25;
const CLEANUP_RESERVE_MINUTES = 5;
const MAX_WATCHDOG_STALENESS_NS = 2_000_000_000n;

export function createMonotonicSession({
  durationSeconds = MAX_INTERACTIVE_MINUTES * 60,
  startedMonotonicNs = process.hrtime.bigint(),
  startedUtc = new Date(),
} = {}) {
  if (!Number.isInteger(durationSeconds) || durationSeconds < 1 || durationSeconds > MAX_INTERACTIVE_MINUTES * 60) {
    throw new RangeError(`Interactive test duration must be between 1 and ${MAX_INTERACTIVE_MINUTES * 60} seconds.`);
  }
  const start = BigInt(startedMonotonicNs);
  const actionDeadline = start + BigInt(durationSeconds) * 1_000_000_000n;
  const hardDeadline = start + BigInt(durationSeconds + CLEANUP_RESERVE_MINUTES * 60) * 1_000_000_000n;
  const startDate = startedUtc instanceof Date ? startedUtc : new Date(startedUtc);
  return {
    startedUtc: startDate.toISOString(),
    actionDeadlineUtc: new Date(startDate.getTime() + durationSeconds * 1000).toISOString(),
    hardDeadlineUtc: new Date(startDate.getTime() + (durationSeconds + CLEANUP_RESERVE_MINUTES * 60) * 1000).toISOString(),
    startedMonotonicNs: start.toString(),
    actionDeadlineMonotonicNs: actionDeadline.toString(),
    hardDeadlineMonotonicNs: hardDeadline.toString(),
    actionDurationSeconds: durationSeconds,
    cleanupReserveSeconds: CLEANUP_RESERVE_MINUTES * 60,
    liveFirebaseAuthorization: false,
  };
}

export function decideDeviceAction({ nowMonotonicNs, actionDeadlineMonotonicNs, hardDeadlineMonotonicNs, watchdogHealthy, action }) {
  if (action === 'forceStopOriginal' || action === 'uninstall' || action === 'clearAppData') {
    return { allowed: false, cleanupOnly: true, reason: 'ProtectedOperation' };
  }
  const now = BigInt(nowMonotonicNs);
  const actionDeadline = BigInt(actionDeadlineMonotonicNs);
  const hardDeadline = BigInt(hardDeadlineMonotonicNs);
  if (!watchdogHealthy && action !== 'forceStopSynthetic' && action !== 'verifyCleanup' && action !== 'verifyIsolation') {
    return { allowed: false, cleanupOnly: true, reason: 'WatchdogUnavailable' };
  }
  if (now >= hardDeadline && action !== 'forceStopSynthetic' && action !== 'verifyCleanup') {
    return { allowed: false, cleanupOnly: true, reason: 'HardDeadlineExpired' };
  }
  if (now >= actionDeadline && !SAFETY_CLEANUP_ACTIONS.has(action)) {
    return { allowed: false, cleanupOnly: true, reason: 'ActionDeadlineExpired' };
  }
  return { allowed: true, cleanupOnly: now >= actionDeadline, reason: 'Authorized' };
}

export function isWatchdogHeartbeatHealthy({
  nowMonotonicNs,
  heartbeatMonotonicNs,
  expectedInstanceId,
  heartbeatInstanceId,
  maxStalenessNs = MAX_WATCHDOG_STALENESS_NS,
}) {
  if (heartbeatMonotonicNs == null) return false;
  if (expectedInstanceId && heartbeatInstanceId !== expectedInstanceId) return false;
  const age = BigInt(nowMonotonicNs) - BigInt(heartbeatMonotonicNs);
  return age >= 0n && age <= BigInt(maxStalenessNs);
}

export function redactSensitiveText(value) {
  return String(value)
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[REDACTED_EMAIL]')
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [REDACTED]')
    .replace(/((?:id|access|refresh|auth|bearer)?[_-]?(?:token|secret|password|authorization|cookie|api[_-]?key|card(?:number)?|payment(?:token|method)?))([=: ]+)[^\s,;]+/gi, '$1$2[REDACTED]')
    .replace(/\b(?:\d[ -]?){13,19}\b/g, '[REDACTED_CARD]')
    .replace(/(?<!\d)\+?\d[\d ()-]{7,}\d(?!\d)/g, '[REDACTED_NUMBER]');
}

export function sanitizeUiXml(xml) {
  try {
    if (typeof xml !== 'string' || Buffer.byteLength(xml, 'utf8') > 1024 * 1024 || /<!\s*(?:DOCTYPE|ENTITY)\b/i.test(xml)) throw new Error();
    const document = new DOMParser({ onError: () => { throw new Error(); } }).parseFromString(xml, 'application/xml');
    const root = document.documentElement;
    if (!root || root.nodeName !== 'hierarchy' || root.namespaceURI || document.doctype) throw new Error();
    const output = new DOMImplementation().createDocument(null, 'hierarchy', null);
    const allowed = ['checkable', 'checked', 'clickable', 'enabled', 'focusable', 'focused', 'long-clickable', 'password', 'scrollable', 'selected'];
    const pending = [{ input: root, target: output.documentElement, depth: 0 }];
    let count = 0;
    while (pending.length) {
      const { input, target, depth } = pending.pop();
      if (++count > 10000 || depth > 64) throw new Error();
      if (depth > 0) {
        if (input.nodeName !== 'node' || input.namespaceURI) throw new Error();
        for (const name of allowed) {
          const value = input.getAttribute(name);
          if (value === 'true' || value === 'false') target.setAttribute(name, value);
        }
      }
      for (let child = input.lastChild; child; child = child.previousSibling) {
        if (child.nodeType !== 1) continue;
        if (child.nodeName !== 'node' || child.namespaceURI) throw new Error();
        const safeChild = output.createElement('node');
        target.insertBefore(safeChild, target.firstChild);
        pending.push({ input: child, target: safeChild, depth: depth + 1 });
      }
    }
    return new XMLSerializer().serializeToString(output);
  } catch {
    throw new Error('UI XML rejected by the evidence sanitizer.');
  }
}

export function sanitizeAndroidLogLine(line, knownPids) {
  const match = String(line).match(/^\s*\d\d-\d\d\s+\d\d:\d\d:\d\d\.\d+\s+(\d+)\s+\d+\s+[VDIWEF]\s+/);
  if (!match || !knownPids.has(String(match[1]))) return null;
  return redactSensitiveText(line);
}

export function selectSanitizedAndroidLogRecords(lines, knownPids) {
  const records = [];
  const seen = new Set();
  for (const sourceLine of lines) {
    const match = String(sourceLine).match(/^\s*\d\d-\d\d\s+\d\d:\d\d:\d\d\.\d+\s+(\d+)\s+\d+\s+[VDIWEF]\s+/);
    const sanitizedLine = sanitizeAndroidLogLine(sourceLine, knownPids);
    if (!match || !sanitizedLine) continue;
    const key = `${match[1]}:${sourceLine}`;
    if (seen.has(key)) continue;
    seen.add(key);
    records.push({ pid: match[1], sourceLine, sanitizedLine });
  }
  return records;
}

export function parseSyntheticPidOutput(output) {
  return [...new Set(String(output || '').trim().split(/\s+/).filter((value) => /^\d+$/.test(value) && Number(value) > 0))];
}

export function parseAndroidProcessLifecycleLine(line, packageId = SYNTHETIC_PACKAGE) {
  const header = String(line).match(/^\s*\d\d-\d\d\s+\d\d:\d\d:\d\d\.\d+\s+\d+\s+\d+\s+[VDIWEF]\s+ActivityManager:\s+(.*)$/);
  if (!header) return null;
  const message = header[1];
  const isPackageProcess = (name) => name === packageId || name.startsWith(`${packageId}:`);
  const started = message.match(/^Start proc\s+(\d+):([^\s/]+)/);
  if (started) {
    const processName = started[2];
    return {
      type: 'started',
      pid: started[1],
      packageId: processName.split(':')[0],
      processName,
      belongsToPackage: isPackageProcess(processName),
    };
  }
  const diedWithUid = message.match(/^Process\s+(\d+):([^\s/]+)\/[^\s]+\s+\(pid\s+\d+\)\s+has died/);
  if (diedWithUid) {
    return {
      type: 'ended',
      pid: diedWithUid[1],
      packageId: diedWithUid[2].split(':')[0],
      processName: diedWithUid[2],
      belongsToPackage: isPackageProcess(diedWithUid[2]),
    };
  }
  const died = message.match(/^Process\s+([^\s/]+)(?:\/[^\s]+)?\s+\(pid\s+(\d+)\)\s+has died/);
  if (died) {
    return {
      type: 'ended',
      pid: died[2],
      packageId: died[1].split(':')[0],
      processName: died[1],
      belongsToPackage: isPackageProcess(died[1]),
    };
  }
  return null;
}

export class SyntheticProcessIdentityTracker {
  constructor(runId, packageId = SYNTHETIC_PACKAGE) {
    this.runId = runId;
    this.packageId = packageId;
    this.active = new Map();
    this.generations = new Map();
    this.history = [];
  }

  #start(pid, processName = this.packageId, observedBy = 'pidof') {
    const key = String(pid);
    const previous = this.active.get(key);
    if (previous && previous.processName === processName && previous.observedBy === 'pidof' && observedBy === 'activity-manager') {
      previous.observedBy = 'pidof+activity-manager';
      return { type: 'confirmed', identity: previous };
    }
    if (previous) this.#end(key, previous.processName === processName ? 'process-restarted' : 'pid-reused');
    const generation = (this.generations.get(key) || 0) + 1;
    this.generations.set(key, generation);
    const identity = {
      runId: this.runId,
      packageId: this.packageId,
      processName,
      pid: key,
      generation,
      processInstanceId: `${this.runId}:${key}:${generation}`,
      observedBy,
      startedUtc: new Date().toISOString(),
      startedMonotonicNs: process.hrtime.bigint().toString(),
      endedUtc: null,
      endedMonotonicNs: null,
      endedBy: null,
    };
    this.active.set(key, identity);
    this.history.push(identity);
    return { type: 'started', identity };
  }

  #end(pid, endedBy) {
    const key = String(pid);
    const identity = this.active.get(key);
    if (!identity) return null;
    identity.endedUtc = new Date().toISOString();
    identity.endedMonotonicNs = process.hrtime.bigint().toString();
    identity.endedBy = endedBy;
    this.active.delete(key);
    return { type: 'ended', identity };
  }

  observeLogLine(line) {
    const event = parseAndroidProcessLifecycleLine(line, this.packageId);
    if (!event) return null;
    if (!event.belongsToPackage) return this.#end(event.pid, 'pid-reused-by-unrelated-package');
    if (event.type === 'started') return this.#start(event.pid, event.processName, 'activity-manager');
    return this.#end(event.pid, 'activity-manager-death');
  }

  observePidSnapshot(output) {
    const pids = parseSyntheticPidOutput(output);
    const next = new Set(pids);
    const events = [];
    for (const pid of this.active.keys()) {
      if (!next.has(pid)) {
        const ended = this.#end(pid, 'pidof-snapshot');
        if (ended) events.push(ended);
      }
    }
    for (const pid of pids) {
      if (!this.active.has(pid)) events.push(this.#start(pid, this.packageId, 'pidof'));
    }
    return events;
  }

  get(pid) {
    return this.active.get(String(pid)) || null;
  }

  currentPids() {
    return [...this.active.keys()];
  }
}

function atomicJsonWrite(filePath, value) {
  const temporaryPath = `${filePath}.${process.pid}.tmp`;
  return writeFile(temporaryPath, `${JSON.stringify(value, null, 2)}\n`, { flag: 'w' })
    .then(() => rename(temporaryPath, filePath));
}

function watchdogArtifactPaths(directory, sessionId) {
  return {
    heartbeat: resolve(directory, `watchdog-heartbeat-${sessionId}.json`),
    ready: resolve(directory, `watchdog-ready-${sessionId}.json`),
    state: resolve(directory, `watchdog-state-${sessionId}.json`),
    events: resolve(directory, `watchdog-events-${sessionId}.jsonl`),
    supervisorEvents: resolve(directory, `supervisor-events-${sessionId}.jsonl`),
    processIdentities: resolve(directory, `process-identities-${sessionId}.jsonl`),
    logCapture: resolve(directory, `logcat-synthetic-pid-sanitized-${sessionId}.jsonl`),
    finish: resolve(directory, `supervisor-finish-${sessionId}.json`),
    stopRequest: resolve(directory, `watchdog-stop-${sessionId}.request`),
  };
}

function makeWatchdogEvidence(session, event, details = {}) {
  return {
    schemaVersion: 1,
    event,
    runId: session.sessionId,
    sessionId: session.sessionId,
    watchdogPid: process.pid,
    deviceIdentity: session.deviceIdentity || { serial: session.serial, verified: false },
    packageId: session.packageId,
    processIdentity: {
      supervisor: session.supervisorIdentity || { pid: session.supervisorPid ?? null, runId: session.sessionId },
      watchdog: {
        pid: process.pid,
        runId: session.sessionId,
        instanceId: session.watchdogInstanceId || null,
        startedMonotonicNs: session.watchdogStartedMonotonicNs || null,
      },
      applicationProcesses: session.applicationProcesses || [],
    },
    monotonicDeadlines: {
      startedMonotonicNs: session.startedMonotonicNs,
      actionDeadlineMonotonicNs: session.actionDeadlineMonotonicNs,
      hardDeadlineMonotonicNs: session.hardDeadlineMonotonicNs,
    },
    recordedUtc: new Date().toISOString(),
    recordedMonotonicNs: process.hrtime.bigint().toString(),
    ...details,
  };
}

function makeSupervisorEvidence(session, event, details = {}) {
  return {
    schemaVersion: 1,
    event,
    runId: session.sessionId,
    sessionId: session.sessionId,
    deviceIdentity: session.deviceIdentity || { serial: session.serial, verified: false },
    packageId: session.packageId,
    processIdentity: {
      supervisor: session.supervisorIdentity || { pid: session.supervisorPid ?? null, runId: session.sessionId },
      watchdog: { pid: session.watchdogPid ?? null, runId: session.sessionId },
      applicationProcesses: session.applicationProcesses || [],
    },
    monotonicDeadlines: {
      startedMonotonicNs: session.startedMonotonicNs,
      actionDeadlineMonotonicNs: session.actionDeadlineMonotonicNs,
      hardDeadlineMonotonicNs: session.hardDeadlineMonotonicNs,
    },
    recordedUtc: new Date().toISOString(),
    recordedMonotonicNs: process.hrtime.bigint().toString(),
    ...details,
  };
}

export function classifyCleanupEvidence(state, runId) {
  if (
    !state ||
    state.runId !== runId ||
    state.packageId !== SYNTHETIC_PACKAGE ||
    state.deviceIdentity?.verified !== true ||
    !state.deviceIdentity.serial
  ) return 'INCONCLUSIVE';
  if (state.cleanupFinalOutcome === 'FAIL') return 'FAIL';
  if (
    state.cleanupFinalOutcome === 'PASS' &&
    state.cleanupVerified === true &&
    state.applicationProcessAbsent === true &&
    state.completionUtc &&
    state.completionMonotonicNs
  ) return 'PASS';
  return 'INCONCLUSIVE';
}

export function verifyAdbDeviceIdentity({ expectedSerial, adbSerial, model, buildFingerprint }) {
  const verifiedSerial = String(adbSerial || '').trim();
  const verifiedModel = String(model || '').trim();
  const verifiedFingerprint = String(buildFingerprint || '').trim();
  if (!expectedSerial || verifiedSerial !== expectedSerial) throw new Error('Connected device serial does not match the approved device.');
  if (!verifiedModel || !verifiedFingerprint) throw new Error('Connected device model/build identity is incomplete.');
  return {
    verified: true,
    serial: verifiedSerial,
    model: verifiedModel,
    buildFingerprint: verifiedFingerprint,
    verifiedUtc: new Date().toISOString(),
    verifiedMonotonicNs: process.hrtime.bigint().toString(),
  };
}

function queryAdbIdentityValue(adbPath, serial, args) {
  const result = spawnSync(adbPath, ['-s', serial, ...args], {
    encoding: 'utf8',
    timeout: 5_000,
    windowsHide: true,
  });
  if (result.error || result.status !== 0) {
    const reason = redactSensitiveText(String(result.stderr || result.error?.message || 'ADB identity command failed').trim());
    throw new Error(`Read-only device identity check failed: ${reason}`);
  }
  return String(result.stdout || '').trim();
}

function readVerifiedAdbDeviceIdentity(adbPath, serial) {
  return verifyAdbDeviceIdentity({
    expectedSerial: serial,
    adbSerial: queryAdbIdentityValue(adbPath, serial, ['get-serialno']),
    model: queryAdbIdentityValue(adbPath, serial, ['shell', 'getprop', 'ro.product.model']),
    buildFingerprint: queryAdbIdentityValue(adbPath, serial, ['shell', 'getprop', 'ro.build.fingerprint']),
  });
}

async function readJson(filePath) {
  return JSON.parse(await readFile(filePath, 'utf8'));
}

function childAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function sleep(ms) {
  return delay(ms);
}

async function forceStopSynthetic(session, reason) {
  const attemptStartedUtc = new Date().toISOString();
  const attemptStartedMonotonicNs = process.hrtime.bigint().toString();
  const action = ['-s', session.serial, 'shell', 'am', 'force-stop', SYNTHETIC_PACKAGE];
  let exitCode = Number.isInteger(session.mockCleanupExitCode) ? session.mockCleanupExitCode : 0;
  let output = 'MOCK_FORCE_STOP';
  if (!session.mockRunner) {
    const result = spawnSync(session.adbPath, action, { encoding: 'utf8', timeout: 20_000, windowsHide: true });
    exitCode = result.status ?? 1;
    output = `${result.stdout || ''}${result.stderr || ''}`.slice(0, 1000);
  }
  return {
    attemptNumber: Number(session.cleanupAttemptNumber || 1),
    action: 'forceStopSynthetic',
    package: SYNTHETIC_PACKAGE,
    reason,
    attemptStartedUtc,
    attemptStartedMonotonicNs,
    result: exitCode === 0 ? 'SUCCESS' : 'FAILED',
    exitCode,
    attemptCompletedUtc: new Date().toISOString(),
    attemptCompletedMonotonicNs: process.hrtime.bigint().toString(),
    sanitizedOutput: redactSensitiveText(output).replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').slice(0, 500),
    timedOut: reason === 'ActionDeadlineExpired' || reason === 'HardDeadlineExpired',
    succeeded: exitCode === 0,
  };
}

function verifySyntheticProcessAbsent(session) {
  if (session.mockRunner) {
    const absent = session.mockCleanupVerification !== false;
    return { checked: true, processAbsent: absent, exitCode: absent ? 1 : 0, checkedUtc: new Date().toISOString(), checkedMonotonicNs: process.hrtime.bigint().toString() };
  }
  const result = spawnSync(session.adbPath, ['-s', session.serial, 'shell', 'pidof', SYNTHETIC_PACKAGE], {
    encoding: 'utf8',
    timeout: 5_000,
    windowsHide: true,
  });
  const output = String(result.stdout || '').trim();
  const checked = !result.error && (result.status === 0 || result.status === 1);
  return {
    checked,
    processAbsent: checked && output === '',
    exitCode: result.status ?? 1,
    sanitizedOutput: output.slice(0, 200),
    error: result.error?.message || null,
    checkedUtc: new Date().toISOString(),
    checkedMonotonicNs: process.hrtime.bigint().toString(),
  };
}

function readSyntheticProcessIdentity(session, attemptNumber) {
  const observedUtc = new Date().toISOString();
  const observedMonotonicNs = process.hrtime.bigint().toString();
  if (session.mockRunner) {
    const pids = parseSyntheticPidOutput(session.mockCleanupPids ?? '42000');
    return {
      checked: true,
      pids,
      observedUtc,
      observedMonotonicNs,
      identities: pids.map((pid) => ({
        runId: session.sessionId,
        packageId: SYNTHETIC_PACKAGE,
        processName: SYNTHETIC_PACKAGE,
        pid,
        generation: attemptNumber,
        processInstanceId: `${session.sessionId}:${pid}:cleanup-${attemptNumber}`,
        observedBy: 'watchdog-pidof-before-cleanup',
        observedUtc,
        observedMonotonicNs,
      })),
    };
  }
  const result = spawnSync(session.adbPath, ['-s', session.serial, 'shell', 'pidof', SYNTHETIC_PACKAGE], {
    encoding: 'utf8',
    timeout: 5_000,
    windowsHide: true,
  });
  const checked = !result.error && (result.status === 0 || result.status === 1);
  const pids = checked ? parseSyntheticPidOutput(result.stdout) : [];
  return {
    checked,
    pids,
    observedUtc,
    observedMonotonicNs,
    identities: pids.map((pid) => ({
      runId: session.sessionId,
      packageId: SYNTHETIC_PACKAGE,
      processName: SYNTHETIC_PACKAGE,
      pid,
      generation: attemptNumber,
      processInstanceId: `${session.sessionId}:${pid}:cleanup-${attemptNumber}`,
      observedBy: 'watchdog-pidof-before-cleanup',
      observedUtc,
      observedMonotonicNs,
    })),
    exitCode: result.status ?? 1,
    error: result.error?.message || null,
  };
}

async function runWatchdog(sessionPath) {
  const session = await readJson(sessionPath);
  if (
    session.packageId !== SYNTHETIC_PACKAGE ||
    session.liveFirebaseAuthorization !== false ||
    session.deviceIdentity?.verified !== true ||
    session.deviceIdentity.serial !== session.serial ||
    session.deviceIdentity.model === '' ||
    session.deviceIdentity.buildFingerprint === ''
  ) {
    throw new Error('Watchdog refused an unapproved package or live authorization state.');
  }
  const directory = dirname(sessionPath);
  const paths = watchdogArtifactPaths(directory, session.sessionId);
  session.cleanupAttemptNumber = 0;
  session.watchdogInstanceId = cryptoRandomSessionId();
  session.watchdogStartedMonotonicNs = process.hrtime.bigint().toString();
  const writeHeartbeat = () => atomicJsonWrite(heartbeatPath, makeWatchdogEvidence(session, 'watchdog-heartbeat', {
    watchdogPid: process.pid,
    watchdogInstanceId: session.watchdogInstanceId,
    heartbeatMonotonicNs: process.hrtime.bigint().toString(),
    heartbeatUtc: new Date().toISOString(),
    status: state?.status || 'STARTING',
    cleanupAttempts: state?.cleanupAttempts || [],
    cleanupFinalOutcome: state?.cleanupFinalOutcome || 'NOT_STARTED',
    cleanupVerified: state?.cleanupVerified === true,
    applicationProcessAbsent: state?.applicationProcessAbsent === true,
    completionUtc: state?.completionUtc || null,
    completionMonotonicNs: state?.completionMonotonicNs || null,
  }));
  const heartbeatPath = paths.heartbeat;
  const stopRequestPath = paths.stopRequest;
  let state = makeWatchdogEvidence(session, 'watchdog-started', {
    status: 'RUNNING',
    cleanupAttempts: [],
    cleanupFinalOutcome: 'NOT_STARTED',
    cleanupVerified: false,
    applicationProcessAbsent: false,
    completionUtc: null,
    completionMonotonicNs: null,
  });
  const writeState = async (event) => {
    const processIdentity = state.processIdentity;
    state = { ...state, ...makeWatchdogEvidence(session, event), processIdentity, event };
    await atomicJsonWrite(paths.state, state);
    await appendFile(paths.events, `${JSON.stringify(state)}\n`);
  };
  await writeHeartbeat();
  await atomicJsonWrite(paths.state, state);
  await appendFile(paths.events, `${JSON.stringify(state)}\n`);
  await atomicJsonWrite(paths.ready, makeWatchdogEvidence(session, 'watchdog-ready', {
    status: 'READY',
    watchdogInstanceId: session.watchdogInstanceId,
    watchdogStartedMonotonicNs: session.watchdogStartedMonotonicNs,
  }));

  let actionDeadlineStopComplete = false;
  while (true) {
    const now = process.hrtime.bigint();
    const stopRequested = await readFile(stopRequestPath, 'utf8').then(() => true, () => false);
    const actionExpired = now >= BigInt(session.actionDeadlineMonotonicNs);
    const hardExpired = now >= BigInt(session.hardDeadlineMonotonicNs);
    if (hardExpired && !state.cleanupVerified) {
      state = {
        ...state,
        status: 'CLEANUP_FAILED',
        cleanupFinalOutcome: 'FAIL',
        actionDeadlineReached: actionExpired,
        hardDeadlineReached: true,
        completionUtc: new Date().toISOString(),
        completionMonotonicNs: process.hrtime.bigint().toString(),
      };
      await writeState('cleanup-deadline-failed');
      break;
    }
    if (hardExpired && state.cleanupVerified) {
      state = {
        ...state,
        status: 'HARD_DEADLINE_CLEANED',
        cleanupFinalOutcome: 'PASS',
        hardDeadlineReached: true,
        completionUtc: new Date().toISOString(),
        completionMonotonicNs: process.hrtime.bigint().toString(),
      };
      await writeState('watchdog-hard-deadline-cleaned');
      break;
    }
    if (stopRequested && state.cleanupVerified) {
      state = {
        ...state,
        status: 'CLEANED',
        cleanupFinalOutcome: 'PASS',
        completionUtc: new Date().toISOString(),
        completionMonotonicNs: process.hrtime.bigint().toString(),
      };
      await writeState('cleanup-completed');
      break;
    }
    const cleanupRequired = stopRequested || (actionExpired && !actionDeadlineStopComplete);
    if (cleanupRequired) {
      const reason = stopRequested ? 'AuthorizedCleanup' : 'ActionDeadlineExpired';
      session.cleanupAttemptNumber += 1;
      const processSnapshot = readSyntheticProcessIdentity(session, session.cleanupAttemptNumber);
      const attempt = await forceStopSynthetic(session, reason);
      attempt.applicationProcessesBeforeStop = processSnapshot;
      const verification = attempt.succeeded ? verifySyntheticProcessAbsent(session) : {
        checked: false,
        processAbsent: false,
        checkedUtc: new Date().toISOString(),
        checkedMonotonicNs: process.hrtime.bigint().toString(),
      };
      attempt.verification = verification;
      attempt.cleanupVerified = attempt.succeeded && verification.checked && verification.processAbsent;
      state = {
        ...state,
        processIdentity: { ...state.processIdentity, applicationProcesses: processSnapshot.identities },
        cleanupAttempts: [...state.cleanupAttempts, attempt],
        lastCleanupAttempt: attempt,
        cleanupVerified: attempt.cleanupVerified,
        applicationProcessAbsent: verification.processAbsent,
        cleanupFinalOutcome: attempt.cleanupVerified ? 'PASS' : 'INCOMPLETE',
        status: attempt.cleanupVerified
          ? stopRequested ? 'CLEANED' : 'ACTION_DEADLINE_STOPPED'
          : 'CLEANUP_RETRYING',
        actionDeadlineReached: actionExpired,
        hardDeadlineReached: false,
        ...(attempt.cleanupVerified && stopRequested ? {
          completionUtc: new Date().toISOString(),
          completionMonotonicNs: process.hrtime.bigint().toString(),
        } : {}),
      };
      await writeState(attempt.cleanupVerified ? 'cleanup-attempt-verified' : 'cleanup-attempt-incomplete');
      if (attempt.cleanupVerified) {
        actionDeadlineStopComplete ||= actionExpired;
        if (stopRequested) break;
      }
    }

    await writeHeartbeat();
    await sleep(250);
  }
  if (classifyCleanupEvidence(state, session.sessionId) !== 'PASS') {
    state = { ...state, cleanupFinalOutcome: state.cleanupFinalOutcome === 'FAIL' ? 'FAIL' : 'INCONCLUSIVE' };
  }
  await writeState('watchdog-completed');
}

async function persistWatchdogFailure(sessionPath, error) {
  const session = await readJson(sessionPath).catch(() => null);
  if (!session || session.packageId !== SYNTHETIC_PACKAGE || !session.sessionId) return;
  const paths = watchdogArtifactPaths(dirname(sessionPath), session.sessionId);
  const prior = await readJson(paths.state).catch(() => null);
  const cleanupIsVerified = classifyCleanupEvidence(prior, session.sessionId) === 'PASS';
  const failed = makeWatchdogEvidence(session, 'watchdog-failed', {
    status: 'WATCHDOG_FAILED',
    cleanupFinalOutcome: cleanupIsVerified ? 'PASS' : 'INCONCLUSIVE',
    cleanupVerified: cleanupIsVerified,
    applicationProcessAbsent: prior?.applicationProcessAbsent === true,
    cleanupAttempts: prior?.cleanupAttempts || [],
    failure: redactSensitiveText(String(error instanceof Error ? error.message : error)).slice(0, 500),
    completionUtc: new Date().toISOString(),
    completionMonotonicNs: process.hrtime.bigint().toString(),
  });
  await atomicJsonWrite(paths.state, failed);
  await appendFile(paths.events, `${JSON.stringify(failed)}\n`);
}

export class AndroidSyntheticTestSupervisor {
  constructor({ session, sessionPath, watchdogPid, watchdogProcess, runner }) {
    this.session = session;
    this.sessionPath = sessionPath;
    this.watchdogPid = watchdogPid;
    this.watchdogProcess = watchdogProcess || null;
    this.artifactPaths = session.evidencePaths || watchdogArtifactPaths(dirname(sessionPath), session.sessionId);
    this.runner = runner || null;
    this.logcatProcess = null;
    this.logCaptureLines = [];
    this.logCaptureRecords = [];
    this.capturedLogKeys = new Set();
    this.logBuffer = [];
    this.knownPids = new Set();
    this.processTracker = new SyntheticProcessIdentityTracker(session.sessionId, session.packageId || SYNTHETIC_PACKAGE);
    this.logMonitor = null;
    this.logMonitorBusy = false;
    this.logDecoder = '';
  }

  async #recordSupervisorEvent(event, details = {}) {
    this.session.applicationProcesses = this.processTracker.history;
    const session = { ...this.session };
    await appendFile(this.artifactPaths.supervisorEvents, `${JSON.stringify(makeSupervisorEvidence(session, event, details))}\n`);
  }

  static async start({
    serial,
    adbPath,
    approvedApkPath,
    approvedSha256,
    approvedSizeBytes = 18_900_194,
    ownerApprovalReference,
    evidenceDirectory,
    durationMinutes = MAX_INTERACTIVE_MINUTES,
    mockRunner = false,
    runner = null,
  }) {
    if (serial !== APPROVED_DEVICE_SERIAL) throw new Error(`Only approved device ${APPROVED_DEVICE_SERIAL} is allowed.`);
    if (!adbPath || !approvedApkPath || !evidenceDirectory) throw new TypeError('ADB, approved APK, and evidence paths are required.');
    if (!ownerApprovalReference || String(ownerApprovalReference).trim().length < 8) throw new Error('Explicit owner approval reference is required before any device action.');
    if (durationMinutes < 1 || durationMinutes > MAX_INTERACTIVE_MINUTES) throw new RangeError(`Interactive test window must be 1-${MAX_INTERACTIVE_MINUTES} minutes; five additional minutes are reserved for cleanup.`);
    if (mockRunner) throw new Error('Mock runner mode is fixture-only and cannot start an authorized device session.');
    const apkPath = resolve(approvedApkPath);
    if (!isAbsolute(apkPath)) throw new Error('Approved APK path must be absolute.');
    const directory = resolve(evidenceDirectory);
    await mkdir(directory, { recursive: true });
    const startedMonotonicNs = process.hrtime.bigint();
    const clock = createMonotonicSession({ durationSeconds: durationMinutes * 60, startedMonotonicNs });
    const sessionId = cryptoRandomSessionId();
    const approvedDigest = String(approvedSha256 || '').toUpperCase();
    if (!/^[A-F0-9]{64}$/.test(approvedDigest)) throw new Error('A full approved SHA-256 is required.');
    if (!Number.isSafeInteger(approvedSizeBytes) || approvedSizeBytes < 1) throw new Error('A positive approved APK size is required.');
    const deviceIdentity = readVerifiedAdbDeviceIdentity(resolve(adbPath), serial);
    const session = {
      ...clock,
      sessionId,
      serial: String(serial),
      deviceIdentity,
      supervisorPid: process.pid,
      supervisorIdentity: {
        pid: process.pid,
        runId: sessionId,
        startedUtc: clock.startedUtc,
        startedMonotonicNs: clock.startedMonotonicNs,
      },
      applicationProcesses: [],
      adbPath: resolve(adbPath),
      approvedApkPath: apkPath,
      approvedSha256: approvedDigest,
      approvedSizeBytes,
      ownerApprovalReference: String(ownerApprovalReference),
      evidenceDirectory: directory,
      packageId: SYNTHETIC_PACKAGE,
      launchComponent: SYNTHETIC_COMPONENT,
      mockRunner: false,
    };
    session.evidencePaths = watchdogArtifactPaths(directory, session.sessionId);
    const sessionPath = resolve(directory, `session-${session.sessionId}.json`);
    await atomicJsonWrite(sessionPath, session);
    await appendFile(session.evidencePaths.supervisorEvents, `${JSON.stringify(makeSupervisorEvidence(session, 'supervisor-session-started'))}\n`);

    const watchdog = spawn(process.execPath, [SCRIPT_PATH, '--watchdog', sessionPath], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    });
    watchdog.unref();
    const readyPath = session.evidencePaths.ready;
    const waitStarted = process.hrtime.bigint();
    let ready = null;
    while (process.hrtime.bigint() - waitStarted < 5_000_000_000n) {
      ready = await readJson(readyPath).catch(() => null);
      if (ready?.sessionId === session.sessionId && ready.watchdogPid === watchdog.pid && ready.watchdogInstanceId) break;
      if (watchdog.exitCode !== null) break;
      await sleep(50);
    }
    if (!ready || ready.sessionId !== session.sessionId || ready.watchdogPid !== watchdog.pid || !ready.watchdogInstanceId || !childAlive(watchdog.pid)) {
      throw new Error('Independent watchdog failed to become healthy; device actions are blocked.');
    }
    session.watchdogPid = watchdog.pid;
    session.watchdogInstanceId = ready.watchdogInstanceId;
    session.watchdogStartedMonotonicNs = ready.watchdogStartedMonotonicNs;
    await atomicJsonWrite(sessionPath, session);
    await appendFile(session.evidencePaths.supervisorEvents, `${JSON.stringify(makeSupervisorEvidence(session, 'watchdog-ready'))}\n`);
    return new AndroidSyntheticTestSupervisor({ session, sessionPath, watchdogPid: watchdog.pid, watchdogProcess: watchdog, runner });
  }

  async #watchdogHealthy() {
    const processIsOriginal = this.watchdogProcess
      ? this.watchdogProcess.exitCode === null && this.watchdogProcess.signalCode === null
      : childAlive(this.watchdogPid);
    if (!processIsOriginal) return false;
    const heartbeat = await readJson(this.artifactPaths.heartbeat).catch(() => null);
    if (
      !heartbeat ||
      heartbeat.sessionId !== this.session.sessionId ||
      heartbeat.watchdogPid !== this.watchdogPid ||
      heartbeat.watchdogInstanceId !== this.session.watchdogInstanceId
    ) return false;
    return isWatchdogHeartbeatHealthy({
      nowMonotonicNs: process.hrtime.bigint(),
      heartbeatMonotonicNs: heartbeat.heartbeatMonotonicNs,
      expectedInstanceId: this.session.watchdogInstanceId,
      heartbeatInstanceId: heartbeat.watchdogInstanceId,
    });
  }

  #authorize(action) {
    const decision = decideDeviceAction({
      nowMonotonicNs: process.hrtime.bigint(),
      actionDeadlineMonotonicNs: this.session.actionDeadlineMonotonicNs,
      hardDeadlineMonotonicNs: this.session.hardDeadlineMonotonicNs,
      watchdogHealthy: this._healthy,
      action,
    });
    if (!decision.allowed) throw new Error(`Device action blocked: ${decision.reason}.`);
    return decision;
  }

  async #invoke(args, action, allowExitCodes = []) {
    const actionId = `${this.session.sessionId}:${process.hrtime.bigint()}`;
    const startedUtc = new Date().toISOString();
    const startedMonotonicNs = process.hrtime.bigint().toString();
    await this.#recordSupervisorEvent('device-action-started', { actionId, action, startedUtc, startedMonotonicNs });
    try {
      await this.#watchdogHealthy().then((healthy) => { this._healthy = healthy; });
      const decision = this.#authorize(action);
      let result;
      let exitCode = 0;
      if (this.runner) {
        result = await this.runner(args, this.session);
        exitCode = Number.isInteger(result?.status) ? result.status : 0;
      } else {
        const command = spawnSync(this.session.adbPath, ['-s', this.session.serial, ...args], {
          encoding: 'buffer',
          timeout: 30_000,
          windowsHide: true,
        });
        if (command.error) throw command.error;
        exitCode = command.status ?? 1;
        if (exitCode !== 0 && !allowExitCodes.includes(exitCode)) {
          throw new Error(redactSensitiveText(`ADB action failed (${action}, exit ${exitCode}): ${Buffer.from(command.stderr || '').toString('utf8').slice(0, 600)}`));
        }
        result = { stdout: Buffer.from(command.stdout || ''), decision };
      }
      await this.#recordSupervisorEvent('device-action-completed', {
        actionId,
        action,
        exitCode,
        startedUtc,
        startedMonotonicNs,
        completedUtc: new Date().toISOString(),
        completedMonotonicNs: process.hrtime.bigint().toString(),
      });
      return result;
    } catch (error) {
      await this.#recordSupervisorEvent('device-action-failed', {
        actionId,
        action,
        startedUtc,
        startedMonotonicNs,
        completedUtc: new Date().toISOString(),
        completedMonotonicNs: process.hrtime.bigint().toString(),
        failure: redactSensitiveText(String(error instanceof Error ? error.message : error)).slice(0, 400),
      });
      throw error;
    }
  }

  async #isolationSnapshot() {
    const values = {};
    for (const key of ['airplane_mode_on', 'wifi_on', 'mobile_data', 'bluetooth_on']) {
      const result = await this.#invoke(['shell', 'settings', 'get', 'global', key], 'verifyIsolation');
      values[key] = Buffer.from(result.stdout || '').toString('utf8').trim();
    }
    const connectivity = await this.#invoke(['shell', 'dumpsys', 'connectivity'], 'verifyIsolation');
    const connectivityText = Buffer.from(connectivity.stdout || '').toString('utf8');
    const activeDefault = connectivityText.split(/\r?\n/).find((line) => line.startsWith('Active default network:'))?.trim() || '';
    const tethering = await this.#invoke(['shell', 'dumpsys', 'tethering'], 'verifyIsolation');
    const tetheringText = Buffer.from(tethering.stdout || '').toString('utf8');
    const reverse = await this.#invoke(['reverse', '--list'], 'verifyIsolation');
    const forward = await this.#invoke(['forward', '--list'], 'verifyIsolation');
    const ok = values.airplane_mode_on === '1' && values.wifi_on === '0' && values.mobile_data === '0' && values.bluetooth_on === '0' && activeDefault === 'Active default network: none' && /Upstream wanted:\s*false/.test(tetheringText) && /Current upstream interface\(s\): null/.test(tetheringText) && Buffer.from(reverse.stdout || '').toString('utf8').trim() === '' && Buffer.from(forward.stdout || '').toString('utf8').trim() === '';
    return { ok, values, activeDefault, tetheringInactive: /Upstream wanted:\s*false/.test(tetheringText), noAdbBridges: Buffer.from(reverse.stdout || '').toString('utf8').trim() === '' && Buffer.from(forward.stdout || '').toString('utf8').trim() === '' };
  }

  async #assertIsolationBeforeAction(action) {
    if (['forceStopSynthetic', 'verifyIsolation', 'verifyCleanup'].includes(action)) return;
    const snapshot = await this.#isolationSnapshot();
    if (snapshot.ok) return;
    try { await this.#invoke(['shell', 'am', 'force-stop', SYNTHETIC_PACKAGE], 'forceStopSynthetic'); } catch {}
    throw new Error(`Network isolation lost; ${action} blocked and only synthetic cleanup was attempted.`);
  }

  async runDeviceAction(action, options = {}) {
    if (action === 'dumpUi') throw new Error('UI dump capture is disabled pending a verified evidence-safe mechanism.');
    const nonModifying = new Set(['verifyIsolation', 'verifyCleanup', 'readSyntheticPid', 'startLogCapture', 'stopLogCapture']);
    await this.#watchdogHealthy().then((healthy) => { this._healthy = healthy; });
    this.#authorize(action);
    if (!nonModifying.has(action)) await this.#assertIsolationBeforeAction(action);

    if (action === 'installApproved') {
      const apkPath = resolve(options.apkPath || this.session.approvedApkPath);
      if (apkPath !== this.session.approvedApkPath) throw new Error('Install path differs from the approved APK path.');
      const bytes = await readFile(apkPath);
      const digest = createHash('sha256').update(bytes).digest('hex').toUpperCase();
      if (digest !== this.session.approvedSha256 || bytes.length !== this.session.approvedSizeBytes) throw new Error('Approved APK hash/size mismatch; install blocked.');
      return this.#invoke(['install', '-r', apkPath], action);
    }
    if (action === 'launchSynthetic') return this.#invoke(['shell', 'am', 'start', '-W', '-n', SYNTHETIC_COMPONENT], action);
    if (action === 'tap') return this.#invoke(['shell', 'input', 'tap', String(options.x), String(options.y)], action);
    if (action === 'swipe') return this.#invoke(['shell', 'input', 'swipe', String(options.x1), String(options.y1), String(options.x2), String(options.y2), String(options.durationMs || 400)], action);
    if (action === 'inputText') {
      if (typeof options.text !== 'string' || options.text.length > 128 || !/^[\w .%+()-]+$/.test(options.text)) throw new Error('Only bounded synthetic UI text is accepted.');
      return this.#invoke(['shell', 'input', 'text', options.text.replace(/ /g, '%s')], action);
    }
    if (action === 'pressBack') return this.#invoke(['shell', 'input', 'keyevent', '4'], action);
    if (action === 'forceStopSynthetic') return this.#invoke(['shell', 'am', 'force-stop', SYNTHETIC_PACKAGE], action);
    if (action === 'readSyntheticPid') return this.#invoke(['shell', 'pidof', SYNTHETIC_PACKAGE], action, [1]);
    if (action === 'readPackageState') {
      const paths = await this.#invoke(['shell', 'pm', 'path', SYNTHETIC_PACKAGE], action);
      const pid = await this.#invoke(['shell', 'pidof', SYNTHETIC_PACKAGE], action, [1]);
      return {
        packagePath: Buffer.from(paths.stdout || '').toString('utf8').trim(),
        pid: Buffer.from(pid.stdout || '').toString('utf8').trim(),
      };
    }
    if (action === 'verifyIsolation') return this.#isolationSnapshot();
    if (action === 'verifyCleanup') {
      const result = await this.#invoke(['shell', 'pidof', SYNTHETIC_PACKAGE], action, [1]);
      return { processAbsent: parseSyntheticPidOutput(Buffer.from(result.stdout || '').toString('utf8')).length === 0 };
    }
    if (action === 'captureScreenshot') {
      const outputPath = resolve(options.outputPath || '');
      const relativePath = relative(this.session.evidenceDirectory, outputPath);
      if (!outputPath || relativePath.startsWith('..') || isAbsolute(relativePath)) throw new Error('Screenshot path must remain inside the session evidence directory.');
      const result = await this.#invoke(['exec-out', 'screencap', '-p'], action);
      await mkdir(dirname(outputPath), { recursive: true });
      await writeFile(outputPath, Buffer.from(result.stdout), { flag: 'wx' });
      return { path: outputPath, sha256: createHash('sha256').update(await readFile(outputPath)).digest('hex').toUpperCase() };
    }
    throw new Error(`Unsupported device action: ${action}`);
  }

  async startSanitizedLogCapture() {
    await this.#watchdogHealthy().then((healthy) => { this._healthy = healthy; });
    this.#authorize('startLogCapture');
    await this.#assertIsolationBeforeAction('startLogCapture');
    this.logcatProcess = spawn(this.session.adbPath, ['-s', this.session.serial, 'logcat', '-v', 'threadtime'], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
    try {
      await new Promise((resolveSpawn, rejectSpawn) => {
        this.logcatProcess.once('spawn', resolveSpawn);
        this.logcatProcess.once('error', rejectSpawn);
      });
    } catch (error) {
      this.logcatProcess = null;
      throw new Error(`Sanitized log capture could not start; result is INCONCLUSIVE: ${error.message}`);
    }
    this.logcatProcess.stdout.setEncoding('utf8');
    this.logcatProcess.stdout.on('data', (chunk) => {
      this.logDecoder += chunk;
      const lines = this.logDecoder.split(/\r?\n/);
      this.logDecoder = lines.pop() || '';
      for (const line of lines) this.#processLogLine(line);
    });
    this.logMonitor = setInterval(() => {
      if (this.logMonitorBusy) return;
      this.logMonitorBusy = true;
      this.runDeviceAction('readSyntheticPid')
        .then((result) => this.#syncLogPids(Buffer.from(result.stdout || '').toString('utf8')))
        .catch(() => {})
        .finally(() => { this.logMonitorBusy = false; });
    }, 500);
    const initialPidResult = await this.runDeviceAction('readSyntheticPid');
    this.#syncLogPids(Buffer.from(initialPidResult.stdout || '').toString('utf8'));
    return {
      status: 'CAPTURING',
      runId: this.session.sessionId,
      startedUtc: new Date().toISOString(),
      startedMonotonicNs: process.hrtime.bigint().toString(),
      packageId: this.session.packageId,
      deviceIdentity: this.session.deviceIdentity,
    };
  }

  #processLogLine(line) {
    this.logBuffer.push(line);
    if (this.logBuffer.length > 5000) this.logBuffer.shift();
    this.processTracker.observeLogLine(line);
    this.knownPids = new Set(this.processTracker.currentPids());
    const header = String(line).match(/^\s*\d\d-\d\d\s+\d\d:\d\d:\d\d\.\d+\s+(\d+)\s+\d+\s+[VDIWEF]\s+/);
    const identity = header ? this.processTracker.get(header[1]) : null;
    if (!identity) return;
    const [record] = selectSanitizedAndroidLogRecords([line], new Set([identity.pid]));
    if (record) {
      this.#appendSanitizedLogLine(line, record.sanitizedLine, identity);
    }
  }

  #syncLogPids(output) {
    this.processTracker.observePidSnapshot(output);
    this.knownPids = new Set(this.processTracker.currentPids());
  }

  #appendSanitizedLogLine(original, sanitized, identity) {
    const key = `${identity.processInstanceId}:${original}`;
    if (this.capturedLogKeys.has(key)) return;
    this.capturedLogKeys.add(key);
    this.logCaptureLines.push(sanitized);
    this.logCaptureRecords.push({
      runId: this.session.sessionId,
      deviceIdentity: this.session.deviceIdentity,
      packageId: this.session.packageId,
      processIdentity: { ...identity },
      monotonicDeadlines: {
        startedMonotonicNs: this.session.startedMonotonicNs,
        actionDeadlineMonotonicNs: this.session.actionDeadlineMonotonicNs,
        hardDeadlineMonotonicNs: this.session.hardDeadlineMonotonicNs,
      },
      capturedUtc: new Date().toISOString(),
      capturedMonotonicNs: process.hrtime.bigint().toString(),
      sanitizedLine: sanitized,
    });
  }

  async stopSanitizedLogCapture() {
    if (this.logMonitor) clearInterval(this.logMonitor);
    this.logMonitor = null;
    this.logcatProcess?.kill();
    this.logcatProcess = null;
    const completedUtc = new Date().toISOString();
    const completedMonotonicNs = process.hrtime.bigint().toString();
    const base = {
      runId: this.session.sessionId,
      deviceIdentity: this.session.deviceIdentity,
      packageId: this.session.packageId,
      processIdentity: {
        supervisor: this.session.supervisorIdentity || { pid: this.session.supervisorPid ?? null, runId: this.session.sessionId },
        watchdog: { pid: this.watchdogPid, runId: this.session.sessionId },
      },
      monotonicDeadlines: {
        startedMonotonicNs: this.session.startedMonotonicNs,
        actionDeadlineMonotonicNs: this.session.actionDeadlineMonotonicNs,
        hardDeadlineMonotonicNs: this.session.hardDeadlineMonotonicNs,
      },
    };
    const status = this.logCaptureRecords.length ? 'CAPTURED' : 'INCONCLUSIVE';
    const identitiesPath = resolve(this.session.evidenceDirectory, `process-identities-${this.session.sessionId}.jsonl`);
    const identities = this.processTracker.history.length
      ? this.processTracker.history.map((processIdentity) => ({ ...base, event: 'application-process-identity', processIdentity }))
      : [{ ...base, event: 'application-process-identity', status: 'INCONCLUSIVE', detail: 'No exact-package process identity was observed.' }];
    await writeFile(identitiesPath, `${identities.map((record) => JSON.stringify(record)).join('\n')}\n`, { flag: 'wx' });
    const file = resolve(this.session.evidenceDirectory, `logcat-synthetic-pid-sanitized-${this.session.sessionId}.jsonl`);
    const summary = {
      ...base,
      event: 'sanitized-log-capture-completed',
      status,
      lineCount: this.logCaptureRecords.length,
      completedUtc,
      completedMonotonicNs,
      result: this.logCaptureRecords.length ? 'CAPTURED' : 'INCONCLUSIVE: no PID-filtered app log lines were captured',
    };
    const content = [summary, ...this.logCaptureRecords].map((record) => JSON.stringify(record)).join('\n') + '\n';
    await writeFile(file, content, { flag: 'wx' });
    return { path: file, identitiesPath, status, lineCount: this.logCaptureRecords.length, completedUtc, completedMonotonicNs };
  }

  async finish() {
    const stopFile = this.artifactPaths.stopRequest;
    const requestedUtc = new Date().toISOString();
    const requestedMonotonicNs = process.hrtime.bigint().toString();
    const request = makeSupervisorEvidence(this.session, 'cleanup-requested', {
      requestedUtc,
      requestedMonotonicNs,
      cleanupFinalOutcome: 'PENDING',
    });
    await writeFile(stopFile, `${JSON.stringify(request)}\n`, { flag: 'w' });
    await this.#recordSupervisorEvent('cleanup-requested', { requestedUtc, requestedMonotonicNs });
    const statePath = this.artifactPaths.state;
    const start = process.hrtime.bigint();
    while (process.hrtime.bigint() - start < 30_000_000_000n) {
      const state = await readJson(statePath).catch(() => null);
      if (
        classifyCleanupEvidence(state, this.session.sessionId) === 'PASS' &&
        ['CLEANED', 'HARD_DEADLINE_CLEANED'].includes(state.status)
      ) {
        await atomicJsonWrite(this.artifactPaths.finish, makeSupervisorEvidence(this.session, 'finish-completed', {
          status: 'PASS',
          cleanupFinalOutcome: 'PASS',
          cleanupAttempts: state.cleanupAttempts,
          processIdentity: state.processIdentity,
          completedUtc: new Date().toISOString(),
          completionMonotonicNs: process.hrtime.bigint().toString(),
        }));
        return state;
      }
      if (state?.cleanupFinalOutcome === 'FAIL') {
        const failed = makeSupervisorEvidence(this.session, 'finish-failed', {
          status: 'FAIL',
          cleanupFinalOutcome: 'FAIL',
          cleanupAttempts: state.cleanupAttempts || [],
          processIdentity: state.processIdentity,
          completedUtc: new Date().toISOString(),
          completionMonotonicNs: process.hrtime.bigint().toString(),
        });
        await atomicJsonWrite(this.artifactPaths.finish, failed);
        await this.#recordSupervisorEvent('finish-failed', { status: 'FAIL', cleanupAttempts: state.cleanupAttempts || [] });
        throw new Error('Watchdog cleanup failed; result is FAIL.');
      }
      if (state?.status === 'WATCHDOG_FAILED') {
        const failed = makeSupervisorEvidence(this.session, 'finish-inconclusive', {
          status: 'INCONCLUSIVE',
          cleanupFinalOutcome: 'INCONCLUSIVE',
          processIdentity: state.processIdentity,
          completedUtc: new Date().toISOString(),
          completionMonotonicNs: process.hrtime.bigint().toString(),
        });
        await atomicJsonWrite(this.artifactPaths.finish, failed);
        const detail = state.failure ? `: ${redactSensitiveText(state.failure)}` : '';
        throw new Error(`Watchdog process failed before cleanup could be verified${detail}; result is INCONCLUSIVE.`);
      }
      await sleep(100);
    }
    const incomplete = makeSupervisorEvidence(this.session, 'finish-inconclusive', {
      status: 'INCONCLUSIVE',
      cleanupFinalOutcome: 'INCONCLUSIVE',
      completedUtc: new Date().toISOString(),
      completionMonotonicNs: process.hrtime.bigint().toString(),
    });
    await atomicJsonWrite(this.artifactPaths.finish, incomplete);
    await this.#recordSupervisorEvent('finish-inconclusive', { status: 'INCONCLUSIVE' });
    throw new Error('Watchdog cleanup confirmation timed out; result is INCONCLUSIVE.');
  }
}

function cryptoRandomSessionId() {
  return createHash('sha256').update(`${process.hrtime.bigint()}-${Math.random()}`).digest('hex').slice(0, 32);
}

export async function startAndroidSyntheticTestSession(options) {
  return AndroidSyntheticTestSupervisor.start(options);
}

if (process.argv[1] && resolve(process.argv[1]) === SCRIPT_PATH && process.argv[2] === '--watchdog') {
  const sessionPath = resolve(process.argv[3] || '');
  runWatchdog(sessionPath).catch(async (error) => {
    await persistWatchdogFailure(sessionPath, error).catch(() => {});
    console.error(`Watchdog failed closed: ${redactSensitiveText(error.message)}`);
    process.exitCode = 1;
  });
} else if (process.argv[1] && resolve(process.argv[1]) === SCRIPT_PATH) {
  const [command, first, second, third] = process.argv.slice(2);
  const cli = async () => {
    if (command === 'start') {
      const config = await readJson(resolve(first || ''));
      const supervisor = await startAndroidSyntheticTestSession(config);
      console.log(JSON.stringify({
        sessionPath: supervisor.sessionPath,
        watchdogPid: supervisor.watchdogPid,
        startedUtc: supervisor.session.startedUtc,
        actionDeadlineUtc: supervisor.session.actionDeadlineUtc,
        hardDeadlineUtc: supervisor.session.hardDeadlineUtc,
        cleanupReserveSeconds: supervisor.session.cleanupReserveSeconds,
        liveFirebaseAuthorization: false,
      }));
      return;
    }

    const sessionPath = resolve(first || '');
    const session = await readJson(sessionPath);
    const evidencePaths = session.evidencePaths || watchdogArtifactPaths(dirname(sessionPath), session.sessionId);
    const heartbeat = await readJson(evidencePaths.heartbeat).catch(() => null);
    const supervisor = new AndroidSyntheticTestSupervisor({
      session,
      sessionPath,
      watchdogPid: heartbeat?.watchdogPid,
    });

    if (command === 'action') {
      const action = second;
      const options = third ? JSON.parse(third) : {};
      if (action === 'startLogCapture') {
        console.log(JSON.stringify(await supervisor.startSanitizedLogCapture()));
      } else if (action === 'stopLogCapture') {
        console.log(JSON.stringify(await supervisor.stopSanitizedLogCapture()));
      } else {
        const result = await supervisor.runDeviceAction(action, options);
        if (result?.stdout) {
          const output = Buffer.from(result.stdout).toString('utf8').replace(/\r/g, '');
          console.log(JSON.stringify({ action, output: output.slice(0, 5000) }));
        } else {
          console.log(JSON.stringify(result));
        }
      }
      return;
    }

    if (command === 'finish') {
      const logResult = await supervisor.stopSanitizedLogCapture().catch((error) => ({ status: 'INCONCLUSIVE', error: error.message }));
      const state = await supervisor.finish();
      console.log(JSON.stringify({ state, logResult }));
      return;
    }

    throw new Error('Usage: start <approved-session.json> | action <session.json> <allowlisted-action> [options-json] | finish <session.json>');
  };
  cli().catch(async (error) => {
    const session = await readJson(resolve(first || '')).catch(() => null);
    if (session?.sessionId && session.packageId === SYNTHETIC_PACKAGE) {
      const paths = session.evidencePaths || watchdogArtifactPaths(dirname(resolve(first || '')), session.sessionId);
      const failure = makeSupervisorEvidence(session, 'supervisor-cli-failed', {
        status: command === 'finish' ? 'INCONCLUSIVE' : 'FAILED_ACTION',
        cleanupFinalOutcome: command === 'finish' ? 'INCONCLUSIVE' : 'NOT_ASSERTED',
        failure: redactSensitiveText(String(error instanceof Error ? error.message : error)).slice(0, 500),
        completedUtc: new Date().toISOString(),
        completionMonotonicNs: process.hrtime.bigint().toString(),
      });
      await appendFile(paths.supervisorEvents, `${JSON.stringify(failure)}\n`).catch(() => {});
      if (command === 'finish') await atomicJsonWrite(paths.finish, failure).catch(() => {});
    }
    console.error(`Synthetic test action blocked: ${redactSensitiveText(error.message)}`);
    process.exitCode = 1;
  });
}
