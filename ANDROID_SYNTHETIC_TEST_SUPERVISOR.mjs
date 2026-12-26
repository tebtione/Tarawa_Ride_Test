import { createHash } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

export const SYNTHETIC_PACKAGE = 'com.tarawaride.app.offline';
export const SYNTHETIC_COMPONENT = `${SYNTHETIC_PACKAGE}/.MainActivity`;
export const APPROVED_DEVICE_SERIAL = 'ZD222N3P6S';
const SAFETY_CLEANUP_ACTIONS = new Set(['forceStopSynthetic', 'verifyCleanup', 'verifyIsolation']);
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

export function isWatchdogHeartbeatHealthy({ nowMonotonicNs, heartbeatMonotonicNs, maxStalenessNs = MAX_WATCHDOG_STALENESS_NS }) {
  if (heartbeatMonotonicNs == null) return false;
  const age = BigInt(nowMonotonicNs) - BigInt(heartbeatMonotonicNs);
  return age >= 0n && age <= BigInt(maxStalenessNs);
}

export function sanitizeUiXml(xml) {
  return String(xml)
    .replace(/\s(text|content-desc)="([^"]*)"/g, (attribute, name, value) => {
      let safe = value;
      safe = safe.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[REDACTED_EMAIL]');
      safe = safe.replace(/\+?\d[\d ()-]{7,}\d/g, '[REDACTED_NUMBER]');
      return ` ${name}="${safe}"`;
    });
}

export function sanitizeAndroidLogLine(line, knownPids) {
  const match = String(line).match(/^\s*\d\d-\d\d\s+\d\d:\d\d:\d\d\.\d+\s+(\d+)\s+\d+\s+[VDIWEF]\s+/);
  if (!match || !knownPids.has(String(match[1]))) return null;
  return String(line)
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[REDACTED_EMAIL]')
    .replace(/(idToken|accessToken|refreshToken|cookie|password|authorization|cardNumber|payment)[=: ]+[^\s,;]+/gi, '$1=[REDACTED]')
    .replace(/(?<!\d)\+?\d[\d ()-]{7,}\d(?!\d)/g, '[REDACTED_NUMBER]');
}

function atomicJsonWrite(filePath, value) {
  const temporaryPath = `${filePath}.${process.pid}.tmp`;
  return writeFile(temporaryPath, `${JSON.stringify(value, null, 2)}\n`, { flag: 'w' })
    .then(() => rename(temporaryPath, filePath));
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
  const action = ['-s', session.serial, 'shell', 'am', 'force-stop', SYNTHETIC_PACKAGE];
  let exitCode = 0;
  let output = 'MOCK_FORCE_STOP';
  if (!session.mockRunner) {
    const result = spawnSync(session.adbPath, action, { encoding: 'utf8', timeout: 20_000, windowsHide: true });
    exitCode = result.status ?? 1;
    output = `${result.stdout || ''}${result.stderr || ''}`.slice(0, 1000);
  }
  return {
    action: 'forceStopSynthetic',
    package: SYNTHETIC_PACKAGE,
    reason,
    result: exitCode === 0 ? 'SUCCESS' : 'FAILED',
    exitCode,
    actualStopUtc: new Date().toISOString(),
    actualStopMonotonicNs: process.hrtime.bigint().toString(),
    sanitizedOutput: output.replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').slice(0, 500),
    timedOut: reason === 'ActionDeadlineExpired' || reason === 'HardDeadlineExpired',
    succeeded: exitCode === 0,
  };
}

async function runWatchdog(sessionPath) {
  const session = await readJson(sessionPath);
  if (session.packageId !== SYNTHETIC_PACKAGE || session.liveFirebaseAuthorization !== false) {
    throw new Error('Watchdog refused an unapproved package or live authorization state.');
  }
  const directory = dirname(sessionPath);
  const heartbeatPath = resolve(directory, 'watchdog-heartbeat.json');
  const readyPath = resolve(directory, 'watchdog-ready.json');
  const statePath = resolve(directory, 'watchdog-state.json');
  const stopRequestPath = resolve(directory, 'watchdog-stop.request');
  const writeHeartbeat = () => atomicJsonWrite(heartbeatPath, {
    sessionId: session.sessionId,
    watchdogPid: process.pid,
    heartbeatMonotonicNs: process.hrtime.bigint().toString(),
    heartbeatUtc: new Date().toISOString(),
  });
  await writeHeartbeat();
  await atomicJsonWrite(readyPath, { sessionId: session.sessionId, watchdogPid: process.pid, readyUtc: new Date().toISOString() });

  let actionDeadlineStopComplete = false;
  let state = { sessionId: session.sessionId, watchdogPid: process.pid, package: SYNTHETIC_PACKAGE, status: 'RUNNING' };
  const writeState = () => atomicJsonWrite(statePath, state);
  while (true) {
    const now = process.hrtime.bigint();
    const stopRequested = await readFile(stopRequestPath, 'utf8').then(() => true, () => false);
    const actionExpired = now >= BigInt(session.actionDeadlineMonotonicNs);
    const hardExpired = now >= BigInt(session.hardDeadlineMonotonicNs);

    if (stopRequested || (actionExpired && !actionDeadlineStopComplete) || hardExpired) {
      const reason = stopRequested ? 'AuthorizedCleanup' : hardExpired ? 'HardDeadlineExpired' : 'ActionDeadlineExpired';
      const stop = await forceStopSynthetic(session, reason);
      const stopped = stop.succeeded;
      state = {
        ...state,
        ...stop,
        status: stopped
          ? stopRequested ? 'CLEANED' : reason === 'ActionDeadlineExpired' ? 'ACTION_DEADLINE_STOPPED' : 'HARD_DEADLINE_STOPPED'
          : 'CLEANUP_RETRYING',
        actionDeadlineReached: actionExpired,
        hardDeadlineReached: hardExpired,
        forceStopSucceeded: stopped,
        actualStopUtc: stopped ? new Date().toISOString() : null,
        actualStopMonotonicNs: stopped ? process.hrtime.bigint().toString() : null,
      };
      await writeState();
      if (stopped) {
        actionDeadlineStopComplete ||= actionExpired;
        if (stopRequested || hardExpired) break;
      }
    }

    await writeHeartbeat();
    await sleep(100);
  }
  state = { ...state, sessionId: session.sessionId, watchdogPid: process.pid, completedUtc: new Date().toISOString() };
  await writeState();
}

export class AndroidSyntheticTestSupervisor {
  constructor({ session, sessionPath, watchdogPid, runner }) {
    this.session = session;
    this.sessionPath = sessionPath;
    this.watchdogPid = watchdogPid;
    this.runner = runner || null;
    this.logcatProcess = null;
    this.logCaptureLines = [];
    this.capturedLogKeys = new Set();
    this.logBuffer = [];
    this.knownPids = new Set();
    this.logMonitor = null;
    this.logDecoder = '';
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
    const session = {
      ...clock,
      sessionId: cryptoRandomSessionId(),
      serial: String(serial),
      adbPath: resolve(adbPath),
      approvedApkPath: apkPath,
      approvedSha256: String(approvedSha256 || '').toUpperCase(),
      approvedSizeBytes,
      ownerApprovalReference: String(ownerApprovalReference),
      evidenceDirectory: directory,
      packageId: SYNTHETIC_PACKAGE,
      launchComponent: SYNTHETIC_COMPONENT,
      mockRunner: false,
    };
    if (!/^[A-F0-9]{64}$/.test(session.approvedSha256)) throw new Error('A full approved SHA-256 is required.');
    const sessionPath = resolve(directory, `session-${session.sessionId}.json`);
    await atomicJsonWrite(sessionPath, session);

    const watchdog = spawn(process.execPath, [SCRIPT_PATH, '--watchdog', sessionPath], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    });
    watchdog.unref();
    const readyPath = resolve(directory, 'watchdog-ready.json');
    const waitStarted = process.hrtime.bigint();
    let ready = null;
    while (process.hrtime.bigint() - waitStarted < 5_000_000_000n) {
      ready = await readJson(readyPath).catch(() => null);
      if (ready?.sessionId === session.sessionId && ready.watchdogPid === watchdog.pid) break;
      if (watchdog.exitCode !== null) break;
      await sleep(50);
    }
    if (!ready || ready.sessionId !== session.sessionId || ready.watchdogPid !== watchdog.pid || !childAlive(watchdog.pid)) {
      throw new Error('Independent watchdog failed to become healthy; device actions are blocked.');
    }
    return new AndroidSyntheticTestSupervisor({ session, sessionPath, watchdogPid: watchdog.pid, runner });
  }

  async #watchdogHealthy() {
    if (!childAlive(this.watchdogPid)) return false;
    const heartbeat = await readJson(resolve(dirname(this.sessionPath), 'watchdog-heartbeat.json')).catch(() => null);
    if (!heartbeat || heartbeat.sessionId !== this.session.sessionId || heartbeat.watchdogPid !== this.watchdogPid) return false;
    return isWatchdogHeartbeatHealthy({ nowMonotonicNs: process.hrtime.bigint(), heartbeatMonotonicNs: heartbeat.heartbeatMonotonicNs });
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

  async #invoke(args, action) {
    await this.#watchdogHealthy().then((healthy) => { this._healthy = healthy; });
    const decision = this.#authorize(action);
    if (this.runner) return await this.runner(args, this.session);
    const result = spawnSync(this.session.adbPath, ['-s', this.session.serial, ...args], {
      encoding: 'buffer',
      timeout: 30_000,
      windowsHide: true,
    });
    if (result.error) throw result.error;
    if (result.status !== 0) {
      throw new Error(`ADB action failed (${action}, exit ${result.status}): ${Buffer.from(result.stderr || '').toString('utf8').slice(0, 600)}`);
    }
    return { stdout: Buffer.from(result.stdout || ''), decision };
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
    if (action === 'readSyntheticPid') return this.#invoke(['shell', 'pidof', SYNTHETIC_PACKAGE], action);
    if (action === 'readPackageState') {
      const paths = await this.#invoke(['shell', 'pm', 'path', SYNTHETIC_PACKAGE], action);
      const pid = await this.#invoke(['shell', 'pidof', SYNTHETIC_PACKAGE], action);
      return {
        packagePath: Buffer.from(paths.stdout || '').toString('utf8').trim(),
        pid: Buffer.from(pid.stdout || '').toString('utf8').trim(),
      };
    }
    if (action === 'verifyIsolation') return this.#isolationSnapshot();
    if (action === 'verifyCleanup') {
      const result = await this.#invoke(['shell', 'pidof', SYNTHETIC_PACKAGE], action);
      return { processAbsent: Buffer.from(result.stdout || '').toString('utf8').trim() === '' };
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
    if (action === 'dumpUi') {
      const remote = `/sdcard/tarawa-ui-${this.session.sessionId}.xml`;
      await this.#invoke(['shell', 'uiautomator', 'dump', remote], action);
      const local = resolve(options.outputPath || '');
      const relativePath = relative(this.session.evidenceDirectory, local);
      if (!local || relativePath.startsWith('..') || isAbsolute(relativePath)) throw new Error('UI dump path must remain inside the session evidence directory.');
      const result = await this.#invoke(['pull', remote, local], action);
      const sanitized = sanitizeUiXml(Buffer.from(result.stdout || '').toString('utf8'));
      await writeFile(local, sanitized, { flag: 'wx' });
      return { path: local, sha256: createHash('sha256').update(sanitized).digest('hex').toUpperCase() };
    }
    throw new Error(`Unsupported device action: ${action}`);
  }

  async startSanitizedLogCapture() {
    await this.#watchdogHealthy().then((healthy) => { this._healthy = healthy; });
    this.#authorize('startLogCapture');
    await this.#assertIsolationBeforeAction('startLogCapture');
    this.logcatProcess = spawn(this.session.adbPath, ['-s', this.session.serial, 'logcat', '-v', 'threadtime'], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
    this.logcatProcess.stdout.setEncoding('utf8');
    this.logcatProcess.stdout.on('data', (chunk) => {
      this.logDecoder += chunk;
      const lines = this.logDecoder.split(/\r?\n/);
      this.logDecoder = lines.pop() || '';
      for (const line of lines) this.#processLogLine(line);
    });
    this.logMonitor = setInterval(() => {
      this.runDeviceAction('readSyntheticPid').then((result) => {
        const text = Buffer.from(result.stdout || '').toString('utf8').trim();
        for (const pid of text.split(/\s+/).filter(Boolean)) this.#addLogPid(pid);
      }).catch(() => {});
    }, 500);
    return { startedUtc: new Date().toISOString() };
  }

  #processLogLine(line) {
    this.logBuffer.push(line);
    if (this.logBuffer.length > 5000) this.logBuffer.shift();
    const sanitized = sanitizeAndroidLogLine(line, this.knownPids);
    if (sanitized) this.#appendSanitizedLogLine(line, sanitized);
  }

  #addLogPid(pid) {
    const key = String(pid);
    if (this.knownPids.has(key)) return;
    this.knownPids.add(key);
    for (const line of this.logBuffer) {
      const sanitized = sanitizeAndroidLogLine(line, this.knownPids);
      if (sanitized) this.#appendSanitizedLogLine(line, sanitized);
    }
  }

  #appendSanitizedLogLine(original, sanitized) {
    const match = original.match(/^\s*\d\d-\d\d\s+\d\d:\d\d:\d\d\.\d+\s+(\d+)\s+\d+\s+[VDIWEF]\s+/);
    const key = `${match?.[1] || 'unknown'}:${original}`;
    if (this.capturedLogKeys.has(key)) return;
    this.capturedLogKeys.add(key);
    this.logCaptureLines.push(sanitized);
  }

  async stopSanitizedLogCapture() {
    if (this.logMonitor) clearInterval(this.logMonitor);
    this.logMonitor = null;
    this.logcatProcess?.kill();
    this.logcatProcess = null;
    const file = resolve(this.session.evidenceDirectory, 'logcat-synthetic-pid-sanitized.txt');
    const content = this.logCaptureLines.length ? `${this.logCaptureLines.join('\n')}\n` : 'INCONCLUSIVE: no PID-filtered app log lines were captured.\n';
    await writeFile(file, content, { flag: 'wx' });
    return { path: file, status: this.logCaptureLines.length ? 'CAPTURED' : 'INCONCLUSIVE', lineCount: this.logCaptureLines.length };
  }

  async finish() {
    const stopFile = resolve(dirname(this.sessionPath), 'watchdog-stop.request');
    await writeFile(stopFile, new Date().toISOString(), { flag: 'w' });
    const statePath = resolve(dirname(this.sessionPath), 'watchdog-state.json');
    const start = process.hrtime.bigint();
    while (process.hrtime.bigint() - start < 30_000_000_000n) {
      const state = await readJson(statePath).catch(() => null);
      if (state?.sessionId === this.session.sessionId && state.status === 'CLEANED') return state;
      await sleep(100);
    }
    throw new Error('Watchdog cleanup confirmation timed out.');
  }
}

function cryptoRandomSessionId() {
  return createHash('sha256').update(`${process.hrtime.bigint()}-${Math.random()}`).digest('hex').slice(0, 32);
}

export async function startAndroidSyntheticTestSession(options) {
  return AndroidSyntheticTestSupervisor.start(options);
}

if (process.argv[1] && resolve(process.argv[1]) === SCRIPT_PATH && process.argv[2] === '--watchdog') {
  runWatchdog(resolve(process.argv[3] || '')).catch((error) => {
    console.error(`Watchdog failed closed: ${error.message}`);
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
    const heartbeat = await readJson(resolve(dirname(sessionPath), 'watchdog-heartbeat.json')).catch(() => null);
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
  cli().catch((error) => {
    console.error(`Synthetic test action blocked: ${error.message}`);
    process.exitCode = 1;
  });
}
