import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstat, readFile, realpath } from 'node:fs/promises';
import { basename, isAbsolute, resolve } from 'node:path';
import { allowedQueryArgs, createVerificationSession, remainingMilliseconds } from './STAGE_A_RECONSTRUCTED_VERIFIER.mjs';
import { boundedOutput, parseAndroidSdk, parseConnectedDevices, parseDeviceProperty } from './STAGE_A_DEVICE_EVIDENCE.mjs';

const MAX_OUTPUT = 64 * 1024;
const fixtureTransports = new WeakSet();
const liveTransports = new WeakSet();
function freezeNested(value) {
  if (!value || typeof value !== 'object') return value;
  for (const child of Object.values(value)) freezeNested(child);
  return Object.freeze(value);
}
const QUERY_SUFFIXES = Object.freeze({
  originalUid: ['shell', 'cmd', 'package', 'list', 'packages', '-U', 'com.tarawaride.app'],
  syntheticUid: ['shell', 'cmd', 'package', 'list', 'packages', '-U', 'com.tarawaride.app.offline'],
  processList: ['shell', 'ps', '-A', '-o', 'PID,UID,NAME'],
  bootId: ['shell', 'cat', '/proc/sys/kernel/random/boot_id'],
  sdkVersion: ['shell', 'getprop', 'ro.build.version.sdk'],
  airplane: ['shell', 'settings', 'get', 'global', 'airplane_mode_on'],
  wifi: ['shell', 'settings', 'get', 'global', 'wifi_on'],
  mobile: ['shell', 'settings', 'get', 'global', 'mobile_data'],
  bluetooth: ['shell', 'settings', 'get', 'global', 'bluetooth_on'],
  tethering: ['shell', 'dumpsys', 'tethering'],
  ipv4Routes: ['shell', 'ip', '-4', 'route', 'show'],
  ipv6Routes: ['shell', 'ip', '-6', 'route', 'show'],
  forwards: ['forward', '--list'],
  reverses: ['reverse', '--list'],
});

export function readOnlyArguments(session, query, parameter) {
  if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(session.approval.serial || '')) throw new Error('Invalid approved device serial.');
  if (Object.hasOwn(QUERY_SUFFIXES, query)) return ['-s', session.approval.serial, ...QUERY_SUFFIXES[query]];
  if (['processStat', 'processStatus', 'processCmdline'].includes(query)) {
    if (!Number.isSafeInteger(parameter) || parameter < 1 || parameter > 4_194_304) throw new Error('Invalid process ID.');
    const file = { processStat: 'stat', processStatus: 'status', processCmdline: 'cmdline' }[query];
    return ['-s', session.approval.serial, 'shell', 'cat', `/proc/${parameter}/${file}`];
  }
  if (query === 'watchdog') throw new Error('Local evidence is not an Android command.');
  return allowedQueryArgs(session, query, parameter);
}

function nativeExecutor(executable, args, timeoutMs) {
  return new Promise((resolvePromise, reject) => {
    execFile(executable, args, { timeout: timeoutMs, maxBuffer: MAX_OUTPUT, encoding: 'buffer', shell: false, windowsHide: true }, (error, stdout, stderr) => {
      if (error) return reject(new Error('Read-only command failed or timed out.'));
      resolvePromise({ stdout, stderr, status: 0 });
    });
  });
}

export async function validateApprovedFile(path, expectedHash, requiredName) {
  if (typeof path !== 'string' || !isAbsolute(path) || basename(path).toLowerCase() !== requiredName ||
      !/^[A-Fa-f0-9]{64}$/.test(expectedHash || '')) throw new Error('Invalid approved executable identity.');
  const absolute = resolve(path);
  const canonical = await realpath(absolute);
  if ((process.platform === 'win32' ? canonical.toLowerCase() : canonical) !==
      (process.platform === 'win32' ? absolute.toLowerCase() : absolute)) throw new Error('Executable path is not canonical.');
  const before = await lstat(canonical);
  if (!before.isFile() || before.isSymbolicLink() || before.size < 1 || before.size > 256 * 1024 * 1024) throw new Error('Invalid executable file.');
  const contents = await readFile(canonical);
  const after = await lstat(canonical);
  if (before.size !== after.size || before.mtimeMs !== after.mtimeMs || before.ino !== after.ino ||
      createHash('sha256').update(contents).digest('hex').toUpperCase() !== expectedHash.toUpperCase()) throw new Error('Executable identity changed or mismatched.');
  return canonical;
}

function decodeOutput(value, allowFinalNul = false) {
  if (!Buffer.isBuffer(value) && typeof value !== 'string') throw new Error('Malformed command output.');
  const bytes = Buffer.isBuffer(value) ? value : Buffer.from(value);
  if (bytes.length > MAX_OUTPUT) throw new Error('Oversized command output.');
  const decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  if (allowFinalNul && decoded.endsWith('\0') && !decoded.slice(0, -1).includes('\0')) return `${boundedOutput(decoded.slice(0, -1))}\0`;
  return boundedOutput(decoded);
}

function transportCore({ session, executable, executor, validateIdentity }) {
  let selected = false;
  let modelVerified = false;
  let fingerprintVerified = false;
  let sdkVerified = false;
  let failed = false;
  let busy = false;
  return Object.freeze({
    session,
    async query(query, parameter, commandTimeoutMs = 5000) {
      if (failed) throw new Error('Transport is closed after a failed query.');
      if (busy) {
        failed = true;
        throw new Error('Concurrent queries are not permitted.');
      }
      busy = true;
      try {
        if (!selected && query !== 'devices') throw new Error('Device selection has not been verified.');
        if (selected && !['devices', 'model', 'fingerprint'].includes(query) && (!modelVerified || !fingerprintVerified)) throw new Error('Device identity has not been verified.');
        if (selected && !['devices', 'model', 'fingerprint', 'sdkVersion'].includes(query) && !sdkVerified) throw new Error('Android version has not been verified.');
        const args = readOnlyArguments(session, query, parameter);
        const before = remainingMilliseconds(session);
        if (!Number.isInteger(commandTimeoutMs) || commandTimeoutMs < 1 || before < 1) throw new Error('Verification deadline expired.');
        await validateIdentity();
        const remaining = remainingMilliseconds(session);
        if (remaining < 1) throw new Error('Verification deadline expired.');
        const timeoutMs = Math.min(remaining, commandTimeoutMs);
        let timer;
        let result;
        try {
          result = await Promise.race([
            executor(executable, Object.freeze([...args]), timeoutMs),
            new Promise((resolvePromise, reject) => { timer = setTimeout(() => reject(new Error('Read-only query timed out.')), timeoutMs); }),
          ]);
        } finally { clearTimeout(timer); }
        if (failed || remainingMilliseconds(session) < 1 || !result || result.status !== 0 || result.error != null ||
          (Object.hasOwn(result, 'timedOut') && result.timedOut !== false) ||
          (Object.hasOwn(result, 'truncated') && result.truncated !== false)) throw new Error('Incomplete command.');
        const stdout = decodeOutput(result.stdout, query === 'processCmdline');
        const stderr = decodeOutput(result.stderr);
        if (stderr.trim()) throw new Error('Unexpected command diagnostics.');
        if (query === 'devices') {
          const devices = parseConnectedDevices(stdout);
          if (devices.length !== 1 || devices[0].state !== 'device' || devices[0].serial !== session.approval.serial) throw new Error('Device identity is ambiguous or unauthorized.');
          selected = true;
          modelVerified = false;
          fingerprintVerified = false;
          sdkVerified = false;
        }
        if (query === 'model') {
          if (parseDeviceProperty(stdout) !== session.approval.model) throw new Error('Device model mismatch.');
          modelVerified = true;
        }
        if (query === 'fingerprint') {
          if (parseDeviceProperty(stdout) !== session.approval.buildFingerprint) throw new Error('Device fingerprint mismatch.');
          fingerprintVerified = true;
        }
        if (query === 'sdkVersion') {
          const sdk = parseAndroidSdk(stdout);
          if (sdk !== 35 || session.approval.expectedAndroidSdk !== sdk) throw new Error('Unsupported or unapproved Android version.');
          sdkVerified = true;
        }
        return stdout;
      } catch {
        failed = true;
        throw new Error('Read-only transport failed closed.');
      } finally { busy = false; }
    },
  });
}

export async function createLiveReadOnlyTransport({ enabled = false, approval, durationSeconds = 300, executable, executableSha256 } = {}) {
  if (enabled !== true) throw new Error('Real transport is disabled by default.');
  if (approval?.liveTransport !== true || typeof approval.authorizer !== 'string' || !approval.authorizer.trim() ||
      !Array.isArray(approval.authorizedQueries) || approval.authorizedQueries.length === 0 ||
      new Set(approval.authorizedQueries).size !== approval.authorizedQueries.length ||
      !/^[A-Fa-f0-9]{64}$/.test(executableSha256 || '') ||
      approval.executableSha256?.toUpperCase() !== executableSha256.toUpperCase() ||
      typeof executable !== 'string' || !isAbsolute(executable) || typeof approval.executablePath !== 'string' || !isAbsolute(approval.executablePath) ||
      (process.platform === 'win32' ? resolve(executable).toLowerCase() !== resolve(approval.executablePath).toLowerCase() : resolve(executable) !== resolve(approval.executablePath))) throw new Error('Explicit scoped live approval is required.');
  const session = createVerificationSession({ approval, durationSeconds });
  freezeNested(session.approval);
  const authorizedQueries = new Set(session.approval.authorizedQueries);
  const requiredName = process.platform === 'win32' ? 'adb.exe' : 'adb';
  const verified = await validateApprovedFile(executable, executableSha256, requiredName);
  const transport = transportCore({ session, executable: verified, executor: nativeExecutor, validateIdentity: async () => { await validateApprovedFile(verified, executableSha256, requiredName); } });
  const scoped = Object.freeze({
    session,
    async query(query, parameter, commandTimeoutMs) {
      if (!authorizedQueries.has(query)) throw new Error('Query is not covered by approval.');
      return transport.query(query, parameter, commandTimeoutMs);
    },
  });
  liveTransports.add(scoped);
  return scoped;
}

export function createFixtureReadOnlyTransport({ approval, durationSeconds = 300, utcNow, monotonicNow, executor }) {
  if (typeof executor !== 'function') throw new Error('An injected fixture executor is required.');
  const session = createVerificationSession({ approval, durationSeconds, utcNow, monotonicNow });
  const transport = transportCore({ session, executable: 'fixture-only', executor, validateIdentity: async () => {} });
  fixtureTransports.add(transport);
  return transport;
}

export function isFixtureReadOnlyTransport(transport) {
  return fixtureTransports.has(transport);
}

export function isLiveReadOnlyTransport(transport) {
  return liveTransports.has(transport);
}