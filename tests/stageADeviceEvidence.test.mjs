import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { boundedOutput, classifyStageB2SyntheticFixture, parseAndroidSdk, parseApkHash, parseBootId, parseConnectedDevices, parseDeviceProperty, parseHistoricalCleanupEvidence, parseNetworkEvidence, parsePackagePath, parsePackageUid, parseProcessInstance, parseProcessList, parseStrictEvidenceJson, parseWatchdogEvidence } from '../STAGE_A_DEVICE_EVIDENCE.mjs';

const apkPath = '/data/app/~~mock/app.mock/base.apk';

function syntheticCompletionFixture() {
  const expected = { runId: '01234567-89ab-4cde-8f01-23456789abcd', parentPid: 101, parentStart: '133000000000000000', childPid: 202,
    childStart: '133000000000000001', parentSid: 'S-1-5-21-1-2-3-1000', childSid: 'S-1-5-21-1-2-3-1000', parentExecutableSha256: 'A'.repeat(64), childExecutableSha256: 'A'.repeat(64), argumentsSha256: 'B'.repeat(64) };
  return { mode: 'SYNTHETIC_MOCK_ONLY', expected,
    observed: { ...expected, childParentPid: expected.parentPid, childParentStart: expected.parentStart, parentHandle: 'mock-parent-1', childHandle: 'mock-child-1', parentOpen: 'OPENED', childOpen: 'OPENED', handlesValid: true },
    completion: { runId: expected.runId, childHandle: 'mock-child-1', childPid: expected.childPid, childStart: expected.childStart, wait: 'SIGNALED', exitQuerySucceeded: true, exitCode: 0 },
    closure: { parentHandle: 'mock-parent-1', parentCloseCalls: 1, parentCloseSucceeded: true, childHandle: 'mock-child-1', childCloseCalls: 1, childCloseSucceeded: true },
    cleanup: { verified: true, interrupted: false, resourceViolation: false } };
}

test('consistent synthetic process completion never authorizes a runtime PASS', () => {
  assert.deepEqual(classifyStageB2SyntheticFixture(syntheticCompletionFixture()), { classification: 'INCONCLUSIVE', simulation: 'CONSISTENT', reason: 'RUNTIME_EVIDENCE_REQUIRED' });
});

test('synthetic completion rejects non-string identity without coercing it', () => {
  const fixture = syntheticCompletionFixture();
  let coerced = false;
  fixture.expected.childSid = { toString() { coerced = true; return 'S-1-5-21-1-2-3-1000'; } };
  const result = classifyStageB2SyntheticFixture(fixture);
  assert.equal(result.classification, 'INCONCLUSIVE');
  assert.equal(result.simulation, 'REJECTED');
  assert.equal(coerced, false);
});

for (const [name, mutate] of [
  ['wrong mode', (fixture) => { fixture.mode = 'LIVE'; }],
  ['invalid run ID', (fixture) => { fixture.expected.runId = 'invalid'; }],
  ['incorrect child identity', (fixture) => { fixture.observed.childPid = 203; }],
  ['incorrect parent identity', (fixture) => { fixture.observed.childParentPid = 999; }],
  ['PID reuse with changed creation time', (fixture) => { fixture.completion.childStart = '133000000000000002'; }],
  ['parent creation timestamp mismatch', (fixture) => { fixture.observed.childParentStart = '133000000000000003'; }],
  ['unexpected parent executable', (fixture) => { fixture.observed.parentExecutableSha256 = 'C'.repeat(64); }],
  ['unexpected child executable', (fixture) => { fixture.observed.childExecutableSha256 = 'C'.repeat(64); }],
  ['unexpected arguments', (fixture) => { fixture.observed.argumentsSha256 = 'D'.repeat(64); }],
  ['wrong parent SID', (fixture) => { fixture.observed.parentSid = 'S-1-5-21-1-2-3-9999'; }],
  ['wrong child SID', (fixture) => { fixture.observed.childSid = 'S-1-5-21-1-2-3-9999'; }],
  ['parent handle access denied', (fixture) => { fixture.observed.parentOpen = 'ACCESS_DENIED'; }],
  ['child handle access denied', (fixture) => { fixture.observed.childOpen = 'ACCESS_DENIED'; }],
  ['invalid process handle', (fixture) => { fixture.observed.handlesValid = false; }],
  ['process timeout', (fixture) => { fixture.completion.wait = 'TIMEOUT'; }],
  ['failed exit query', (fixture) => { fixture.completion.exitQuerySucceeded = false; }],
  ['nonzero exit', (fixture) => { fixture.completion.exitCode = 1; }],
  ['still-active exit code', (fixture) => { fixture.completion.exitCode = 259; }],
  ['missing completion evidence', (fixture) => { delete fixture.completion.wait; }],
  ['handle closure failure', (fixture) => { fixture.closure.childCloseSucceeded = false; }],
  ['duplicate handle closure', (fixture) => { fixture.closure.parentCloseCalls = 2; }],
  ['handle mismatch at closure', (fixture) => { fixture.closure.childHandle = 'mock-child-other'; }],
  ['interrupted execution', (fixture) => { fixture.cleanup.interrupted = true; }],
  ['incomplete cleanup', (fixture) => { fixture.cleanup.verified = false; }],
  ['unauthorized resource access', (fixture) => { fixture.cleanup.resourceViolation = true; }],
  ['unexpected evidence field', (fixture) => { fixture.completion.extra = 'synthetic-only'; }],
]) {
  test(`synthetic completion rejects ${name} without runtime PASS`, () => {
    const fixture = syntheticCompletionFixture();
    mutate(fixture);
    const result = classifyStageB2SyntheticFixture(fixture);
    assert.equal(result.classification, 'INCONCLUSIVE');
    assert.equal(result.simulation, 'REJECTED');
  });
}

test('device enumeration accepts only complete unambiguous records', () => {
  assert.deepEqual(parseConnectedDevices('List of devices attached\r\nMOCK\tdevice product:fixture\r\n\r\n'), [{ serial: 'MOCK', state: 'device' }]);
  assert.deepEqual(parseConnectedDevices('List of devices attached\n'), []);
  assert.equal(parseConnectedDevices('List of devices attached\nMOCK unauthorized\n')[0].state, 'unauthorized');
  for (const output of ['', 'List of devices attached\nMOCK device\nMOCK offline\n', 'List of devices attached\nMOCK unknown\n', 'daemon started\nList of devices attached\n']) {
    assert.throws(() => parseConnectedDevices(output));
  }
});

test('package and APK parsers reject absent, duplicate and mismatched evidence', () => {
  assert.equal(parsePackagePath(`package:${apkPath}\n`), apkPath);
  assert.equal(parsePackageUid('package:com.tarawaride.app.offline uid:10001\n', 'com.tarawaride.app.offline'), 10001);
  assert.equal(parseApkHash(`${'A'.repeat(64)}  ${apkPath}\n`, apkPath), 'A'.repeat(64));
  assert.throws(() => parsePackagePath(''));
  assert.throws(() => parsePackagePath(`package:${apkPath}`));
  assert.throws(() => parsePackagePath(`package:${apkPath}\npackage:${apkPath}\n`));
  assert.throws(() => parsePackagePath('package:/data/app/../unsafe/base.apk\n'));
  assert.throws(() => parsePackageUid('package:com.tarawaride.app uid:10001\n', 'com.tarawaride.app.offline'));
  assert.throws(() => parsePackageUid('package:com.tarawaride.app.offline uid:10001\npackage:com.tarawaride.app.offline uid:10001\n', 'com.tarawaride.app.offline'));
  assert.throws(() => parseApkHash(`${'A'.repeat(64)}  /wrong\n`, apkPath));
});

test('raw output rejects oversized and malformed data', () => {
  assert.throws(() => boundedOutput('x'.repeat(65537)));
  assert.throws(() => boundedOutput('x\0y'));
  assert.throws(() => boundedOutput('\uFFFD'));
  assert.throws(() => boundedOutput('invalid\rcontrol'));
});

test('process identity requires matching package UID, boot ID, start ticks and command line', () => {
  const processes = parseProcessList('PID UID NAME\n1 0 init\n123 10001 com.tarawaride.app.offline\n');
  assert.deepEqual(processes, [{ pid: 123, uid: 10001, cmdline: 'com.tarawaride.app.offline' }]);
  const input = {
    pid: 123,
    packageUid: 10001,
    bootId: '01234567-89ab-cdef-0123-456789abcdef\n',
    stat: `123 (app) S ${Array(18).fill('0').join(' ')} 555\n`,
    status: 'Name:\tapp\nUid:\t10001\t10001\t10001\t10001\n',
    cmdline: 'com.tarawaride.app.offline\0',
  };
  assert.equal(parseProcessInstance(input).startTicks, '555');
  assert.throws(() => parseProcessList('PID UID NAME\n'));
  assert.throws(() => parseProcessList('PID UID NAME\n123 10001 com.tarawaride.app.offline\n123 10001 other\n'));
  assert.throws(() => parseProcessInstance({ ...input, status: 'Uid:\t10002\t10002\t10002\t10002\n' }));
  assert.throws(() => parseProcessInstance({ ...input, cmdline: 'other.package\0' }));
  assert.throws(() => parseProcessInstance({ ...input, stat: '123 (app) S 0\n' }));
  assert.throws(() => parseProcessInstance({ ...input, stat: input.stat.trimEnd() }));
  assert.throws(() => parseProcessInstance({ ...input, status: input.status.trimEnd() }));
});

test('network isolation requires multiple complete and noncontradictory sources', () => {
  const input = { airplane: '1\n', wifi: '0\n', mobile: '0\n', bluetooth: '0\n',
    connectivity: 'Active default network: none\nNetwork Requests:\n', tethering: 'Tethered interfaces: []\n',
    ipv4Routes: '', ipv6Routes: '', forwards: '', reverses: '', completenessAttested: true };
  assert.equal(parseNetworkEvidence(input).classification, 'PASS');
  assert.equal(parseNetworkEvidence({ ...input, ipv4Routes: 'default via 192.0.2.1\n' }).classification, 'FAIL');
  assert.equal(parseNetworkEvidence({ ...input, wifi: '1\n' }).classification, 'FAIL');
  assert.equal(parseNetworkEvidence({ ...input, connectivity: 'Active default network: 42\nNetwork Requests:\n' }).classification, 'FAIL');
  assert.equal(parseNetworkEvidence({ ...input, connectivity: `${input.connectivity}  NetworkAgentInfo active\n` }).classification, 'FAIL');
  assert.throws(() => parseNetworkEvidence({ ...input, connectivity: `${input.connectivity}Active default network: 42\n` }));
  assert.throws(() => parseNetworkEvidence({ ...input, connectivity: 'Active default network: none\n' }));
  assert.throws(() => parseNetworkEvidence({ ...input, completenessAttested: false }));
  assert.throws(() => parseNetworkEvidence({ ...input, tethering: '' }));
  assert.throws(() => parseNetworkEvidence({ ...input, mobile: 'null\n' }));
  assert.throws(() => parseNetworkEvidence({ ...input, mobile: '0' }));
  assert.throws(() => parseNetworkEvidence({ ...input, ipv4Routes: 'default via 192.0.2.1' }));
  assert.throws(() => parseNetworkEvidence({ ...input, forwards: 'MOCK tcp:123 tcp:456' }));
});

test('evidence JSON rejects duplicate keys, truncation and noncanonical ambiguity', () => {
  assert.deepEqual(parseStrictEvidenceJson('{\n  "runId": "fixture",\n  "value": 1\n}\n'), { runId: 'fixture', value: 1 });
  assert.throws(() => parseStrictEvidenceJson('{"value":1,"value":2}'));
  assert.throws(() => parseStrictEvidenceJson('{"value":'));
  assert.throws(() => parseStrictEvidenceJson('[]'));
});

test('watchdog records require matching process generation, fresh heartbeat, deadlines and cleanup', () => {
  const expected = { runId: 'fixture-run', serial: 'MOCK', pid: 4321, instanceId: 'instance', startedMonotonicNs: '80000000000',
    creationUtc: '2026-12-26T11:59:00Z', ownerSid: 'S-1-5-21-1-2-3-1000', executableSha256: 'A'.repeat(64), commandLineSha256: 'B'.repeat(64) };
  const common = { runId: expected.runId, sessionId: expected.runId, packageId: 'com.tarawaride.app.offline', watchdogPid: expected.pid,
    deviceIdentity: { serial: expected.serial, verified: true },
    processIdentity: { watchdog: { pid: expected.pid, runId: expected.runId, instanceId: expected.instanceId, startedMonotonicNs: expected.startedMonotonicNs } },
    monotonicDeadlines: { startedMonotonicNs: '79000000000', actionDeadlineMonotonicNs: '130000000000', hardDeadlineMonotonicNs: '150000000000' } };
  const readyText = JSON.stringify({ ...common, status: 'READY', watchdogInstanceId: expected.instanceId, watchdogStartedMonotonicNs: expected.startedMonotonicNs });
  const heartbeatText = JSON.stringify({ ...common, status: 'CLEANED', watchdogInstanceId: expected.instanceId, heartbeatMonotonicNs: '99000000000', heartbeatUtc: '2026-12-26T12:00:00Z',
    cleanupFinalOutcome: 'PASS', cleanupVerified: true, applicationProcessAbsent: true, completionUtc: '2026-12-26T12:00:00Z', completionMonotonicNs: '98000000000' });
  const stateText = JSON.stringify({ ...common, status: 'CLEANED', cleanupFinalOutcome: 'PASS', cleanupVerified: true, applicationProcessAbsent: true,
    completionUtc: '2026-12-26T12:00:00Z', completionMonotonicNs: '98000000000' });
  expected.evidenceSha256 = Object.fromEntries(Object.entries({ ready: readyText, heartbeat: heartbeatText, state: stateText }).map(([name, text]) => [name, createHash('sha256').update(text).digest('hex').toUpperCase()]));
  const observation = { pid: expected.pid, creationUtc: expected.creationUtc, ownerSid: expected.ownerSid, executableSha256: expected.executableSha256, commandLineSha256: expected.commandLineSha256, alive: true };
  const input = { readyText, heartbeatText, stateText, observedBefore: observation, observedAfter: observation, expected, nowMonotonicNs: 100_000_000_000n };
  assert.equal(parseWatchdogEvidence(input).classification, 'PASS');
  assert.throws(() => parseWatchdogEvidence({ ...input, observedAfter: { ...observation, creationUtc: '2026-12-26T12:00:00Z' } }));
  assert.throws(() => parseWatchdogEvidence({ ...input, observedAfter: { ...observation, ownerSid: 'S-1-5-21-1-2-3-1001' } }));
  assert.throws(() => parseWatchdogEvidence({ ...input, heartbeatText: '{}' }));
  assert.throws(() => parseWatchdogEvidence({ ...input, nowMonotonicNs: 105_000_000_000n }));
  assert.throws(() => parseWatchdogEvidence({ ...input, stateText: '' }));
  const contradictoryHeartbeat = JSON.stringify({ ...JSON.parse(heartbeatText), status: 'WATCHDOG_FAILED' });
  const contradictoryExpected = { ...expected, evidenceSha256: { ...expected.evidenceSha256,
    heartbeat: createHash('sha256').update(contradictoryHeartbeat).digest('hex').toUpperCase() } };
  assert.throws(() => parseWatchdogEvidence({ ...input, heartbeatText: contradictoryHeartbeat, expected: contradictoryExpected }));
});

test('historical cleanup records do not prove present process termination', () => {
  const stateText = JSON.stringify({ runId: 'old-run', packageId: 'com.tarawaride.app.offline',
    deviceIdentity: { serial: 'MOCK', verified: true }, processIdentity: { watchdog: { pid: 4321, instanceId: 'old-instance' } },
    cleanupFinalOutcome: 'PASS', cleanupVerified: true, applicationProcessAbsent: true, completionUtc: '2026-12-26T12:00:00Z', completionMonotonicNs: '123' });
  const expected = { runId: 'old-run', serial: 'MOCK', pid: 4321, instanceId: 'old-instance',
    stateSha256: createHash('sha256').update(stateText).digest('hex').toUpperCase() };
  assert.deepEqual(parseHistoricalCleanupEvidence({ stateText, expected }), { cleanup: 'PASS', termination: 'INCONCLUSIVE' });
  assert.throws(() => parseHistoricalCleanupEvidence({ stateText, expected: { ...expected, instanceId: 'reused-pid' } }));
  assert.throws(() => parseHistoricalCleanupEvidence({ stateText: '{}', expected }));
});

test('identity properties, Android version and boot ID require one complete line', () => {
  assert.equal(parseDeviceProperty('fixture model 5G\n'), 'fixture model 5G');
  assert.equal(parseAndroidSdk('35\n'), 35);
  assert.equal(parseBootId('01234567-89ab-cdef-0123-456789abcdef\n'), '01234567-89ab-cdef-0123-456789abcdef');
  for (const value of ['', '35', '35\n36\n', ' 35\n', '3\0\n']) assert.throws(() => parseAndroidSdk(value));
  assert.throws(() => parseBootId('01234567-89ab-cdef-0123-456789abcdef'));
});