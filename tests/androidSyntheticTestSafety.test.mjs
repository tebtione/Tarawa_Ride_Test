import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import {
  createMonotonicSession,
  decideDeviceAction,
  isWatchdogHeartbeatHealthy,
  sanitizeAndroidLogLine,
  AndroidSyntheticTestSupervisor,
  SYNTHETIC_PACKAGE,
} from '../ANDROID_SYNTHETIC_TEST_SUPERVISOR.mjs';

const watchdogScript = fileURLToPath(new URL('../ANDROID_SYNTHETIC_TEST_SUPERVISOR.mjs', import.meta.url));

function decision({ now, actionDeadline = 1000n, hardDeadline = 2000n, watchdogHealthy = true, action = 'tap' }) {
  return decideDeviceAction({
    nowMonotonicNs: now,
    actionDeadlineMonotonicNs: actionDeadline,
    hardDeadlineMonotonicNs: hardDeadline,
    watchdogHealthy,
    action,
  });
}

async function waitForState(statePath, predicate, timeoutMs = 5000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const state = await readFile(statePath, 'utf8').then(JSON.parse, () => null);
    if (state && predicate(state)) return state;
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 25));
  }
  throw new Error('Timed out waiting for watchdog state.');
}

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
});

test('independent watchdog force-stops only the synthetic package at a short mocked deadline', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'tarawa-synthetic-watchdog-'));
  let child;
  try {
    const startedMonotonicNs = process.hrtime.bigint();
    const clock = createMonotonicSession({ durationSeconds: 1, startedMonotonicNs });
    const sessionPath = join(directory, 'session.json');
    const session = {
      ...clock,
      sessionId: 'mock-short-session',
      serial: 'MOCK-DEVICE-NO-ADB',
      adbPath: 'MOCK-ADB-NOT-INVOKED',
      packageId: SYNTHETIC_PACKAGE,
      mockRunner: true,
    };
    await writeFile(sessionPath, JSON.stringify(session));
    child = spawn(process.execPath, [watchdogScript, '--watchdog', sessionPath], {
      stdio: 'ignore',
      windowsHide: true,
    });
    const ready = join(directory, 'watchdog-ready.json');
    await waitForState(ready, (state) => state.sessionId === session.sessionId);
    const statePath = join(directory, 'watchdog-state.json');
    const timedOutState = await waitForState(statePath, (state) => state.status === 'ACTION_DEADLINE_STOPPED');
    assert.equal(timedOutState.package, SYNTHETIC_PACKAGE);
    assert.equal(timedOutState.reason, 'ActionDeadlineExpired');
    assert.equal(timedOutState.timedOut, true);
    assert.ok(BigInt(timedOutState.actualStopMonotonicNs) >= BigInt(session.actionDeadlineMonotonicNs));

    await writeFile(join(directory, 'watchdog-stop.request'), 'authorized test cleanup');
    const cleaned = await waitForState(statePath, (state) => state.status === 'CLEANED');
    assert.equal(cleaned.package, SYNTHETIC_PACKAGE);
    assert.equal(session.liveFirebaseAuthorization, false);
    assert.equal(session.packageId, 'com.tarawaride.app.offline');
    assert.equal(session.packageId === 'com.tarawaride.app', false);
  } finally {
    if (child && child.exitCode === null) child.kill();
    await rm(directory, { recursive: true, force: true });
  }
});

test('a failed or missing timer cannot authorize a tap or a package change', () => {
  assert.equal(decision({ now: 500n, watchdogHealthy: false, action: 'tap' }).allowed, false);
  assert.equal(decision({ now: 500n, watchdogHealthy: false, action: 'installApproved' }).allowed, false);
  assert.equal(decision({ now: 500n, watchdogHealthy: false, action: 'forceStopO