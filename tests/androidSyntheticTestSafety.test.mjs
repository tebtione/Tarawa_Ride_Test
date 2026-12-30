import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import {
  createMonotonicSession,
  classifyCleanupEvidence,
  decideDeviceAction,
  isWatchdogHeartbeatHealthy,
  sanitizeAndroidLogLine,
  sanitizeUiXml,
  redactSensitiveText,
  selectSanitizedAndroidLogRecords,
  parseAndroidProcessLifecycleLine,
  parseSyntheticPidOutput,
  SyntheticProcessIdentityTracker,
  AndroidSyntheticTestSupervisor,
  SYNTHETIC_PACKAGE,
} from '../ANDROID_SYNTHETIC_TEST_SUPERVISOR.mjs';

const watchdogScript = fileURLToPath(new URL('../ANDROID_SYNTHETIC_TEST_SUPERVISOR.mjs', import.meta.url));

test('UI sanitizer emits only allowlisted structural boolean fields', () => {
  const xml = '<hierarchy rotation="0" extra="SYNTH_ROOT_941"><node text="SYNTH_TEXT_341" content-desc="SYNTH_DESC_517" resource-id="SYNTH_ID_773" clickable="true" checked="false" enabled="SYNTH_BAD_214"><node text="&#83;YNTH_ENCODED_628" custom="SYNTH_NESTED_927" selected="true"/></node></hierarchy>';
  const sanitized = sanitizeUiXml(xml);
  assert.equal(sanitized, '<hierarchy><node checked="false" clickable="true"><node selected="true"/></node></hierarchy>');
  assert.doesNotMatch(sanitized, /SYNTH|resource-id|content-desc|text=|custom|rotation/);
});

test('UI sanitizer rejects malformed, unsafe, oversized and unexpected XML without echoing input', () => {
  const inputs = [
    '<hierarchy><node text="SYNTH_BAD_XML_104">',
    '<hierarchy><node></hierarchy>',
    '<hierarchy><unexpected text="SYNTH_ELEMENT_337"/></hierarchy>',
    '<!DOCTYPE hierarchy [<!ENTITY x "SYNTH_ENTITY_481">]><hierarchy><node text="&x;"/></hierarchy>',
    `<hierarchy>${'<node>'.repeat(66)}${'</node>'.repeat(66)}</hierarchy>`,
    `<hierarchy>${'x'.repeat(1024 * 1024)}</hierarchy>`,
    null,
  ];
  for (const input of inputs) {
    assert.throws(() => sanitizeUiXml(input), (error) => error.message === 'UI XML rejected by the evidence sanitizer.');
  }
});

test('UI sanitizer does not print malformed synthetic input or parser diagnostics', () => {
  const script = "import { sanitizeUiXml } from './ANDROID_SYNTHETIC_TEST_SUPERVISOR.mjs'; try { sanitizeUiXml('<hierarchy><node text=\\\"SYNTH_STDERR_720\\\">'); } catch { process.stdout.write('rejected'); }";
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', script], { cwd: resolve('.'), encoding: 'utf8', windowsHide: true });
  assert.equal(result.status, 0);
  assert.equal(result.stdout, 'rejected');
  assert.equal(result.stderr, '');
});

test('disabled UI capture never invokes transport or changes evidence under failure and concurrency', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'tarawa-ui-denied-'));
  try {
    const existing = join(directory, 'existing-evidence.txt');
    await writeFile(existing, 'SYNTH_EXISTING_856', { flag: 'wx' });
    const baseline = await readdir(directory);
    let calls = 0;
    const supervisor = new AndroidSyntheticTestSupervisor({
      session: { sessionId: 'offline-ui-fixture', evidenceDirectory: directory },
      sessionPath: join(directory, 'session.json'),
      runner: () => { calls += 1; throw new Error('SYNTH_TRANSPORT_603'); },
    });
    const outputs = [existing, join(directory, 'missing', 'denied.xml'), '\0', ...Array.from({ length: 20 }, (_, index) => join(directory, `concurrent-${index}.xml`))];
    await Promise.all(outputs.map(async (outputPath) => {
      await assert.rejects(supervisor.runDeviceAction('dumpUi', { outputPath }), (error) => error.message === 'UI dump capture is disabled pending a verified evidence-safe mechanism.');
    }));
    assert.equal(calls, 0);
    assert.deepEqual(await readdir(directory), baseline);
    assert.equal(await readFile(existing, 'utf8'), 'SYNTH_EXISTING_856');
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

function decision({ now, actionDeadline = 1000n, hardDeadline = 2000n, watchdogHealthy = true, action = 'tap' }) {
  return decideDeviceAction({
    nowMonotonicNs: now,
    actionDeadlineMonotonicNs: actionDeadline,
    hardDeadlineMonotonicNs: hardDeadline,
    watchdogHealthy,
    action,
  });
}

async function waitForState(statePath, predicate, timeoutMs = 5000, child = null) {
  const started = Date.now();
  let lastStatus = 'UNAVAILABLE';
  while (Date.now() - started < timeoutMs) {
    const state = await readFile(statePath, 'utf8').then(JSON.parse, () => null);
    if (state && predicate(state)) return state;
    if (typeof state?.status === 'string' && /^[A-Z_]{1,40}$/.test(state.status)) lastStatus = state.status;
    if (['WATCHDOG_FAILED', 'CLEANUP_FAILED', 'HARD_DEADLINE_CLEANED'].includes(lastStatus)) {
      throw new Error(`Watchdog reached terminal state ${lastStatus} while waiting for the expected state.`);
    }
    if (child && (child.exitCode !== null || child.signalCode !== null)) {
      throw new Error(`Watchdog exited before the expected state (status=${lastStatus}, exit=${child.exitCode ?? 'signal'}, signal=${child.signalCode ?? 'none'}).`);
    }
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 25));
  }
  throw new Error(`Timed out waiting for watchdog state (status=${lastStatus}, exit=${child?.exitCode ?? 'none'}, signal=${child?.signalCode ?? 'none'}).`);
}

async function waitForChildExit(child, timeoutMs = 10000) {
  if (child.exitCode !== null || child.signalCode !== null) return { code: child.exitCode, signal: child.signalCode };
  return new Promise((resolvePromise, reject) => {
    const timer = setTimeout(() => {
      child.removeListener('close', onClose);
      reject(new Error('Mock watchdog did not terminate within the cleanup deadline.'));
    }, timeoutMs);
    function onClose(code, signal) {
      clearTimeout(timer);
      resolvePromise({ code, signal });
    }
    child.once('close', onClose);
  });
}

test('watchdog fixture reports an exited process without waiting for its deadline', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'tarawa-watchdog-wait-'));
  try {
    const statePath = join(directory, 'state.json');
    await writeFile(statePath, JSON.stringify({ status: 'RUNNING' }));
    await assert.rejects(waitForState(statePath, () => false, 5000, { exitCode: 17, signalCode: null }), /status=RUNNING, exit=17/);
  } finally {
    await rm(directory, { recursive: true, force: false });
  }
});

test('watchdog fixture reports terminal failure states without waiting for its deadline', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'tarawa-watchdog-terminal-'));
  try {
    const statePath = join(directory, 'state.json');
    await writeFile(statePath, JSON.stringify({ status: 'WATCHDOG_FAILED' }));
    await assert.rejects(waitForState(statePath, () => false, 5000), /terminal state WATCHDOG_FAILED/);
  } finally {
    await rm(directory, { recursive: true, force: false });
  }
});

test('watchdog fixture waits for actual child termination and retains the exit code', async () => {
  const child = spawn(process.execPath, ['-e', 'process.exitCode = 7'], { stdio: 'ignore', windowsHide: true });
  assert.deepEqual(await waitForChildExit(child), { code: 7, signal: null });
});

test('monotonic deadline allows active actions and rejects them at expiry', () => {
  const session = createMonotonicSession({
    durationSeconds: 25 * 60,
    startedMonotonicNs: 10_000n,
    startedUtc: new Date('2026-12-26T00:00:00.000Z'),
  });
  assert.equal(BigInt(session.actionDeadlineMonotonicNs), 1_500_000_010_000n);
  assert.equal(BigInt(session.hardDeadlineMonotonicNs), 1_800_000_010_000n);
  assert.equal(session.liveFirebaseAuthorization, false);
  assert.equal(decision({ now: 10_001n, actionDeadline: BigInt(session.actionDeadlineMonotonicNs), hardDeadline: BigInt(session.hardDeadlineMonotonicNs) }).allowed, true);
  const expired = decision({ now: BigInt(session.actionDeadlineMonotonicNs), actionDeadline: BigInt(session.actionDeadlineMonotonicNs), hardDeadline: BigInt(session.hardDeadlineMonotonicNs) });
  assert.equal(expired.allowed, false);
  assert.equal(expired.reason, 'ActionDeadlineExpired');
});

test('expired session permits only synthetic safety cleanup and verification', () => {
  for (const action of ['tap', 'launchSynthetic', 'installApproved', 'inputText', 'captureScreenshot']) {
    assert.equal(decision({ now: 1000n, action }).allowed, false, `${action} must be blocked after deadline`);
  }
  assert.equal(decision({ now: 1000n, action: 'forceStopSynthetic' }).allowed, true);
  assert.equal(decision({ now: 1000n, action: 'verifyCleanup' }).allowed, true);
  assert.equal(decision({ now: 1000n, action: 'readSyntheticPid' }).allowed, true);
  assert.equal(decision({ now: 2000n, action: 'readSyntheticPid' }).reason, 'HardDeadlineExpired');
  assert.equal(decision({ now: 1000n, action: 'forceStopOriginal' }).allowed, false);
  assert.equal(decision({ now: 1000n, action: 'uninstall' }).allowed, false);
  assert.equal(decision({ now: 1000n, action: 'clearAppData' }).allowed, false);
});

test('watchdog failure blocks new device actions before deadline', () => {
  assert.equal(decision({ now: 100n, watchdogHealthy: false, action: 'tap' }).reason, 'WatchdogUnavailable');
  assert.equal(decision({ now: 100n, watchdogHealthy: false, action: 'forceStopSynthetic' }).allowed, true);
  assert.equal(decision({ now: 100n, watchdogHealthy: false, action: 'verifyCleanup' }).allowed, true);
  assert.equal(decision({ now: 100n, watchdogHealthy: false, action: 'verifyIsolation' }).allowed, true);
});

test('stale or future watchdog heartbeat is unhealthy', () => {
  assert.equal(isWatchdogHeartbeatHealthy({ nowMonotonicNs: 2_000_000_000n, heartbeatMonotonicNs: 1_000_000_000n }), true);
  assert.equal(isWatchdogHeartbeatHealthy({ nowMonotonicNs: 5_000_000_000n, heartbeatMonotonicNs: 1_000_000_000n }), false);
  assert.equal(isWatchdogHeartbeatHealthy({ nowMonotonicNs: 1_000n, heartbeatMonotonicNs: 2_000n }), false);
  assert.equal(isWatchdogHeartbeatHealthy({ nowMonotonicNs: 1_000n, heartbeatMonotonicNs: null }), false);
  assert.equal(isWatchdogHeartbeatHealthy({ nowMonotonicNs: 1_100n, heartbeatMonotonicNs: 1_000n, expectedInstanceId: 'watchdog-a', heartbeatInstanceId: 'watchdog-b' }), false);
  assert.equal(isWatchdogHeartbeatHealthy({ nowMonotonicNs: 1_100n, heartbeatMonotonicNs: 1_000n, expectedInstanceId: 'watchdog-a', heartbeatInstanceId: 'watchdog-a' }), true);
});

test('Android logs are PID-filtered, privacy-redacted, and handle PID changes', () => {
  const first = '12-26 01:00:00.100 1111 1111 I Capacitor: test@example.test phone +15551234567 idToken=secret-token';
  const second = '12-26 01:00:00.200 2222 2222 E AndroidRuntime: FATAL EXCEPTION: main';
  const unrelated = '12-26 01:00:00.300 9999 9999 I Other: unrelated device detail';
  assert.equal(sanitizeAndroidLogLine(unrelated, new Set(['1111', '2222'])), null);
  const redacted = sanitizeAndroidLogLine(first, new Set(['1111']));
  assert.ok(redacted.includes('[REDACTED_EMAIL]'));
  assert.ok(redacted.includes('[REDACTED_NUMBER]'));
  assert.ok(redacted.includes('idToken=[REDACTED]'));
  const afterPidChange = sanitizeAndroidLogLine(second, new Set(['1111', '2222']));
  assert.match(afterPidChange, /AndroidRuntime: FATAL EXCEPTION/);
  assert.deepEqual(selectSanitizedAndroidLogRecords([first, second, unrelated], new Set(['1111'])).map((record) => record.pid), ['1111']);
  assert.deepEqual(selectSanitizedAndroidLogRecords([first, second, unrelated], new Set(['1111', '2222'])).map((record) => record.pid), ['1111', '2222']);
  const secrets = redactSensitiveText('Authorization: Bearer bearer-secret apiKey=api-secret cardNumber=4111 1111 1111 1111');
  assert.doesNotMatch(secrets, /bearer-secret|api-secret|4111/);
  assert.match(secrets, /REDACTED/);
});

test('process identity binds package lifecycle to the app PID and separates restarts/PID reuse', () => {
  const tracker = new SyntheticProcessIdentityTracker('run-pid-fixture');
  const started = '12-26 09:13:41.064 19407 19444 I ActivityManager: Start proc 25310:com.tarawaride.app.offline/u0a285 for next-top-activity';
  const otherApp = '12-26 09:13:42.064 19407 19444 I ActivityManager: Start proc 9208:com.example.unrelated/u0a100 for next-top-activity';
  const died = '12-26 09:14:01.000 19407 19444 I ActivityManager: Process 25310:com.tarawaride.app.offline/u0a285 (pid 25310) has died';

  assert.equal(parseAndroidProcessLifecycleLine(otherApp).belongsToPackage, false);
  assert.equal(parseAndroidProcessLifecycleLine(started).pid, '25310');
  tracker.observeLogLine(started);
  const first = tracker.get('25310');
  assert.equal(first.packageId, SYNTHETIC_PACKAGE);
  assert.equal(first.observedBy, 'activity-manager');
  assert.equal(tracker.get('9208'), null);

  tracker.observeLogLine(died);
  assert.equal(tracker.get('25310'), null);
  tracker.observeLogLine(otherApp);
  assert.equal(tracker.get('9208'), null);

  tracker.observePidSnapshot('25310');
  const restarted = tracker.get('25310');
  assert.equal(restarted.generation, 2);
  assert.notEqual(restarted.processInstanceId, first.processInstanceId);
  tracker.observePidSnapshot('');
  assert.equal(tracker.get('25310'), null);
  assert.deepEqual(parseSyntheticPidOutput('25310 25310 not-a-pid 0'), ['25310']);
  assert.equal(tracker.history[0].endedBy, 'activity-manager-death');
  assert.equal(tracker.history[1].endedBy, 'pidof-snapshot');

  const snapshotFirst = new SyntheticProcessIdentityTracker('run-pid-race');
  snapshotFirst.observePidSnapshot('25310');
  snapshotFirst.observeLogLine(started);
  assert.equal(snapshotFirst.get('25310').generation, 1);
  assert.equal(snapshotFirst.get('25310').observedBy, 'pidof+activity-manager');
  snapshotFirst.observeLogLine(started);
  assert.equal(snapshotFirst.get('25310').generation, 2);
  assert.equal(snapshotFirst.history[0].endedBy, 'process-restarted');

  const reusedPid = new SyntheticProcessIdentityTracker('run-pid-reuse');
  reusedPid.observeLogLine(started.replace('25310:', '9208:'));
  reusedPid.observeLogLine(otherApp);
  assert.equal(reusedPid.get('9208'), null);
  assert.equal(reusedPid.history[0].endedBy, 'pid-reused-by-unrelated-package');
});

test('independent watchdog force-stops only the synthetic package at a short mocked deadline', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'tarawa-synthetic-watchdog-'));
  let child;
  try {
    const startedMonotonicNs = process.hrtime.bigint();
    const clock = createMonotonicSession({ durationSeconds: 15, startedMonotonicNs });
    const sessionPath = join(directory, 'session.json');
    const session = {
      ...clock,
      sessionId: 'mock-short-session',
      serial: 'MOCK-DEVICE-NO-ADB',
      deviceIdentity: { verified: true, serial: 'MOCK-DEVICE-NO-ADB', model: 'Fixture', buildFingerprint: 'mock' },
      adbPath: 'MOCK-ADB-NOT-INVOKED',
      packageId: SYNTHETIC_PACKAGE,
      mockRunner: true,
    };
    await writeFile(sessionPath, JSON.stringify(session));
    child = spawn(process.execPath, [watchdogScript, '--watchdog', sessionPath], {
      stdio: 'ignore',
      windowsHide: true,
    });
    const ready = join(directory, `watchdog-ready-${session.sessionId}.json`);
    await waitForState(ready, (state) => state.sessionId === session.sessionId, 120000, child);
    const statePath = join(directory, `watchdog-state-${session.sessionId}.json`);
    const initialState = JSON.parse(await readFile(statePath, 'utf8'));
    assert.equal(initialState.status, 'RUNNING');
    assert.equal(initialState.runId, session.sessionId);
    assert.equal(initialState.packageId, SYNTHETIC_PACKAGE);
    assert.equal(initialState.cleanupAttempts.length, 0);
    assert.equal(initialState.deviceIdentity.verified, true);
    assert.equal(initialState.processIdentity.watchdog.runId, session.sessionId);
    assert.ok(initialState.processIdentity.watchdog.instanceId);
    const heartbeat = JSON.parse(await readFile(join(directory, `watchdog-heartbeat-${session.sessionId}.json`), 'utf8'));
    assert.equal(heartbeat.runId, session.sessionId);
    assert.equal(heartbeat.deviceIdentity.verified, true);
    assert.equal(heartbeat.packageId, SYNTHETIC_PACKAGE);
    assert.equal(heartbeat.processIdentity.watchdog.instanceId, initialState.processIdentity.watchdog.instanceId);
    assert.equal(heartbeat.monotonicDeadlines.hardDeadlineMonotonicNs, session.hardDeadlineMonotonicNs);
    assert.equal(heartbeat.cleanupFinalOutcome, 'NOT_STARTED');
    assert.ok(heartbeat.heartbeatUtc);
    const timedOutState = await waitForState(statePath, (state) => state.status === 'ACTION_DEADLINE_STOPPED', 120000, child);
    assert.equal(timedOutState.packageId, SYNTHETIC_PACKAGE);
    assert.equal(timedOutState.lastCleanupAttempt.reason, 'ActionDeadlineExpired');
    assert.equal(timedOutState.lastCleanupAttempt.timedOut, true);
    assert.ok(BigInt(timedOutState.lastCleanupAttempt.attemptCompletedMonotonicNs) >= BigInt(session.actionDeadlineMonotonicNs));
    assert.equal(timedOutState.cleanupVerified, true);
    assert.equal(timedOutState.applicationProcessAbsent, true);
    assert.equal(timedOutState.cleanupAttempts[0].package, SYNTHETIC_PACKAGE);

    await writeFile(join(directory, `watchdog-stop-${session.sessionId}.request`), 'authorized test cleanup');
    const cleaned = await waitForState(statePath, (state) => state.status === 'CLEANED', 120000, child);
    assert.equal(cleaned.packageId, SYNTHETIC_PACKAGE);
    assert.equal(classifyCleanupEvidence(cleaned, session.sessionId), 'PASS');
    assert.ok(cleaned.completionUtc);
    assert.ok(BigInt(cleaned.completionMonotonicNs) >= BigInt(session.actionDeadlineMonotonicNs));
    assert.ok((await readFile(join(directory, `watchdog-events-${session.sessionId}.jsonl`), 'utf8')).includes('cleanup-completed'));
    assert.equal(session.liveFirebaseAuthorization, false);
    assert.equal(session.packageId, 'com.tarawaride.app.offline');
    assert.equal(session.packageId === 'com.tarawaride.app', false);
    assert.deepEqual(await waitForChildExit(child), { code: 0, signal: null });
  } finally {
    if (child && child.exitCode === null && child.signalCode === null) child.kill();
    if (child) await waitForChildExit(child);
    await rm(directory, { recursive: true, force: true });
  }
});

test('supervisor finish persists a verified per-run cleanup completion record', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'tarawa-synthetic-finish-'));
  let child;
  try {
    const sessionId = 'mock-finish-session';
    const sessionPath = join(directory, 'session.json');
    const session = {
      ...createMonotonicSession({ durationSeconds: 20 }),
      sessionId,
      serial: 'MOCK-DEVICE-NO-ADB',
      deviceIdentity: { verified: true, serial: 'MOCK-DEVICE-NO-ADB', model: 'Fixture', buildFingerprint: 'mock' },
      packageId: SYNTHETIC_PACKAGE,
      adbPath: 'MOCK-ADB-NOT-INVOKED',
      evidenceDirectory: directory,
      mockRunner: true,
    };
    await writeFile(sessionPath, JSON.stringify(session));
    child = spawn(process.execPath, [watchdogScript, '--watchdog', sessionPath], { stdio: 'ignore', windowsHide: true });
    const readyPath = join(directory, `watchdog-ready-${sessionId}.json`);
    const ready = await waitForState(readyPath, (record) => record.sessionId === sessionId, 60000);
    const supervisor = new AndroidSyntheticTestSupervisor({ session, sessionPath, watchdogPid: ready.watchdogPid });

    const state = await supervisor.finish();
    assert.equal(state.status, 'CLEANED');
    assert.equal(classifyCleanupEvidence(state, sessionId), 'PASS');
    assert.equal(state.cleanupAttempts.length, 1);
    assert.equal(state.lastCleanupAttempt.reason, 'AuthorizedCleanup');
    assert.equal(state.applicationProcessAbsent, true);

    const finish = JSON.parse(await readFile(join(directory, `supervisor-finish-${sessionId}.json`), 'utf8'));
    assert.equal(finish.runId, sessionId);
    assert.equal(finish.status, 'PASS');
    assert.ok(finish.completedUtc);
    assert.ok(BigInt(finish.completionMonotonicNs) > 0n);
  } finally {
    if (child && child.exitCode === null) child.kill();
    await rm(directory, { recursive: true, force: true });
  }
});

test('unexpected watchdog termination fails closed', () => {
  assert.equal(decision({ now: 500n, watchdogHealthy: false, action: 'verifyCleanup' }).allowed, true);
  assert.equal(decision({ now: 500n, watchdogHealthy: false, action: 'tap' }).reason, 'WatchdogUnavailable');
  assert.equal(decision({ now: 500n, watchdogHealthy: false, action: 'forceStopSynthetic' }).allowed, true);
  assert.equal(decision({ now: 500n, watchdogHealthy: false, action: 'forceStopOriginal' }).allowed, false);
});

test('cleanup failure remains retry-only and never permits new UI actions', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'tarawa-synthetic-watchdog-cleanup-fail-'));
  let child;
  try {
    const startedMonotonicNs = process.hrtime.bigint();
    const clock = createMonotonicSession({ durationSeconds: 15, startedMonotonicNs });
    const sessionPath = join(directory, 'session.json');
    const session = {
      ...clock,
      sessionId: 'mock-cleanup-failure',
      serial: 'MOCK-DEVICE-NO-ADB',
      deviceIdentity: { verified: true, serial: 'MOCK-DEVICE-NO-ADB', model: 'Fixture', buildFingerprint: 'mock' },
      adbPath: 'MOCK-ADB-NOT-INVOKED',
      packageId: SYNTHETIC_PACKAGE,
      mockRunner: true,
      mockCleanupExitCode: 1,
    };
    await writeFile(sessionPath, JSON.stringify(session));
    child = spawn(process.execPath, [watchdogScript, '--watchdog', sessionPath], { stdio: 'ignore', windowsHide: true });
    const ready = join(directory, `watchdog-ready-${session.sessionId}.json`);
    await waitForState(ready, (state) => state.sessionId === session.sessionId, 60000);
    const statePath = join(directory, `watchdog-state-${session.sessionId}.json`);
    const failedState = await waitForState(statePath, (state) => state.status === 'CLEANUP_RETRYING', 60000);
    assert.equal(failedState.packageId, SYNTHETIC_PACKAGE);
    assert.equal(failedState.lastCleanupAttempt.succeeded, false);
    assert.equal(failedState.lastCleanupAttempt.result, 'FAILED');
    assert.equal(classifyCleanupEvidence(failedState, session.sessionId), 'INCONCLUSIVE');
    assert.ok(failedState.cleanupAttempts.length >= 1);
    assert.equal(decision({ now: 1000n, watchdogHealthy: true, action: 'tap' }).reason, 'ActionDeadlineExpired');
  } finally {
    if (child && child.exitCode === null) child.kill();
    await rm(directory, { recursive: true, force: true });
  }
});

test('unauthorized package identifier stops watchdog startup', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'tarawa-synthetic-watchdog-package-'));
  let child;
  try {
    const startedMonotonicNs = process.hrtime.bigint();
    const clock = createMonotonicSession({ durationSeconds: 1, startedMonotonicNs });
    const sessionPath = join(directory, 'session.json');
    await writeFile(sessionPath, JSON.stringify({
      ...clock,
      sessionId: 'unauthorized-package',
      serial: 'MOCK-DEVICE-NO-ADB',
      adbPath: 'MOCK-ADB-NOT-INVOKED',
      packageId: 'com.tarawaride.app',
      mockRunner: true,
      liveFirebaseAuthorization: false,
    }));
    child = spawn(process.execPath, [watchdogScript, '--watchdog', sessionPath], { stdio: 'ignore', windowsHide: true });
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 300));
    assert.equal(await readFile(join(directory, `watchdog-ready-unauthorized-package.json`), 'utf8').then(() => true, () => false), false);
    assert.equal(decision({ now: 100n, watchdogHealthy: false, action: 'launchSynthetic' }).reason, 'WatchdogUnavailable');
  } finally {
    if (child && child.exitCode === null) child.kill();
    await rm(directory, { recursive: true, force: true });
  }
});

test('a failed or missing timer cannot authorize a tap or a package change', () => {
  assert.equal(decision({ now: 500n, watchdogHealthy: false, action: 'tap' }).allowed, false);
  assert.equal(decision({ now: 500n, watchdogHealthy: false, action: 'installApproved' }).allowed, false);
  assert.equal(decision({ now: 500n, watchdogHealthy: false, action: 'forceStopOriginal' }).allowed, false);
});

test('empty PID-filtered logs are classified INCONCLUSIVE', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'tarawa-synthetic-empty-log-'));
  try {
    const supervisor = new AndroidSyntheticTestSupervisor({
      session: { sessionId: 'empty-log-fixture', evidenceDirectory: directory },
      sessionPath: join(directory, 'session.json'),
      watchdogPid: 0,
    });
    const result = await supervisor.stopSanitizedLogCapture();
    assert.equal(result.status, 'INCONCLUSIVE');
    assert.equal(result.lineCount, 0);
    assert.match(await readFile(result.path, 'utf8'), /INCONCLUSIVE/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('missing, mismatched, or incomplete cleanup evidence never passes', () => {
  assert.equal(classifyCleanupEvidence(null, 'run-1'), 'INCONCLUSIVE');
  const identity = { verified: true, serial: 'MOCK-DEVICE-NO-ADB' };
  assert.equal(classifyCleanupEvidence({ runId: 'run-2', packageId: SYNTHETIC_PACKAGE, deviceIdentity: identity, cleanupFinalOutcome: 'PASS', cleanupVerified: true, applicationProcessAbsent: true, completionUtc: 'x', completionMonotonicNs: '1' }, 'run-1'), 'INCONCLUSIVE');
  assert.equal(classifyCleanupEvidence({ runId: 'run-1', packageId: SYNTHETIC_PACKAGE, cleanupFinalOutcome: 'PASS', cleanupVerified: true, applicationProcessAbsent: true, completionUtc: 'x', completionMonotonicNs: '1' }, 'run-1'), 'INCONCLUSIVE');
  assert.equal(classifyCleanupEvidence({ runId: 'run-1', packageId: SYNTHETIC_PACKAGE, deviceIdentity: identity, cleanupFinalOutcome: 'INCOMPLETE' }, 'run-1'), 'INCONCLUSIVE');
  assert.equal(classifyCleanupEvidence({ runId: 'run-1', packageId: SYNTHETIC_PACKAGE, deviceIdentity: identity, cleanupFinalOutcome: 'FAIL' }, 'run-1'), 'FAIL');
  assert.equal(classifyCleanupEvidence({ runId: 'run-1', packageId: SYNTHETIC_PACKAGE, deviceIdentity: identity, cleanupFinalOutcome: 'PASS', cleanupVerified: true, applicationProcessAbsent: true, completionUtc: '2026-12-26T00:00:00.000Z', completionMonotonicNs: '10' }, 'run-1'), 'PASS');
});

test('device identity verifier rejects serial mismatch and incomplete metadata', async () => {
  const { verifyAdbDeviceIdentity } = await import('../ANDROID_SYNTHETIC_TEST_SUPERVISOR.mjs');
  assert.throws(() => verifyAdbDeviceIdentity({ expectedSerial: 'approved', adbSerial: 'other', model: 'Fixture', buildFingerprint: 'mock' }), /serial does not match/);
  assert.throws(() => verifyAdbDeviceIdentity({ expectedSerial: 'approved', adbSerial: 'approved', model: '', buildFingerprint: 'mock' }), /identity is incomplete/);
  const identity = verifyAdbDeviceIdentity({ expectedSerial: 'approved', adbSerial: 'approved', model: 'Fixture', buildFingerprint: 'mock' });
  assert.equal(identity.verified, true);
  assert.equal(identity.serial, 'approved');
  assert.ok(identity.verifiedUtc);
  assert.ok(BigInt(identity.verifiedMonotonicNs) > 0n);
});

test('production supervisor rejects unapproved devices and fixture watchdog mode', async () => {
  await assert.rejects(
    AndroidSyntheticTestSupervisor.start({
      serial: 'OTHER-DEVICE',
      adbPath: 'not-invoked',
      approvedApkPath: 'not-read',
      approvedSha256: '0'.repeat(64),
      ownerApprovalReference: 'explicit owner approval',
      evidenceDirectory: join(tmpdir(), 'unused-wrong-device'),
    }),
    /Only approved device/
  );
  await assert.rejects(
    AndroidSyntheticTestSupervisor.start({
      serial: 'ZD222N3P6S',
      adbPath: 'not-invoked',
      approvedApkPath: 'not-read',
      approvedSha256: '0'.repeat(64),
      ownerApprovalReference: 'explicit owner approval',
      evidenceDirectory: join(tmpdir(), 'unused-mock-device'),
      mockRunner: true,
    }),
    /fixture-only/
  );
});
