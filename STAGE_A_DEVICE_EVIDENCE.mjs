import { createHash } from 'node:crypto';
import { classifyCleanupEvidence, isWatchdogHeartbeatHealthy } from './ANDROID_SYNTHETIC_TEST_SUPERVISOR.mjs';

const MAX_OUTPUT_BYTES = 64 * 1024;
const serialPattern = /^[A-Za-z0-9._:-]{1,128}$/;
const packagePattern = /^com\.tarawaride\.app(?:\.offline)?$/;
const validUtc = (value) => typeof value === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,7})?Z$/.test(value) && Number.isFinite(Date.parse(value));

export function boundedOutput(value) {
  if (typeof value !== 'string' || Buffer.byteLength(value, 'utf8') > MAX_OUTPUT_BYTES || value.includes('\0') || value.includes('\uFFFD')) {
    throw new Error('Invalid or oversized command output.');
  }
  const normalized = value.replace(/\r\n/g, '\n');
  if (/[\x01-\x08\x0b-\x1f\x7f]/.test(normalized)) throw new Error('Invalid command output control character.');
  return normalized;
}

export function parseConnectedDevices(output) {
  const text = boundedOutput(output);
  if (!text.endsWith('\n')) throw new Error('Truncated device enumeration.');
  const lines = text.split('\n');
  if (lines.shift() !== 'List of devices attached') throw new Error('Invalid device enumeration.');
  const devices = [];
  const seen = new Set();
  for (const line of lines) {
    if (!line.trim()) continue;
    const match = /^([A-Za-z0-9._:-]+)\s+(device|offline|unauthorized)(?:\s+[^\r\n]*)?$/.exec(line);
    if (!match || !serialPattern.test(match[1]) || seen.has(match[1])) throw new Error('Ambiguous device enumeration.');
    seen.add(match[1]);
    devices.push({ serial: match[1], state: match[2] });
  }
  return devices;
}

export function parsePackagePath(output) {
  const text = boundedOutput(output);
  if (!text.endsWith('\n')) throw new Error('Truncated package path.');
  const lines = text.split('\n').filter(Boolean);
  if (lines.length !== 1) throw new Error('Missing or ambiguous package path.');
  const match = /^package:(\/data\/app\/[A-Za-z0-9._+~/-]+\/base\.apk)$/.exec(lines[0]);
  if (!match || match[1].split('/').includes('..')) throw new Error('Invalid package path.');
  return match[1];
}

export function parsePackageUid(output, packageId) {
  if (!packagePattern.test(packageId)) throw new Error('Unapproved package.');
  const text = boundedOutput(output);
  if (!text.endsWith('\n')) throw new Error('Truncated package UID output.');
  const lines = text.split('\n').filter(Boolean);
  const matches = lines.map((line) => /^package:([^\s]+)\s+uid:(\d+)$/.exec(line));
  if (matches.some((match) => !match)) throw new Error('Malformed package UID output.');
  const selected = matches.filter((match) => match[1] === packageId);
  if (selected.length !== 1) throw new Error('Missing or ambiguous package UID.');
  const uid = Number(selected[0][2]);
  if (!Number.isSafeInteger(uid) || uid < 1) throw new Error('Invalid package UID.');
  return uid;
}

export function parseApkHash(output, expectedPath) {
  const text = boundedOutput(output);
  if (!text.endsWith('\n')) throw new Error('Truncated APK hash output.');
  const lines = text.split('\n').filter(Boolean);
  const match = lines.length === 1 && /^([a-fA-F0-9]{64})\s+\*?([^\s]+)$/.exec(lines[0]);
  if (!match || match[2] !== expectedPath) throw new Error('Incomplete APK hash evidence.');
  return match[1].toUpperCase();
}

export function parseProcessList(output, packageId = 'com.tarawaride.app.offline') {
  if (packageId !== 'com.tarawaride.app.offline') throw new Error('Unapproved package.');
  const text = boundedOutput(output);
  if (!text.endsWith('\n')) throw new Error('Truncated process listing.');
  const lines = text.split('\n').filter(Boolean);
  if (!/^\s*PID\s+UID\s+NAME\s*$/.test(lines.shift() || '') || lines.length === 0) throw new Error('Incomplete process listing.');
  const seen = new Set();
  const selected = [];
  for (const line of lines) {
    const match = /^\s*(\d+)\s+(\d+)\s+(\S+)\s*$/.exec(line);
    if (!match) throw new Error('Malformed process listing.');
    const pid = Number(match[1]);
    const uid = Number(match[2]);
    if (!Number.isSafeInteger(pid) || pid < 1 || !Number.isSafeInteger(uid) || uid < 0 || seen.has(pid)) throw new Error('Ambiguous process listing.');
    seen.add(pid);
    if (match[3] === packageId || match[3].startsWith(`${packageId}:`)) selected.push({ pid, uid, cmdline: match[3] });
  }
  return selected;
}

export function parseProcessInstance({ pid, packageUid, bootId, stat, status, cmdline }) {
  if (!Number.isSafeInteger(pid) || pid < 1 || !Number.isSafeInteger(packageUid) || packageUid < 1) throw new Error('Invalid process identity context.');
  const parsedBootId = parseBootId(bootId);
  const statText = boundedOutput(stat);
  const statusText = boundedOutput(status);
  if (!statText.endsWith('\n') || !statusText.endsWith('\n')) throw new Error('Truncated process identity output.');
  const statMatch = /^(\d+) \(([^\r\n]*)\) ([A-Za-z]) (.*)\n$/.exec(statText);
  if (!statMatch || Number(statMatch[1]) !== pid) throw new Error('Invalid process stat.');
  const fields = [statMatch[3], ...statMatch[4].trim().split(/\s+/)];
  const startTicks = fields[19];
  if (!/^[1-9]\d*$/.test(startTicks || '')) throw new Error('Missing process start time.');
  const uidLines = statusText.split('\n').filter((line) => /^Uid:\s/.test(line));
  const uidMatch = uidLines.length === 1 && /^Uid:\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s*$/.exec(uidLines[0]);
  if (!uidMatch || uidMatch.slice(1).some((value) => Number(value) !== packageUid)) throw new Error('Process UID mismatch.');
  if (typeof cmdline !== 'string' || Buffer.byteLength(cmdline) > 1024 || !cmdline.endsWith('\0') || cmdline.slice(0, -1).includes('\0')) throw new Error('Invalid process command line.');
  const processName = cmdline.slice(0, -1);
  if (processName !== 'com.tarawaride.app.offline' && !/^com\.tarawaride\.app\.offline:[A-Za-z0-9._-]+$/.test(processName)) throw new Error('Process package mismatch.');
  return { pid, uid: packageUid, startTicks, bootId: parsedBootId, packageId: 'com.tarawaride.app.offline', cmdline: processName };
}

export function parseNetworkEvidence({ airplane, wifi, mobile, bluetooth, connectivity, tethering, ipv4Routes, ipv6Routes, forwards, reverses, completenessAttested = false }) {
  if (completenessAttested !== true) throw new Error('Network snapshot completeness is not established.');
  const values = [airplane, wifi, mobile, bluetooth].map(parseDeviceProperty);
  if (values.some((value) => !['0', '1'].includes(value))) throw new Error('Incomplete radio evidence.');
  const network = boundedOutput(connectivity);
  const tether = boundedOutput(tethering);
  const routes = [boundedOutput(ipv4Routes), boundedOutput(ipv6Routes)];
  const mappings = [boundedOutput(forwards), boundedOutput(reverses)];
  if ([...routes, ...mappings].some((value) => value && !value.endsWith('\n'))) throw new Error('Truncated route or mapping evidence.');
    const defaultNetworks = [...network.matchAll(/^Active default network:\s*(\S+)\s*$/gmi)];
    const requestHeaders = [...network.matchAll(/^\s*Network Requests:\s*$/gmi)];
    const tetherLines = [...tether.matchAll(/^\s*(?:Tethered interfaces|Tethered):\s*\[([^\]\r\n]*)\]\s*$/gmi)];
    if (!network.endsWith('\n') || !tether.endsWith('\n') || defaultNetworks.length !== 1 || requestHeaders.length !== 1 || tetherLines.length !== 1) throw new Error('Incomplete network or tether evidence.');
    if (!/^(?:none|null)$/i.test(defaultNetworks[0][1]) || tetherLines[0][1].trim()) return { classification: 'FAIL' };
    const isolated = values.join(',') === '1,0,0,0' && !/^\s*NetworkAgentInfo\b/mi.test(network) && !/\b(?:VPN|TRANSPORT_VPN)\b/i.test(network) &&
    !/^\s*default(?:\s|$)/mi.test(routes.join('\n')) && mappings.every((value) => !value.trim());
  if (!isolated) return { classification: 'FAIL' };
  return { classification: 'PASS', airplaneMode: true, wifiDisabled: true, mobileDataDisabled: true, bluetoothDisabled: true,
    noDefaultNetwork: true, noDefaultRoute: true, noVpn: true, noTethering: true, noForwardMappings: true, noReverseMappings: true };
}

export function parseStrictEvidenceJson(text) {
  const input = boundedOutput(text).trim();
  let compact = '';
  let inString = false;
  let escaped = false;
  for (const character of input) {
    if (inString) {
      compact += character;
      if (escaped) escaped = false;
      else if (character === '\\') escaped = true;
      else if (character === '"') inString = false;
    } else if (character === '"') {
      inString = true;
      compact += character;
    } else if (!/\s/.test(character)) compact += character;
  }
  const parsed = JSON.parse(input);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || JSON.stringify(parsed) !== compact) throw new Error('Ambiguous evidence JSON.');
  return parsed;
}

export function parseWatchdogEvidence({ readyText, heartbeatText, stateText, observedBefore, observedAfter, expected, nowMonotonicNs }) {
  if (!expected || typeof nowMonotonicNs !== 'bigint' || !expected.evidenceSha256) throw new Error('Missing watchdog identity context.');
  const texts = { ready: readyText, heartbeat: heartbeatText, state: stateText };
  const records = {};
  for (const [name, text] of Object.entries(texts)) {
    if (typeof text !== 'string' || !/^[A-Fa-f0-9]{64}$/.test(expected.evidenceSha256[name] || '') ||
        createHash('sha256').update(text).digest('hex').toUpperCase() !== expected.evidenceSha256[name].toUpperCase()) throw new Error('Unverified watchdog evidence.');
    records[name] = parseStrictEvidenceJson(text);
  }
  const { ready, heartbeat, state } = records;
  for (const record of [ready, heartbeat, state]) {
    if (record.runId !== expected.runId || record.sessionId !== expected.runId || record.packageId !== 'com.tarawaride.app.offline' ||
        record.deviceIdentity?.serial !== expected.serial || record.deviceIdentity?.verified !== true || record.watchdogPid !== expected.pid ||
        record.processIdentity?.watchdog?.pid !== expected.pid || record.processIdentity.watchdog.runId !== expected.runId ||
        record.processIdentity.watchdog.instanceId !== expected.instanceId ||
        record.processIdentity.watchdog.startedMonotonicNs !== expected.startedMonotonicNs) throw new Error('Watchdog identity mismatch.');
  }
  const identity = (value) => value && value.pid === expected.pid && value.creationUtc === expected.creationUtc &&
    value.executableSha256 === expected.executableSha256 && value.commandLineSha256 === expected.commandLineSha256 &&
    value.ownerSid === expected.ownerSid && value.alive === true;
  if (!identity(observedBefore) || !identity(observedAfter) || !/^[A-F0-9]{64}$/.test(expected.executableSha256 || '') ||
      !/^[A-F0-9]{64}$/.test(expected.commandLineSha256 || '') || !/^S-1-(?:\d+-){1,14}\d+$/.test(expected.ownerSid || '') ||
      !validUtc(expected.creationUtc)) throw new Error('Local process identity is incomplete or changed.');
  const deadlines = ready.monotonicDeadlines;
  if (ready.status !== 'READY' || heartbeat.status !== state.status || heartbeat.cleanupFinalOutcome !== state.cleanupFinalOutcome ||
      heartbeat.cleanupVerified !== state.cleanupVerified || heartbeat.applicationProcessAbsent !== state.applicationProcessAbsent ||
      heartbeat.completionUtc !== state.completionUtc || heartbeat.completionMonotonicNs !== state.completionMonotonicNs ||
      !deadlines || JSON.stringify(deadlines) !== JSON.stringify(heartbeat.monotonicDeadlines) ||
      JSON.stringify(deadlines) !== JSON.stringify(state.monotonicDeadlines) ||
      !/^\d+$/.test(deadlines.startedMonotonicNs || '') || !/^\d+$/.test(deadlines.actionDeadlineMonotonicNs || '') ||
      !/^\d+$/.test(deadlines.hardDeadlineMonotonicNs || '') || !/^\d+$/.test(heartbeat.heartbeatMonotonicNs || '') ||
      !validUtc(heartbeat.heartbeatUtc) ||
      BigInt(deadlines.startedMonotonicNs) > BigInt(expected.startedMonotonicNs) ||
      BigInt(deadlines.actionDeadlineMonotonicNs) <= BigInt(expected.startedMonotonicNs) ||
      BigInt(deadlines.hardDeadlineMonotonicNs) < BigInt(deadlines.actionDeadlineMonotonicNs) ||
      nowMonotonicNs >= BigInt(deadlines.hardDeadlineMonotonicNs) ||
      BigInt(heartbeat.heartbeatMonotonicNs) < BigInt(expected.startedMonotonicNs) ||
      !isWatchdogHeartbeatHealthy({ nowMonotonicNs, heartbeatMonotonicNs: BigInt(heartbeat.heartbeatMonotonicNs), expectedInstanceId: expected.instanceId, heartbeatInstanceId: heartbeat.watchdogInstanceId }) ||
      ready.watchdogInstanceId !== expected.instanceId || ready.watchdogStartedMonotonicNs !== expected.startedMonotonicNs) throw new Error('Watchdog heartbeat or deadline is incomplete.');
  const cleanup = classifyCleanupEvidence(state, expected.runId);
  if (cleanup !== 'PASS') return { classification: cleanup };
  if (state.status !== 'CLEANED') throw new Error('Contradictory cleanup status.');
  if (!validUtc(state.completionUtc) || !/^\d+$/.test(state.completionMonotonicNs || '') || BigInt(state.completionMonotonicNs) < BigInt(expected.startedMonotonicNs) ||
      BigInt(state.completionMonotonicNs) > nowMonotonicNs) throw new Error('Invalid cleanup chronology.');
  return { classification: 'PASS' };
}

export function parseHistoricalCleanupEvidence({ stateText, expected }) {
  if (typeof stateText !== 'string' || !expected || !/^[A-Fa-f0-9]{64}$/.test(expected.stateSha256 || '') ||
      createHash('sha256').update(stateText).digest('hex').toUpperCase() !== expected.stateSha256.toUpperCase()) throw new Error('Unverified historical evidence.');
  const state = parseStrictEvidenceJson(stateText);
  if (state.runId !== expected.runId || state.packageId !== 'com.tarawaride.app.offline' ||
      state.deviceIdentity?.serial !== expected.serial || state.processIdentity?.watchdog?.pid !== expected.pid ||
      state.processIdentity.watchdog.instanceId !== expected.instanceId) throw new Error('Historical identity mismatch.');
  const cleanup = classifyCleanupEvidence(state, expected.runId);
  if (cleanup === 'PASS' && (!validUtc(state.completionUtc) || !/^[1-9]\d*$/.test(state.completionMonotonicNs || ''))) throw new Error('Malformed historical cleanup time.');
  return { cleanup, termination: 'INCONCLUSIVE' };
}

function exactSyntheticRecord(value, fields) {
  if (!value || typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype) throw new Error('Invalid synthetic record.');
  const descriptors = Object.getOwnPropertyDescriptors(value);
  if (Reflect.ownKeys(value).length !== fields.length || fields.some((field) => !Object.hasOwn(descriptors, field) || !Object.hasOwn(descriptors[field], 'value'))) throw new Error('Invalid synthetic record.');
  return Object.fromEntries(fields.map((field) => [field, descriptors[field].value]));
}

export function classifyStageB2SyntheticFixture(input) {
  const outcome = (simulation, reason) => Object.freeze({ classification: 'INCONCLUSIVE', simulation, reason });
  try {
    const root = exactSyntheticRecord(input, ['mode', 'expected', 'observed', 'completion', 'closure', 'cleanup']);
    if (root.mode !== 'SYNTHETIC_MOCK_ONLY') return outcome('REJECTED', 'WRONG_MODE');
    const expected = exactSyntheticRecord(root.expected, ['runId', 'parentPid', 'parentStart', 'childPid', 'childStart', 'parentSid', 'childSid', 'parentExecutableSha256', 'childExecutableSha256', 'argumentsSha256']);
    const observed = exactSyntheticRecord(root.observed, ['runId', 'parentPid', 'parentStart', 'childPid', 'childStart', 'childParentPid', 'childParentStart', 'parentSid', 'childSid', 'parentExecutableSha256', 'childExecutableSha256', 'argumentsSha256', 'parentHandle', 'childHandle', 'parentOpen', 'childOpen', 'handlesValid']);
    const completion = exactSyntheticRecord(root.completion, ['runId', 'childHandle', 'childPid', 'childStart', 'wait', 'exitQuerySucceeded', 'exitCode']);
    const closure = exactSyntheticRecord(root.closure, ['parentHandle', 'parentCloseCalls', 'parentCloseSucceeded', 'childHandle', 'childCloseCalls', 'childCloseSucceeded']);
    const cleanup = exactSyntheticRecord(root.cleanup, ['verified', 'interrupted', 'resourceViolation']);
    const pid = (value) => Number.isSafeInteger(value) && value > 0 && value <= 0xffffffff;
    const filetime = (value) => typeof value === 'string' && /^[1-9]\d{0,19}$/.test(value) && BigInt(value) <= 0xffffffffffffffffn;
    if (typeof expected.runId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(expected.runId) ||
        !pid(expected.parentPid) || !pid(expected.childPid) || expected.parentPid === expected.childPid ||
        !filetime(expected.parentStart) || !filetime(expected.childStart) || BigInt(expected.parentStart) >= BigInt(expected.childStart) ||
        typeof expected.parentSid !== 'string' || !/^S-1-(?:\d+-){1,14}\d+$/.test(expected.parentSid) ||
        typeof expected.childSid !== 'string' || !/^S-1-(?:\d+-){1,14}\d+$/.test(expected.childSid) ||
        typeof expected.parentExecutableSha256 !== 'string' || !/^[A-F0-9]{64}$/.test(expected.parentExecutableSha256) ||
        typeof expected.childExecutableSha256 !== 'string' || !/^[A-F0-9]{64}$/.test(expected.childExecutableSha256) ||
        typeof expected.argumentsSha256 !== 'string' || !/^[A-F0-9]{64}$/.test(expected.argumentsSha256)) return outcome('REJECTED', 'INVALID_CONTEXT');
    const identityFields = ['runId', 'parentPid', 'parentStart', 'childPid', 'childStart', 'parentSid', 'childSid', 'parentExecutableSha256', 'childExecutableSha256', 'argumentsSha256'];
    if (identityFields.some((field) => observed[field] !== expected[field]) || observed.childParentPid !== expected.parentPid ||
        observed.childParentStart !== expected.parentStart || observed.parentOpen !== 'OPENED' || observed.childOpen !== 'OPENED' || observed.handlesValid !== true ||
        typeof observed.parentHandle !== 'string' || !/^mock-parent-[a-z0-9]{1,32}$/.test(observed.parentHandle) ||
        typeof observed.childHandle !== 'string' || !/^mock-child-[a-z0-9]{1,32}$/.test(observed.childHandle)) return outcome('REJECTED', 'IDENTITY_MISMATCH');
    if (completion.runId !== expected.runId || completion.childHandle !== observed.childHandle || completion.childPid !== expected.childPid ||
        completion.childStart !== expected.childStart || completion.wait !== 'SIGNALED' || completion.exitQuerySucceeded !== true || completion.exitCode !== 0) return outcome('REJECTED', 'COMPLETION_UNVERIFIED');
    if (closure.parentHandle !== observed.parentHandle || closure.childHandle !== observed.childHandle || closure.parentCloseCalls !== 1 ||
        closure.childCloseCalls !== 1 || closure.parentCloseSucceeded !== true || closure.childCloseSucceeded !== true) return outcome('REJECTED', 'CLOSURE_UNVERIFIED');
    if (cleanup.verified !== true || cleanup.interrupted !== false || cleanup.resourceViolation !== false) return outcome('REJECTED', 'CLEANUP_OR_ISOLATION_UNVERIFIED');
    return outcome('CONSISTENT', 'RUNTIME_EVIDENCE_REQUIRED');
  } catch {
    return outcome('REJECTED', 'MALFORMED_FIXTURE');
  }
}

export function parseDeviceProperty(output) {
  const text = boundedOutput(output);
  if (!text.endsWith('\n')) throw new Error('Truncated device property.');
  const value = text.slice(0, -1);
  if (!value || value.length > 256 || /[\x00-\x1f\x7f]/.test(value) || value.trim() !== value) throw new Error('Malformed device property.');
  return value;
}

export function parseAndroidSdk(output) {
  const value = parseDeviceProperty(output);
  if (!/^[1-9]\d?$/.test(value)) throw new Error('Malformed Android SDK version.');
  return Number(value);
}

export function parseBootId(output) {
  const value = parseDeviceProperty(output);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) throw new Error('Invalid boot identity.');
  return value.toLowerCase();
}