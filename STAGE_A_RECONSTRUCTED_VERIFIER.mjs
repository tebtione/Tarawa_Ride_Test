import { createHash, randomUUID } from 'node:crypto';
import { link, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isWatchdogHeartbeatHealthy } from './ANDROID_SYNTHETIC_TEST_SUPERVISOR.mjs';

export const SYNTHETIC_PACKAGE = 'com.tarawaride.app.offline';
export const ORIGINAL_PACKAGE = 'com.tarawaride.app';
export const EXPECTED_APK_SHA256 = 'F954D5FA978C2700A2DE569C4C235936B68306DF02A6631C1A42CD7A3FFBA3E6';

const transports = new WeakSet();
const serialPattern = /^[A-Za-z0-9._:-]{1,128}$/;

export function createMockTransport(steps) {
  if (!Array.isArray(steps)) throw new TypeError('Mock steps are required.');
  const queue = steps.map((step) => structuredClone(step));
  const calls = [];
  const transport = Object.freeze({
    calls,
    async invoke(args) {
      calls.push([...args]);
      const step = queue.shift();
      if (!step || !Array.isArray(step.expectedArgs) || JSON.stringify(step.expectedArgs) !== JSON.stringify(args)) {
        throw new Error('Unexpected mock query or argument boundaries.');
      }
      if (step.neverCompletes) return new Promise(() => {});
      if (step.error) throw new Error('Mock command failed.');
      return { args: step.returnedArgs ?? [...args], status: step.status ?? 0, value: step.value };
    },
  });
  transports.add(transport);
  return transport;
}

export function createVerificationSession({ approval, durationSeconds, utcNow = () => new Date(), monotonicNow = () => process.hrtime.bigint() }) {
  const started = utcNow();
  const startNs = monotonicNow();
  if (!(started instanceof Date) || !Number.isFinite(started.getTime()) || typeof startNs !== 'bigint') throw new TypeError('Invalid clock.');
  if (!Number.isInteger(durationSeconds) || durationSeconds < 1 || durationSeconds > 300) throw new RangeError('Verification window must be 1 to 300 seconds.');
  if (!approval || approval.readOnly !== true || !serialPattern.test(approval.serial || '') ||
      typeof approval.model !== 'string' || !approval.model.trim() ||
      typeof approval.buildFingerprint !== 'string' || !approval.buildFingerprint.trim() ||
      typeof approval.reference !== 'string' || !approval.reference.trim() ||
      !/^\d{4}-\d\d-\d\dT.*(?:Z|[+-]\d\d:\d\d)$/.test(approval.startsAt || '') ||
      !/^\d{4}-\d\d-\d\dT.*(?:Z|[+-]\d\d:\d\d)$/.test(approval.expiresAt || '')) throw new Error('Fresh read-only approval is required.');
  const startsAt = Date.parse(approval.startsAt);
  const expiresAt = Date.parse(approval.expiresAt);
  if (!Number.isFinite(startsAt) || !Number.isFinite(expiresAt) || started.getTime() < startsAt ||
      started.getTime() >= expiresAt || expiresAt - startsAt > 300_000) throw new Error('Approval is not currently valid.');
  const windowMs = Math.min(durationSeconds * 1000, expiresAt - started.getTime());
  const approvalCopy = structuredClone(approval);
  if (approvalCopy.watchdog && typeof approvalCopy.watchdog === 'object') Object.freeze(approvalCopy.watchdog);
  let lastNs = startNs;
  const checkedMonotonicNow = () => {
    const current = monotonicNow();
    if (typeof current !== 'bigint' || current < lastNs) throw new Error('Invalid monotonic clock.');
    lastNs = current;
    return current;
  };
  return Object.freeze({
    runId: randomUUID(),
    startedUtc: started.toISOString(),
    startedMonotonicNs: startNs,
    deadlineNs: startNs + BigInt(windowMs) * 1_000_000n,
    approval: Object.freeze(approvalCopy),
    monotonicNow: checkedMonotonicNow,
    utcNow,
  });
}

export function remainingMilliseconds(session) {
  const remainingNs = session.deadlineNs - session.monotonicNow();
  return remainingNs <= 0n ? 0 : Number(remainingNs / 1_000_000n);
}

export function allowedQueryArgs(session, query, parameter) {
  const serial = session.approval.serial;
  if (!serialPattern.test(serial || '')) throw new Error('Invalid device serial.');
  const prefix = ['-s', serial, 'shell'];
  switch (query) {
    case 'devices': return ['devices', '-l'];
    case 'model': return [...prefix, 'getprop', 'ro.product.model'];
    case 'fingerprint': return [...prefix, 'getprop', 'ro.build.fingerprint'];
    case 'originalPackage': return [...prefix, 'pm', 'path', ORIGINAL_PACKAGE];
    case 'syntheticPackage': return [...prefix, 'pm', 'path', SYNTHETIC_PACKAGE];
    case 'process': return [...prefix, 'pidof', SYNTHETIC_PACKAGE];
    case 'network': return [...prefix, 'dumpsys', 'connectivity'];
    case 'installedApk':
      if (typeof parameter !== 'string' || !/^\/data\/app\/[A-Za-z0-9._+~/-]+\/base\.apk$/.test(parameter) || parameter.split('/').includes('..')) throw new Error('Invalid installed APK path.');
      return [...prefix, 'sha256sum', parameter];
    case 'watchdog':
      if (typeof parameter !== 'string' || parameter.length < 1 || parameter.length > 200 || /[\x00-\x1f]/.test(parameter)) throw new Error('Invalid local evidence label.');
      return ['local-mock-evidence', parameter];
    default: throw new Error('Unauthorized query.');
  }
}

export async function invokeMockReadOnly({ transport, session, query, args, parameter, commandTimeoutMs = 5000 }) {
  if (!transports.has(transport)) throw new Error('Only the built-in mock transport is permitted.');
  const allowedArgs = allowedQueryArgs(session, query, parameter);
  if (!Array.isArray(args) || !args.every((value) => typeof value === 'string') ||
      !Array.isArray(allowedArgs) || JSON.stringify(args) !== JSON.stringify(allowedArgs)) throw new Error('Unauthorized query.');
  const remaining = remainingMilliseconds(session);
  if (!Number.isInteger(commandTimeoutMs) || commandTimeoutMs < 1 || remaining < 1) throw new Error('Verification deadline expired.');
  const timeoutMs = Math.min(remaining, commandTimeoutMs);
  let timer;
  try {
    const result = await Promise.race([
      transport.invoke(Object.freeze([...args])),
      new Promise((resolve, reject) => { timer = setTimeout(() => reject(new Error('Mock query timed out.')), timeoutMs); }),
    ]);
    if (remainingMilliseconds(session) < 1) throw new Error('Verification deadline expired.');
    if (!result || result.status !== 0 || !Array.isArray(result.args) || JSON.stringify(result.args) !== JSON.stringify(args)) throw new Error('Incomplete or failed mock query.');
    return result.value;
  } finally {
    clearTimeout(timer);
  }
}

export function mockHeartbeatHealthy({ nowNs, heartbeatNs, expectedInstanceId, actualInstanceId }) {
  if (typeof nowNs !== 'bigint' || typeof heartbeatNs !== 'bigint' || !expectedInstanceId || !actualInstanceId) return false;
  return isWatchdogHeartbeatHealthy({ nowMonotonicNs: nowNs, heartbeatMonotonicNs: heartbeatNs, expectedInstanceId, heartbeatInstanceId: actualInstanceId });
}

function packageEvidence(value, packageId) {
  return value && value.packageId === packageId && Array.isArray(value.paths) &&
    value.paths.length === 1 && typeof value.paths[0] === 'string' && value.paths[0].length > 0 &&
    Number.isSafeInteger(value.uid) && value.uid > 0;
}

function processEvidence(value, expectedUid) {
  if (!value || !Array.isArray(value.processes)) return false;
  const seen = new Set();
  return value.processes.every((item) => {
    if (!item || !Number.isSafeInteger(item.pid) || item.pid < 1 || seen.has(item.pid) ||
        !Number.isSafeInteger(item.uid) || item.uid !== expectedUid ||
        typeof item.startTicks !== 'string' || !/^[1-9]\d*$/.test(item.startTicks) ||
        typeof item.bootId !== 'string' || !item.bootId || item.packageId !== SYNTHETIC_PACKAGE ||
        (item.cmdline !== SYNTHETIC_PACKAGE && !item.cmdline?.startsWith(`${SYNTHETIC_PACKAGE}:`))) return false;
    seen.add(item.pid);
    return true;
  });
}

function networkEvidence(value) {
  const required = ['airplaneMode', 'wifiDisabled', 'mobileDataDisabled', 'bluetoothDisabled', 'noDefaultNetwork', 'noDefaultRoute', 'noVpn', 'noTethering', 'noForwardMappings', 'noReverseMappings'];
  return value && required.every((key) => value[key] === true);
}

function watchdogEvidence(value, expected, serial, nowNs) {
  if (!value || !expected || !value.process || !value.heartbeat || !value.cleanup || !value.deadlines) return false;
  const process = value.process;
  const heartbeat = value.heartbeat;
  const cleanup = value.cleanup;
  if (!Number.isSafeInteger(expected.pid) || expected.pid < 1 || !expected.runId || !expected.instanceId ||
      !/^[1-9]\d*$/.test(expected.startedMonotonicNs || '') || process.alive !== true ||
      process.pid !== expected.pid || process.runId !== expected.runId || process.instanceId !== expected.instanceId ||
      process.startedMonotonicNs !== expected.startedMonotonicNs || heartbeat.runId !== expected.runId ||
      heartbeat.pid !== expected.pid || heartbeat.instanceId !== expected.instanceId ||
      !/^\d+$/.test(heartbeat.monotonicNs || '') || value.deadlines.runId !== expected.runId ||
      value.deadlines.startedMonotonicNs !== expected.startedMonotonicNs ||
      !/^\d+$/.test(value.deadlines.actionDeadlineNs || '') || !/^\d+$/.test(value.deadlines.hardDeadlineNs || '') ||
      BigInt(heartbeat.monotonicNs) < BigInt(expected.startedMonotonicNs) ||
      BigInt(value.deadlines.actionDeadlineNs) <= BigInt(expected.startedMonotonicNs) ||
      BigInt(value.deadlines.hardDeadlineNs) < BigInt(value.deadlines.actionDeadlineNs) ||
      nowNs >= BigInt(value.deadlines.hardDeadlineNs) ||
      cleanup.runId !== expected.runId || cleanup.serial !== serial || cleanup.packageId !== SYNTHETIC_PACKAGE ||
      cleanup.outcome !== 'PASS' || cleanup.verified !== true || cleanup.processAbsent !== true ||
      !/^\d+$/.test(cleanup.completedMonotonicNs || '') ||
      BigInt(cleanup.completedMonotonicNs) < BigInt(expected.startedMonotonicNs) ||
      BigInt(cleanup.completedMonotonicNs) > BigInt(heartbeat.monotonicNs)) return false;
  return mockHeartbeatHealthy({ nowNs, heartbeatNs: BigInt(heartbeat.monotonicNs), expectedInstanceId: expected.instanceId, actualInstanceId: heartbeat.instanceId });
}

export async function runMockVerification({ approval, durationSeconds = 300, transport, utcNow, monotonicNow, evidenceLabel = 'local watchdog evidence', commandTimeoutMs = 5000 }) {
  const session = createVerificationSession({ approval, durationSeconds, utcNow, monotonicNow });
  const checks = Object.fromEntries(['device', 'packages', 'installedApk', 'process', 'network', 'watchdog', 'cleanup'].map((name) => [name, 'INCONCLUSIVE']));
  const query = async (name, parameter) => invokeMockReadOnly({ transport, session, query: name, parameter, args: allowedQueryArgs(session, name, parameter), commandTimeoutMs });
  let processCount = null;
  try {
    const devices = await query('devices');
    if (!Array.isArray(devices) || devices.length !== 1 || devices[0]?.state !== 'device') throw new Error('Ambiguous device list.');
    if (devices[0].serial !== session.approval.serial) { checks.device = 'FAIL'; throw new Error('Device mismatch.'); }
    const model = await query('model');
    const fingerprint = await query('fingerprint');
    if (typeof model !== 'string' || typeof fingerprint !== 'string' || !model || !fingerprint) throw new Error('Missing device identity.');
    if (model !== session.approval.model || fingerprint !== session.approval.buildFingerprint) { checks.device = 'FAIL'; throw new Error('Device mismatch.'); }
    checks.device = 'PASS';

    const original = await query('originalPackage');
    const synthetic = await query('syntheticPackage');
    if (!packageEvidence(original, ORIGINAL_PACKAGE) || !packageEvidence(synthetic, SYNTHETIC_PACKAGE)) throw new Error('Missing or ambiguous package identity.');
    checks.packages = 'PASS';
    const installedApk = await query('installedApk', synthetic.paths[0]);
    if (!installedApk || typeof installedApk.sha256 !== 'string' || !/^[A-Fa-f0-9]{64}$/.test(installedApk.sha256)) throw new Error('Installed APK identity unavailable.');
    if (installedApk.sha256.toUpperCase() !== EXPECTED_APK_SHA256) { checks.installedApk = 'FAIL'; throw new Error('Installed APK mismatch.'); }
    checks.installedApk = 'PASS';

    const first = await query('process');
    const second = await query('process');
    if (!processEvidence(first, synthetic.uid) || !processEvidence(second, synthetic.uid)) throw new Error('Incomplete process evidence.');
    const normalize = (value) => [...value.processes].sort((left, right) => left.pid - right.pid).map(({ pid, uid, startTicks, bootId, packageId, cmdline }) => ({ pid, uid, startTicks, bootId, packageId, cmdline }));
    if (JSON.stringify(normalize(first)) !== JSON.stringify(normalize(second))) { checks.process = 'FAIL'; throw new Error('Process identity changed.'); }
    processCount = first.processes.length;
    checks.process = 'PASS';

    const network = await query('network');
    if (!network || typeof network !== 'object') throw new Error('Missing isolation evidence.');
    if (!networkEvidence(network)) {
      if (Object.values(network).includes(false)) checks.network = 'FAIL';
      throw new Error('Isolation evidence incomplete or failed.');
    }
    checks.network = 'PASS';

    const watchdog = await query('watchdog', evidenceLabel);
    if (!watchdogEvidence(watchdog, session.approval.watchdog, session.approval.serial, session.monotonicNow())) throw new Error('Incomplete watchdog or cleanup evidence.');
    if (processCount !== 0) { checks.cleanup = 'FAIL'; throw new Error('Cleanup conflicts with current process evidence.'); }
    checks.watchdog = 'PASS';
    checks.cleanup = 'PASS';
  } catch {
    if (!Object.values(checks).includes('FAIL')) checks.incomplete = 'INCONCLUSIVE';
  }
  const classification = Object.values(checks).includes('FAIL') ? 'FAIL' :
    ['device', 'packages', 'installedApk', 'process', 'network', 'watchdog', 'cleanup'].every((name) => checks[name] === 'PASS') ? 'PASS' : 'INCONCLUSIVE';
  return {
    schemaVersion: 1,
    reconstructed: true,
    simulationOnly: true,
    runId: session.runId,
    startedUtc: session.startedUtc,
    completedUtc: session.utcNow().toISOString(),
    classification,
    checks,
    processCount,
  };
}

export async function persistMockReport(report, directory, io = { writeFile, link, unlink }) {
  const checkNames = ['device', 'packages', 'installedApk', 'process', 'network', 'watchdog', 'cleanup', 'incomplete'];
  const fields = ['schemaVersion', 'reconstructed', 'simulationOnly', 'runId', 'startedUtc', 'completedUtc', 'classification', 'checks', 'processCount'];
  const isoUtc = (value) => typeof value === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
  if (!report || report.schemaVersion !== 1 || report.reconstructed !== true || report.simulationOnly !== true ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(report.runId || '') ||
      Object.keys(report).some((key) => !fields.includes(key)) || !report.checks || typeof report.checks !== 'object' ||
      Object.entries(report.checks).some(([key, value]) => !checkNames.includes(key) || !['PASS', 'FAIL', 'INCONCLUSIVE'].includes(value)) ||
      !['PASS', 'FAIL', 'INCONCLUSIVE'].includes(report.classification) ||
      (report.processCount !== null && (!Number.isSafeInteger(report.processCount) || report.processCount < 0)) ||
      !isoUtc(report.startedUtc) || !isoUtc(report.completedUtc) ||
      (report.checks.incomplete !== undefined && report.checks.incomplete !== 'INCONCLUSIVE') ||
      (report.classification === 'PASS' && (report.processCount !== 0 || report.checks.incomplete !== undefined ||
        !checkNames.slice(0, 7).every((key) => report.checks[key] === 'PASS'))) ||
      (report.classification === 'FAIL' && !Object.values(report.checks).includes('FAIL')) ||
      (report.classification === 'INCONCLUSIVE' && (report.checks.incomplete !== 'INCONCLUSIVE' || Object.values(report.checks).includes('FAIL')))) throw new Error('Invalid simulated report.');
  const fileName = `stage-a-mock-${report.runId}.json`;
  const reportPath = join(directory, fileName);
  const checksumPath = `${reportPath}.sha256.txt`;
  const json = `${JSON.stringify(report, null, 2)}\n`;
  const checksum = createHash('sha256').update(json).digest('hex').toUpperCase();
  for (const [path, content] of [[reportPath, json], [checksumPath, `${checksum}  ${fileName}\n`]]) {
    const temporary = `${path}.${randomUUID()}.tmp`;
    await io.writeFile(temporary, content, { flag: 'wx' });
    try { await io.link(temporary, path); } finally { await io.unlink(temporary); }
  }
  return { reportPath, checksumPath, checksum };
}

export async function runAndPersistMockVerification(options, directory, io) {
  let report;
  try {
    report = await runMockVerification(options);
  } catch {
    const recordedUtc = new Date().toISOString();
    report = {
      schemaVersion: 1,
      reconstructed: true,
      simulationOnly: true,
      runId: randomUUID(),
      startedUtc: recordedUtc,
      completedUtc: recordedUtc,
      classification: 'INCONCLUSIVE',
      checks: Object.fromEntries(['device', 'packages', 'installedApk', 'process', 'network', 'watchdog', 'cleanup', 'incomplete'].map((name) => [name, 'INCONCLUSIVE'])),
      processCount: null,
    };
  }
  try {
    const persisted = await persistMockReport(report, directory, io);
    return { classification: report.classification, report, persisted };
  } catch {
    return { classification: 'INCONCLUSIVE', reportPersisted: false, runId: report.runId };
  }
}