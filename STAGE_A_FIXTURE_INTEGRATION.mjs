import { createHash, randomUUID } from 'node:crypto';
import { link, unlink, writeFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { allowedQueryArgs, createMockTransport, remainingMilliseconds, runMockVerification } from './STAGE_A_RECONSTRUCTED_VERIFIER.mjs';
import { parseAndroidSdk, parseApkHash, parseBootId, parseConnectedDevices, parseDeviceProperty, parseNetworkEvidence, parsePackagePath, parsePackageUid, parseProcessInstance, parseProcessList, parseStrictEvidenceJson, parseWatchdogEvidence } from './STAGE_A_DEVICE_EVIDENCE.mjs';
import { isFixtureReadOnlyTransport, isLiveReadOnlyTransport } from './STAGE_A_READ_ONLY_TRANSPORT.mjs';
import { isLiveWindowsWatchdogInspector } from './STAGE_A_WINDOWS_WATCHDOG.mjs';

const LIVE_PARSER_PROFILE_VALIDATED = false;

async function evaluateParsedVerification({ transport, watchdog }) {
  const session = transport.session;
  const approval = session.approval;
  try {
    const devices = parseConnectedDevices(await transport.query('devices'));
    const model = parseDeviceProperty(await transport.query('model'));
    const fingerprint = parseDeviceProperty(await transport.query('fingerprint'));
    const sdk = parseAndroidSdk(await transport.query('sdkVersion'));
    if (sdk !== 35 || approval.expectedAndroidSdk !== sdk) throw new Error('Unsupported or unapproved Android version.');
    const bootId = parseBootId(await transport.query('bootId'));
    const originalPath = parsePackagePath(await transport.query('originalPackage'));
    const originalUid = parsePackageUid(await transport.query('originalUid'), 'com.tarawaride.app');
    const syntheticPath = parsePackagePath(await transport.query('syntheticPackage'));
    const syntheticUid = parsePackageUid(await transport.query('syntheticUid'), 'com.tarawaride.app.offline');
    if (syntheticUid === originalUid || syntheticPath === originalPath) throw new Error('Original and synthetic package identities are ambiguous.');
    const sha256 = parseApkHash(await transport.query('installedApk', syntheticPath), syntheticPath);
    const snapshot = async () => {
      const processes = parseProcessList(await transport.query('processList'));
      const verified = [];
      for (const process of processes) {
        if (process.uid !== syntheticUid) throw new Error('Package UID mismatch.');
        const instance = parseProcessInstance({ pid: process.pid, packageUid: syntheticUid, bootId: `${bootId}\n`,
          stat: await transport.query('processStat', process.pid), status: await transport.query('processStatus', process.pid),
          cmdline: await transport.query('processCmdline', process.pid) });
        if (instance.cmdline !== process.cmdline) throw new Error('Process listing and command line disagree.');
        verified.push(instance);
      }
      return { processes: verified };
    };
    const first = await snapshot();
    const second = await snapshot();
    if (parseBootId(await transport.query('bootId')) !== bootId) throw new Error('Device restarted during verification.');
    const network = parseNetworkEvidence({ airplane: await transport.query('airplane'), wifi: await transport.query('wifi'),
      mobile: await transport.query('mobile'), bluetooth: await transport.query('bluetooth'), connectivity: await transport.query('network'),
      tethering: await transport.query('tethering'), ipv4Routes: await transport.query('ipv4Routes'), ipv6Routes: await transport.query('ipv6Routes'),
      forwards: await transport.query('forwards'), reverses: await transport.query('reverses'), completenessAttested: isFixtureReadOnlyTransport(transport) });
    if (network.classification !== 'PASS') return { classification: 'FAIL', simulationOnly: true, runId: session.runId };
    parseConnectedDevices(await transport.query('devices'));
    await transport.query('model');
    await transport.query('fingerprint');
    if (parseAndroidSdk(await transport.query('sdkVersion')) !== sdk || parseBootId(await transport.query('bootId')) !== bootId) throw new Error('Device identity changed during verification.');
    const watchdogResult = parseWatchdogEvidence({ ...watchdog, nowMonotonicNs: session.monotonicNow() });
    if (watchdogResult.classification !== 'PASS') return { classification: watchdogResult.classification, simulationOnly: true, runId: session.runId };
    const ready = parseStrictEvidenceJson(watchdog.readyText);
    const heartbeat = parseStrictEvidenceJson(watchdog.heartbeatText);
    const state = parseStrictEvidenceJson(watchdog.stateText);
    const expected = watchdog.expected;
    const watchdogValue = {
      process: { pid: expected.pid, runId: expected.runId, instanceId: expected.instanceId, startedMonotonicNs: expected.startedMonotonicNs, alive: true },
      heartbeat: { runId: expected.runId, pid: expected.pid, instanceId: expected.instanceId, monotonicNs: heartbeat.heartbeatMonotonicNs },
      deadlines: { runId: expected.runId, startedMonotonicNs: expected.startedMonotonicNs,
        actionDeadlineNs: ready.monotonicDeadlines.actionDeadlineMonotonicNs, hardDeadlineNs: ready.monotonicDeadlines.hardDeadlineMonotonicNs },
      cleanup: { runId: expected.runId, serial: expected.serial, packageId: 'com.tarawaride.app.offline', outcome: 'PASS', verified: true,
        processAbsent: true, completedMonotonicNs: state.completionMonotonicNs },
    };
    const values = [
      ['devices', undefined, devices], ['model', undefined, model], ['fingerprint', undefined, fingerprint],
      ['originalPackage', undefined, { packageId: 'com.tarawaride.app', paths: [originalPath], uid: originalUid }],
      ['syntheticPackage', undefined, { packageId: 'com.tarawaride.app.offline', paths: [syntheticPath], uid: syntheticUid }],
      ['installedApk', syntheticPath, { sha256 }], ['process', undefined, first], ['process', undefined, second],
      ['network', undefined, network], ['watchdog', 'fixture watchdog evidence', watchdogValue],
    ];
    const remaining = Math.floor(remainingMilliseconds(session) / 1000);
    if (remaining < 1) throw new Error('Verification deadline expired.');
    const steps = values.map(([query, parameter, value]) => ({ expectedArgs: allowedQueryArgs(session, query, parameter), value }));
    return await runMockVerification({ approval, durationSeconds: remaining, transport: createMockTransport(steps),
      utcNow: session.utcNow, monotonicNow: session.monotonicNow, evidenceLabel: 'fixture watchdog evidence' });
  } catch {
    return { classification: 'INCONCLUSIVE', simulationOnly: true, runId: session.runId };
  }
}

export async function runParsedFixtureVerification(options) {
  if (!isFixtureReadOnlyTransport(options?.transport)) throw new Error('Only fixture transport is supported by this integration.');
  return evaluateParsedVerification(options);
}

export async function runLiveReadOnlyVerification({ transport, inspector } = {}) {
  if (!isLiveReadOnlyTransport(transport) || !isLiveWindowsWatchdogInspector(inspector, transport)) throw new Error('Approved live transport and local inspector are required.');
  if (!LIVE_PARSER_PROFILE_VALIDATED) return { runId: transport.session.runId, classification: 'INCONCLUSIVE', simulationOnly: false };
  try {
    const watchdog = await inspector.capture();
    const result = await evaluateParsedVerification({ transport, watchdog });
    const observedAfter = await inspector.observe();
    const finalWatchdog = parseWatchdogEvidence({ ...watchdog, observedAfter, nowMonotonicNs: transport.session.monotonicNow() });
    if (finalWatchdog.classification !== 'PASS' || remainingMilliseconds(transport.session) < 1) {
      return { runId: transport.session.runId, classification: 'INCONCLUSIVE', simulationOnly: false };
    }
    return { ...result, runId: transport.session.runId, simulationOnly: false };
  } catch {
    return { runId: transport.session.runId, classification: 'INCONCLUSIVE', simulationOnly: false };
  }
}

export async function persistParsedReport(report, directory, io = { writeFile, link, unlink }) {
  if (!report || typeof report.simulationOnly !== 'boolean' || !isAbsolute(directory) ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(report.runId || '')) throw new Error('Invalid report identity.');
  const names = ['device', 'packages', 'installedApk', 'process', 'network', 'watchdog', 'cleanup'];
  const checks = Object.fromEntries(names.map((name) => [name, ['PASS', 'FAIL', 'INCONCLUSIVE'].includes(report.checks?.[name]) ? report.checks[name] : 'INCONCLUSIVE']));
  const allPass = Object.values(checks).every((value) => value === 'PASS');
  const anyFail = Object.values(checks).includes('FAIL');
  const classification = report.classification === 'FAIL' && anyFail ? 'FAIL' :
    report.classification === 'PASS' && allPass && report.processCount === 0 ? 'PASS' : 'INCONCLUSIVE';
  const now = new Date().toISOString();
  const safe = { schemaVersion: 1, reconstructed: true, simulationOnly: report.simulationOnly, runId: report.runId,
    recordedUtc: now, classification, checks, processCount: Number.isSafeInteger(report.processCount) && report.processCount >= 0 ? report.processCount : null };
  const json = `${JSON.stringify(safe, null, 2)}\n`;
  const checksum = createHash('sha256').update(json).digest('hex').toUpperCase();
  const fileName = `stage-a-${report.runId}.json`;
  const reportPath = join(directory, fileName);
  const checksumPath = `${reportPath}.sha256.txt`;
  for (const [path, content] of [[reportPath, json], [checksumPath, `${checksum}  ${fileName}\n`]]) {
    const temporary = `${path}.${randomUUID()}.tmp`;
    await io.writeFile(temporary, content, { flag: 'wx', mode: 0o600 });
    try { await io.link(temporary, path); } finally { await io.unlink(temporary); }
  }
  return { classification, reportPath, checksumPath, checksum };
}

export async function runLiveAndPersist({ transport, inspector, directory, io } = {}) {
  const report = await runLiveReadOnlyVerification({ transport, inspector });
  try {
    return await persistParsedReport(report, directory, io);
  } catch {
    return { classification: 'INCONCLUSIVE', reportPersisted: false, runId: report.runId };
  }
}