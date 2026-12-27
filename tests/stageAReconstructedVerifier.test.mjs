import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  allowedQueryArgs,
  createMockTransport,
  createVerificationSession,
  EXPECTED_APK_SHA256,
  invokeMockReadOnly,
  persistMockReport,
  remainingMilliseconds,
  runAndPersistMockVerification,
  runMockVerification,
  SYNTHETIC_PACKAGE,
} from '../STAGE_A_RECONSTRUCTED_VERIFIER.mjs';

const now = new Date('2026-12-26T12:00:00.000Z');
const nowNs = 100_000_000_000n;
const path = '/data/app/mock.synthetic/base.apk';
const label = 'local evidence #1; $(literal) with spaces';

function approval() {
  return {
    readOnly: true,
    reference: 'mock-approval',
    serial: 'MOCK-DEVICE',
    model: 'Moto G Power 5G 2024',
    buildFingerprint: 'mock/build:one',
    startsAt: '2026-12-26T11:59:00Z',
    expiresAt: '2026-12-26T12:04:00Z',
    watchdog: { pid: 4321, runId: 'old-run-fixture', instanceId: 'instance-fixture', startedMonotonicNs: '80000000000' },
  };
}

function setup() {
  const consent = approval();
  const clock = { utcNow: () => new Date(now), monotonicNow: () => nowNs };
  const session = createVerificationSession({ approval: consent, durationSeconds: 30, ...clock });
  const watchdog = {
    process: { ...consent.watchdog, alive: true },
    heartbeat: { runId: consent.watchdog.runId, pid: consent.watchdog.pid, instanceId: consent.watchdog.instanceId, monotonicNs: '99000000000' },
    deadlines: { runId: consent.watchdog.runId, startedMonotonicNs: consent.watchdog.startedMonotonicNs, actionDeadlineNs: '130000000000', hardDeadlineNs: '150000000000' },
    cleanup: { runId: consent.watchdog.runId, serial: consent.serial, packageId: SYNTHETIC_PACKAGE, outcome: 'PASS', verified: true, processAbsent: true, completedMonotonicNs: '98000000000' },
  };
  const values = [
    ['devices', undefined, [{ serial: consent.serial, state: 'device' }]],
    ['model', undefined, consent.model],
    ['fingerprint', undefined, consent.buildFingerprint],
    ['originalPackage', undefined, { packageId: 'com.tarawaride.app', paths: ['/data/app/mock.original/base.apk'], uid: 10002 }],
    ['syntheticPackage', undefined, { packageId: SYNTHETIC_PACKAGE, paths: [path], uid: 10001 }],
    ['installedApk', path, { sha256: EXPECTED_APK_SHA256 }],
    ['process', undefined, { processes: [] }],
    ['process', undefined, { processes: [] }],
    ['network', undefined, { airplaneMode: true, wifiDisabled: true, mobileDataDisabled: true, bluetoothDisabled: true, noDefaultNetwork: true, noDefaultRoute: true, noVpn: true, noTethering: true, noForwardMappings: true, noReverseMappings: true }],
    ['watchdog', label, watchdog],
  ];
  const steps = values.map(([query, parameter, value]) => ({ expectedArgs: allowedQueryArgs(session, query, parameter), value }));
  return { consent, clock, session, steps, watchdog };
}

async function run(fixture, options = {}) {
  const transport = createMockTransport(fixture.steps);
  const report = await runMockVerification({ approval: fixture.consent, durationSeconds: 30, transport, evidenceLabel: label, ...fixture.clock, ...options });
  return { report, transport };
}

test('complete mock verification forwards exact arguments and generates unique sanitized reports', async () => {
  const fixture = setup();
  const { report, transport } = await run(fixture);
  assert.equal(report.classification, 'PASS');
  assert.equal(report.simulationOnly, true);
  assert.deepEqual(transport.calls, fixture.steps.map((step) => step.expectedArgs));
  assert.deepEqual(transport.calls.at(-1), ['local-mock-evidence', label]);
  assert.equal(report.startedUtc, now.toISOString());
  assert.doesNotMatch(JSON.stringify(report), /MOCK-DEVICE|mock\/build|instance-fixture|\$\(literal\)/);
  assert.notEqual((await run(setup())).report.runId, report.runId);
});

test('dropped, reordered, malformed, or failed mock command arguments cannot pass', async () => {
  for (const change of [
    (step) => { step.returnedArgs = ['devices']; },
    (step) => { step.returnedArgs = ['-l', 'devices']; },
    (step) => { step.returnedArgs = 'devices -l'; },
    (step) => { step.status = 1; },
    (step) => { step.error = true; },
  ]) {
    const fixture = setup();
    change(fixture.steps[0]);
    assert.equal((await run(fixture)).report.classification, 'INCONCLUSIVE');
  }
});

test('time-zone offsets and wall-clock changes do not replace monotonic deadline enforcement', () => {
  const consent = approval();
  consent.startsAt = '2026-12-26T06:59:00-05:00';
  consent.expiresAt = '2026-12-26T07:04:00-05:00';
  let monotonic = nowNs;
  let wall = new Date(now);
  const session = createVerificationSession({ approval: consent, durationSeconds: 30, utcNow: () => wall, monotonicNow: () => monotonic });
  wall = new Date('2030-01-01T00:00:00Z');
  assert.equal(remainingMilliseconds(session), 30000);
  wall = new Date('2000-01-01T00:00:00Z');
  monotonic += 30_000_000_000n;
  assert.equal(remainingMilliseconds(session), 0);
  monotonic -= 1n;
  assert.throws(() => remainingMilliseconds(session), /monotonic/);
  assert.throws(() => createVerificationSession({ approval: consent, durationSeconds: 301, utcNow: () => now, monotonicNow: () => nowNs }));
});

test('expired deadline and timeout prevent any subsequent query', async () => {
  const fixture = setup();
  fixture.steps[0].neverCompletes = true;
  const { report, transport } = await run(fixture, { commandTimeoutMs: 5 });
  assert.equal(report.classification, 'INCONCLUSIVE');
  assert.equal(transport.calls.length, 1);
  const expired = { ...fixture.session, deadlineNs: nowNs };
  await assert.rejects(invokeMockReadOnly({ transport: createMockTransport([]), session: expired, query: 'devices', args: ['devices', '-l'] }), /deadline/);
});

test('no device, multiple devices, and wrong device cannot pass', async () => {
  for (const devices of [[], [{ serial: 'MOCK-DEVICE', state: 'device' }, { serial: 'SECOND', state: 'device' }], [{ serial: 'WRONG', state: 'device' }], null]) {
    const fixture = setup();
    fixture.steps[0].value = devices;
    assert.notEqual((await run(fixture)).report.classification, 'PASS');
  }
  const fixture = setup();
  fixture.steps[1].value = 'Wrong model';
  assert.equal((await run(fixture)).report.classification, 'FAIL');
});

test('missing or incorrect package and installed APK evidence cannot pass', async () => {
  for (const [index, value] of [[3, null], [3, { packageId: 'wrong', paths: [path] }], [4, { packageId: SYNTHETIC_PACKAGE, paths: [] }], [5, null], [5, { sha256: 'A'.repeat(64) }]]) {
    const fixture = setup();
    fixture.steps[index].value = value;
    assert.notEqual((await run(fixture)).report.classification, 'PASS');
  }
});

test('PID reuse, process restart, and malformed process attribution cannot pass', async () => {
  const process = { pid: 111, uid: 10001, startTicks: '123', bootId: 'boot-a', packageId: SYNTHETIC_PACKAGE, cmdline: SYNTHETIC_PACKAGE };
  for (const second of [{ ...process, startTicks: '124' }, { ...process, bootId: 'boot-b' }, { ...process, packageId: 'other.package' }, { ...process, uid: null }]) {
    const fixture = setup();
    fixture.steps[6].value = { processes: [process] };
    fixture.steps[7].value = { processes: [second] };
    assert.notEqual((await run(fixture)).report.classification, 'PASS');
  }
  const active = setup();
  active.steps[6].value = { processes: [process] };
  active.steps[7].value = { processes: [process] };
  assert.equal((await run(active)).report.classification, 'FAIL');
});

test('incomplete or failed network isolation cannot pass', async () => {
  for (const value of [null, {}, { airplaneMode: true }, { ...setup().steps[8].value, noVpn: false }]) {
    const fixture = setup();
    fixture.steps[8].value = value;
    assert.notEqual((await run(fixture)).report.classification, 'PASS');
  }
});

test('historical watchdog PID reuse, missing heartbeat or cleanup, and expired deadline cannot pass', async () => {
  for (const change of [
    (value) => { value.process.instanceId = 'reused-pid'; },
    (value) => { value.process.startedMonotonicNs = '81000000000'; },
    (value) => { delete value.heartbeat; },
    (value) => { delete value.cleanup; },
    (value) => { value.cleanup.runId = 'wrong-run'; },
    (value) => { value.cleanup.serial = 'wrong-device'; },
    (value) => { delete value.deadlines.actionDeadlineNs; },
    (value) => { value.deadlines.runId = 'wrong-run'; },
    (value) => { value.deadlines.hardDeadlineNs = '99000000000'; },
  ]) {
    const fixture = setup();
    change(fixture.steps[9].value);
    assert.notEqual((await run(fixture)).report.classification, 'PASS');
  }
});

test('unauthorized operations and arbitrary transports are rejected before invocation', async () => {
  const fixture = setup();
  assert.throws(() => allowedQueryArgs(fixture.session, 'force-stop'));
  assert.throws(() => allowedQueryArgs(fixture.session, 'installedApk', '/data/app/../unsafe/base.apk'));
  assert.throws(() => allowedQueryArgs(fixture.session, 'installedApk', '/data/app/x;rm/base.apk'));
  await assert.rejects(invokeMockReadOnly({ transport: { invoke() { throw new Error('must not run'); } }, session: fixture.session, query: 'devices', args: ['devices', '-l'] }), /mock transport/);
  const transport = createMockTransport([]);
  await assert.rejects(invokeMockReadOnly({ transport, session: fixture.session, query: 'devices', args: ['shell', 'force-stop', SYNTHETIC_PACKAGE] }), /Unauthorized/);
  assert.equal(transport.calls.length, 0);
});

test('fresh explicit read-only approval is required', () => {
  for (const change of [
    (value) => { value.readOnly = false; },
    (value) => { value.serial = 'device; bad'; },
    (value) => { value.expiresAt = '2026-12-26T11:59:00Z'; },
    (value) => { value.expiresAt = '2026-12-26T12:05:00Z'; },
    (value) => { value.startsAt = '2026-12-26T11:59:00'; },
    (value) => { value.buildFingerprint = ''; },
  ]) {
    const consent = approval();
    change(consent);
    assert.throws(() => createVerificationSession({ approval: consent, durationSeconds: 30, utcNow: () => now, monotonicNow: () => nowNs }));
  }
});

test('report persistence creates exclusive atomic files and matching external checksum', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'stage-a-reconstruction-'));
  try {
    const { report } = await run(setup());
    const persisted = await persistMockReport(report, directory);
    const bytes = await readFile(persisted.reportPath);
    const checksum = createHash('sha256').update(bytes).digest('hex').toUpperCase();
    assert.equal(checksum, persisted.checksum);
    assert.match(await readFile(persisted.checksumPath, 'utf8'), new RegExp(`^${checksum} `));
    await assert.rejects(persistMockReport(report, directory));
    assert.equal(createHash('sha256').update(await readFile(persisted.reportPath)).digest('hex').toUpperCase(), checksum);
    await assert.rejects(persistMockReport(report, directory, { writeFile: async () => { throw new Error('disk failure'); } }));
    await assert.rejects(persistMockReport({ ...report, rawEvidence: 'secret' }, directory));
    await assert.rejects(persistMockReport({ ...report, checks: { ...report.checks, incomplete: 'FAIL' } }, directory));
    await assert.rejects(persistMockReport({ ...report, processCount: 1 }, directory));
    const fixture = setup();
    const outcome = await runAndPersistMockVerification({ approval: fixture.consent, durationSeconds: 30, transport: createMockTransport(fixture.steps), evidenceLabel: label, ...fixture.clock }, directory, { writeFile: async () => { throw new Error('disk failure'); } });
    assert.equal(outcome.classification, 'INCONCLUSIVE');
    assert.equal(outcome.reportPersisted, false);
    const denied = setup();
    denied.consent.readOnly = false;
    const unusedTransport = createMockTransport(denied.steps);
    const deniedOutcome = await runAndPersistMockVerification({ approval: denied.consent, durationSeconds: 30, transport: unusedTransport, evidenceLabel: label, ...denied.clock }, directory);
    assert.equal(deniedOutcome.classification, 'INCONCLUSIVE');
    assert.equal(deniedOutcome.report.checks.device, 'INCONCLUSIVE');
    assert.equal(unusedTransport.calls.length, 0);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});