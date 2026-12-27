import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { persistParsedReport, runLiveReadOnlyVerification, runParsedFixtureVerification } from '../STAGE_A_FIXTURE_INTEGRATION.mjs';
import { createFixtureReadOnlyTransport, readOnlyArguments } from '../STAGE_A_READ_ONLY_TRANSPORT.mjs';
import { EXPECTED_APK_SHA256 } from '../STAGE_A_RECONSTRUCTED_VERIFIER.mjs';

const now = new Date('2026-12-26T12:00:00Z');
const nowNs = 100_000_000_000n;
const apkPath = '/data/app/mock/base.apk';

function makeFixture(overrides = {}) {
  const expected = { runId: 'fixture-watchdog-run', serial: 'MOCK-ONLY', pid: 4321, instanceId: 'fixture-instance', startedMonotonicNs: '80000000000',
    creationUtc: '2026-12-26T11:59:00Z', executableSha256: 'A'.repeat(64), commandLineSha256: 'B'.repeat(64) };
  const approval = { readOnly: true, reference: 'fixture-approval', serial: expected.serial, model: 'fixture model',
    buildFingerprint: 'fixture/fingerprint', startsAt: '2026-12-26T11:59:00Z', expiresAt: '2026-12-26T12:04:00Z', watchdog: expected };
  const common = { runId: expected.runId, sessionId: expected.runId, packageId: 'com.tarawaride.app.offline', watchdogPid: expected.pid,
    deviceIdentity: { serial: expected.serial, verified: true },
    processIdentity: { watchdog: { pid: expected.pid, runId: expected.runId, instanceId: expected.instanceId, startedMonotonicNs: expected.startedMonotonicNs } },
    monotonicDeadlines: { startedMonotonicNs: '79000000000', actionDeadlineMonotonicNs: '130000000000', hardDeadlineMonotonicNs: '150000000000' } };
  const readyText = JSON.stringify({ ...common, watchdogInstanceId: expected.instanceId, watchdogStartedMonotonicNs: expected.startedMonotonicNs });
  const heartbeatText = JSON.stringify({ ...common, watchdogInstanceId: expected.instanceId, heartbeatMonotonicNs: '99000000000', heartbeatUtc: '2026-12-26T12:00:00Z' });
  const stateText = JSON.stringify({ ...common, cleanupFinalOutcome: 'PASS', cleanupVerified: true, applicationProcessAbsent: true,
    completionUtc: '2026-12-26T12:00:00Z', completionMonotonicNs: '98000000000' });
  expected.evidenceSha256 = Object.fromEntries(Object.entries({ ready: readyText, heartbeat: heartbeatText, state: stateText }).map(([name, text]) => [name, createHash('sha256').update(text).digest('hex').toUpperCase()]));
  const observation = { pid: expected.pid, creationUtc: expected.creationUtc, executableSha256: expected.executableSha256, commandLineSha256: expected.commandLineSha256, alive: true };
  const watchdog = { readyText, heartbeatText, stateText, observedBefore: observation, observedAfter: observation, expected };
  const responses = {
    devices: 'List of devices attached\nMOCK-ONLY device\n', model: 'fixture model\n', fingerprint: 'fixture/fingerprint\n',
    originalPackage: 'package:/data/app/original/base.apk\n', originalUid: 'package:com.tarawaride.app uid:10002\n',
    syntheticPackage: `package:${apkPath}\n`, syntheticUid: 'package:com.tarawaride.app.offline uid:10001\n',
    installedApk: `${EXPECTED_APK_SHA256}  ${apkPath}\n`, bootId: '01234567-89ab-cdef-0123-456789abcdef\n',
    processList: 'PID UID NAME\n1 0 init\n', airplane: '1\n', wifi: '0\n', mobile: '0\n', bluetooth: '0\n',
    network: 'Active default network: none\nNetwork Requests:\n', tethering: 'Tethered interfaces: []\n',
    ipv4Routes: '', ipv6Routes: '', forwards: '', reverses: '', ...overrides,
  };
  let transport;
  const calls = [];
  transport = createFixtureReadOnlyTransport({ approval, durationSeconds: 30, utcNow: () => now, monotonicNow: () => nowNs,
    executor: async (executable, args) => {
      calls.push({ executable, args: [...args] });
      const query = Object.keys(responses).find((name) => JSON.stringify(readOnlyArguments(transport.session, name, name === 'installedApk' ? apkPath : undefined)) === JSON.stringify(args));
      if (!query) throw new Error('Unexpected fixture command.');
      return { status: 0, stdout: responses[query], stderr: '' };
    } });
  return { transport, watchdog, calls };
}

test('synthetic raw output passes through parsers and verifier without a real executor', async () => {
  const fixture = makeFixture();
  const report = await runParsedFixtureVerification(fixture);
  assert.equal(report.classification, 'PASS');
  assert.equal(report.simulationOnly, true);
  assert.ok(fixture.calls.length > 10);
  assert.ok(fixture.calls.every((call) => call.executable === 'fixture-only'));
  assert.doesNotMatch(JSON.stringify(report), /MOCK-ONLY|fixture\/fingerprint/);
});

test('missing process output and failed isolation cannot become fixture PASS', async () => {
  assert.equal((await runParsedFixtureVerification(makeFixture({ processList: '' }))).classification, 'INCONCLUSIVE');
  assert.equal((await runParsedFixtureVerification(makeFixture({ wifi: '1\n' }))).classification, 'FAIL');
  assert.equal((await runParsedFixtureVerification(makeFixture({ syntheticUid: '' }))).classification, 'INCONCLUSIVE');
});

test('fixture integration rejects an arbitrary or real transport before querying it', async () => {
  let called = false;
  await assert.rejects(runParsedFixtureVerification({ transport: { query() { called = true; } } }), /fixture transport/);
  assert.equal(called, false);
  await assert.rejects(runLiveReadOnlyVerification({ transport: makeFixture().transport, inspector: {} }), /Approved live transport/);
});

test('synthetic report is sanitized, checksummed, exclusive and fails closed on write failure', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'stage-a-parsed-report-'));
  try {
    const report = await runParsedFixtureVerification(makeFixture());
    const persisted = await persistParsedReport({ ...report, secret: 'must-not-appear' }, directory);
    const text = await readFile(persisted.reportPath, 'utf8');
    assert.doesNotMatch(text, /must-not-appear|MOCK-ONLY|fixture\/fingerprint/);
    assert.equal(createHash('sha256').update(text).digest('hex').toUpperCase(), persisted.checksum);
    assert.match(await readFile(persisted.checksumPath, 'utf8'), new RegExp(persisted.checksum));
    await assert.rejects(persistParsedReport(report, directory));
    await assert.rejects(persistParsedReport(report, directory, { writeFile: async () => { throw new Error('injected failure'); } }));
    const bad = await persistParsedReport({ ...report, runId: crypto.randomUUID(), checks: { device: 'PASS' } }, directory);
    assert.equal(bad.classification, 'INCONCLUSIVE');
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});