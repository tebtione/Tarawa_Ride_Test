import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createFixtureReadOnlyTransport, createLiveReadOnlyTransport, isLiveReadOnlyTransport, readOnlyArguments } from '../STAGE_A_READ_ONLY_TRANSPORT.mjs';
import { createOfflineServerIdentityFixtureHarness } from '../STAGE_A_SERVER_IDENTITY_FIXTURE.mjs';
import { runLiveReadOnlyVerification } from '../STAGE_A_FIXTURE_INTEGRATION.mjs';
import { createLiveWindowsWatchdogInspector } from '../STAGE_A_WINDOWS_WATCHDOG.mjs';

const start = new Date('2026-12-26T12:00:00.000Z');
const approval = {
  readOnly: true,
  reference: 'fixture-reference',
  serial: 'MOCK-ONLY',
  model: 'fixture model with spaces',
  buildFingerprint: 'fixture/product:one',
  expectedAndroidSdk: 35,
  startsAt: '2026-12-26T11:59:00Z',
  expiresAt: '2026-12-26T12:04:00Z',
};

function identityScenario() {
  const identity = {
    serverInstanceId: '11111111-1111-4111-8111-111111111111',
    connectionId: '22222222-2222-4222-8222-222222222222',
    executableSha256: 'A'.repeat(64), pid: 123, creationTimeMs: 100,
    account: 'FIXTURE\\server', sid: 'S-1-5-21-1-2-3-1000', boundary: 'FIXTURE_ISOLATED',
  };
  const runId = '33333333-3333-4333-8333-333333333333';
  const requestId = '44444444-4444-4444-8444-444444444444';
  const evidence = (observedAtMs) => ({
    kind: 'SYNTHETIC_MOCK_ONLY', source: 'INDEPENDENT_OBSERVER_FIXTURE', runId, observedAtMs,
    connectionBinding: 'SIMULATED_BOUND', identity: { ...identity },
  });
  return {
    kind: 'SYNTHETIC_MOCK_ONLY', nowMs: 10000,
    authorization: {
      kind: 'SYNTHETIC_MOCK_ONLY', authorizationId: '55555555-5555-4555-8555-555555555555', runId,
      issuedAtMs: 9900, expiresAtMs: 14000, allowedOperations: ['deviceVisibility'],
      maxDurationMs: 1000, maxResponseBytes: 512, expectedIdentity: { ...identity },
    },
    openingEvidence: evidence(10000),
    requests: [{
      requestId, runId, operation: 'deviceVisibility', startedAtMs: 10010, finishedAtMs: 10030,
      outcome: 'completed', beforeEvidence: evidence(10005), afterEvidence: evidence(10025),
      completion: { kind: 'SYNTHETIC_MOCK_ONLY', source: 'INDEPENDENT_OBSERVER_FIXTURE', runId, requestId, observedAtMs: 10027 },
      response: { requestId, operation: 'deviceVisibility', status: 'OK', payload: { deviceCount: 1, fixtureLabel: 'SYNTHETIC_ONLY' } },
    }],
  };
}

test('offline server identity fixture remains inconclusive even when consistent', () => {
  const result = createOfflineServerIdentityFixtureHarness().evaluate(identityScenario());
  assert.deepEqual(result, { classification: 'INCONCLUSIVE', simulation: 'CONSISTENT', reason: 'RUNTIME_EVIDENCE_REQUIRED' });
  assert.equal(isLiveReadOnlyTransport(result), false);
});

const rejectedIdentityCases = [
  ['incorrect executable identity', (value) => { value.openingEvidence.identity.executableSha256 = 'B'.repeat(64); }],
  ['incorrect account identity', (value) => { value.openingEvidence.identity.account = 'FIXTURE\\other'; }],
  ['incorrect account SID', (value) => { value.openingEvidence.identity.sid = 'S-1-5-21-1-2-3-1001'; }],
  ['PID substitution', (value) => { value.openingEvidence.identity.pid = 124; }],
  ['PID reuse with changed creation time', (value) => { value.openingEvidence.identity.creationTimeMs++; }],
  ['stale server evidence', (value) => { value.openingEvidence.observedAtMs = 8000; }],
  ['unexpected server restart', (value) => { value.requests[0].afterEvidence.identity.serverInstanceId = '66666666-6666-4666-8666-666666666666'; }],
  ['connection substitution', (value) => { value.requests[0].afterEvidence.identity.connectionId = '77777777-7777-4777-8777-777777777777'; }],
  ['missing isolation evidence', (value) => { delete value.openingEvidence.identity.boundary; }],
  ['self-reported process evidence', (value) => { value.openingEvidence.source = 'SERVER_SELF_REPORT'; }],
  ['mock evidence presented as runtime evidence', (value) => { value.openingEvidence.kind = 'RUNTIME'; }],
  ['missing connection binding', (value) => { value.openingEvidence.connectionBinding = 'UNVERIFIED'; }],
  ['stale authorization', (value) => { value.nowMs = value.authorization.expiresAtMs; }],
  ['unauthorized operation', (value) => { value.requests[0].operation = 'install'; }],
  ['oversized response', (value) => { value.requests[0].response.payload.fixtureLabel = 'X'.repeat(1000); }],
  ['malformed response', (value) => { value.requests[0].response.extra = true; }],
  ['non-scalar response field', (value) => { value.requests[0].response.payload.deviceCount = { toJSON() { throw new Error('must not serialize'); } }; }],
  ['incorrect response request identifier', (value) => { value.requests[0].response.requestId = '88888888-8888-4888-8888-888888888888'; }],
  ['transport timeout', (value) => { value.requests[0].outcome = 'timeout'; }],
  ['deadline exceeded despite completion', (value) => { value.requests[0].finishedAtMs = 12000; }],
  ['interrupted operation', (value) => { value.requests[0].outcome = 'interrupted'; }],
  ['missing completion evidence', (value) => { value.requests[0].completion = null; }],
  ['mismatched completion request', (value) => { value.requests[0].completion.requestId = '88888888-8888-4888-8888-888888888888'; }],
  ['missing post-operation identity', (value) => { value.requests[0].afterEvidence = null; }],
  ['missing opening observer evidence', (value) => { value.openingEvidence = null; }],
  ['future observer evidence', (value) => { value.requests[0].beforeEvidence.observedAtMs = 10011; }],
  ['unauthorized operation in approval', (value) => { value.authorization.allowedOperations = ['rideLifecycle']; }],
  ['unexpected response operation', (value) => { value.requests[0].response.operation = 'launch'; }],
  ['runtime-labelled authorization', (value) => { value.authorization.kind = 'RUNTIME'; }],
];

for (const [label, mutate] of rejectedIdentityCases) {
  test(`offline server identity fixture rejects ${label}`, () => {
    const scenario = identityScenario();
    mutate(scenario);
    assert.deepEqual(createOfflineServerIdentityFixtureHarness().evaluate(scenario),
      { classification: 'INCONCLUSIVE', simulation: 'REJECTED', reason: 'INVALID_FIXTURE' });
  });
}

test('offline server identity fixture rejects authorization and request replay within its ledger', () => {
  const harness = createOfflineServerIdentityFixtureHarness();
  const scenario = identityScenario();
  assert.equal(harness.evaluate(scenario).simulation, 'CONSISTENT');
  assert.equal(harness.evaluate(scenario).simulation, 'REJECTED');
  const newAuthorization = structuredClone(scenario);
  newAuthorization.authorization.authorizationId = '99999999-9999-4999-8999-999999999999';
  assert.equal(harness.evaluate(newAuthorization).simulation, 'REJECTED');
  const newRun = structuredClone(scenario);
  const newRunId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  newRun.authorization.authorizationId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  newRun.authorization.runId = newRunId;
  newRun.openingEvidence.runId = newRunId;
  newRun.requests[0].runId = newRunId;
  newRun.requests[0].beforeEvidence.runId = newRunId;
  newRun.requests[0].afterEvidence.runId = newRunId;
  newRun.requests[0].completion.runId = newRunId;
  assert.equal(harness.evaluate(newRun).simulation, 'REJECTED');
});

test('offline visibility model rejects installation, launch, force-stop and ride actions', () => {
  for (const operation of ['install', 'launch', 'forceStop', 'clearData', 'rideLifecycle']) {
    const scenario = identityScenario();
    scenario.requests[0].operation = operation;
    assert.equal(createOfflineServerIdentityFixtureHarness().evaluate(scenario).simulation, 'REJECTED');
  }
});

test('synthetic identity cannot activate the live gate or compatibility-wrapper path', async () => {
  const scenario = identityScenario();
  const fixture = createOfflineServerIdentityFixtureHarness();
  const result = fixture.evaluate(scenario);
  assert.equal(isLiveReadOnlyTransport(fixture), false);
  await assert.rejects(runLiveReadOnlyVerification({ transport: fixture, inspector: result }), /Approved live transport/);
  const now = Date.now();
  const executable = join(process.cwd(), 'synthetic-only-adb.exe');
  const consent = { ...approval, startsAt: new Date(now - 1000).toISOString(), expiresAt: new Date(now + 60000).toISOString(),
    liveTransport: true, authorizer: 'fixture-authorizer', authorizedQueries: ['devices'], executablePath: executable,
    executableSha256: 'A'.repeat(64), serverEvidence: scenario.openingEvidence, fixtureResult: result, serverIsolationVerified: true };
  await assert.rejects(createLiveReadOnlyTransport({ enabled: true, approval: consent, executable, executableSha256: 'A'.repeat(64) }), /server isolation/);
});

function fixture(replacements = {}) {
  const calls = [];
  const outputs = [
    'List of devices attached\nMOCK-ONLY device product:fixture\n',
    `${approval.model}\n`,
    `${approval.buildFingerprint}\n`,
    '35\n',
    'package:/data/app/fixture/base.apk\n',
  ];
  let time = 10_000_000_000n;
  const transport = createFixtureReadOnlyTransport({
    approval,
    durationSeconds: 30,
    utcNow: () => start,
    monotonicNow: () => time,
    executor: async (executable, args, timeoutMs) => {
      calls.push({ executable, args: [...args], timeoutMs });
      const step = calls.length - 1;
      return { status: 0, stdout: outputs[step], stderr: '', ...replacements[step] };
    },
  });
  return { transport, calls, setTime: (value) => { time = value; } };
}

async function select(transport) {
  await transport.query('devices');
  await transport.query('model');
  await transport.query('fingerprint');
  await transport.query('sdkVersion');
}

test('fixture executor receives exact fixed argument boundaries and bounded timeouts', async () => {
  const { transport, calls } = fixture();
  await select(transport);
  await transport.query('syntheticPackage', undefined, 1200);
  assert.deepEqual(calls.map((call) => call.args), [
    ['devices', '-l'],
    ['-s', 'MOCK-ONLY', 'shell', 'getprop', 'ro.product.model'],
    ['-s', 'MOCK-ONLY', 'shell', 'getprop', 'ro.build.fingerprint'],
    ['-s', 'MOCK-ONLY', 'shell', 'getprop', 'ro.build.version.sdk'],
    ['-s', 'MOCK-ONLY', 'shell', 'pm', 'path', 'com.tarawaride.app.offline'],
  ]);
  assert.equal(calls[4].timeoutMs, 1200);
  assert.ok(calls.every((call) => call.executable === 'fixture-only'));
});

test('real transport is disabled without fresh explicit activation', async () => {
  await assert.rejects(createLiveReadOnlyTransport(), /disabled/);
  await assert.rejects(createLiveReadOnlyTransport({ enabled: true, approval: { ...approval, readOnly: false }, executable: 'fixture-only', executableSha256: 'A'.repeat(64) }));
  await assert.rejects(createLiveReadOnlyTransport({ enabled: true, approval, executable: 'fixture-only', executableSha256: 'A'.repeat(64) }), /scoped live approval/);
  assert.throws(() => createFixtureReadOnlyTransport({ approval, durationSeconds: 30, utcNow: () => start, monotonicNow: () => 1n }));
  await assert.rejects(createLiveWindowsWatchdogInspector(), /disabled/);
});

test('live activation rejects an inert fixture until isolation exists', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'stage-a inert (fixture)-'));
  try {
    const executable = join(directory, process.platform === 'win32' ? 'adb.exe' : 'adb');
    const contents = 'synthetic non-executable fixture';
    await writeFile(executable, contents, { flag: 'wx' });
    const hash = createHash('sha256').update(contents).digest('hex').toUpperCase();
    const time = Date.now();
    const consent = { ...approval, startsAt: new Date(time - 1000).toISOString(), expiresAt: new Date(time + 60000).toISOString(),
      liveTransport: true, authorizer: 'fixture-authorizer', authorizedQueries: ['devices'], executablePath: executable, executableSha256: hash };
    await assert.rejects(createLiveReadOnlyTransport({ enabled: true, approval: consent, executable, executableSha256: '0'.repeat(64) }));
    await assert.rejects(createLiveReadOnlyTransport({ enabled: true, approval: { ...consent, executablePath: join(directory, 'other', 'adb.exe') }, executable, executableSha256: hash }));
    await assert.rejects(createLiveReadOnlyTransport({ enabled: true, approval: consent, executable, executableSha256: hash }), /server isolation/);
    for (const server of [
      { serverEndpoint: '127.0.0.1:5037', serverPid: 123 },
      { serverEndpoint: '127.0.0.1:5038', serverPid: 123, serverVersion: 'mismatch' },
      { serverEndpoint: '127.0.0.1:5038', serverPid: 124, serverOwner: 'unverified' },
      { serverEndpoint: '127.0.0.1:5038', serverPid: 123, serverGeneration: 'replaced' },
    ]) await assert.rejects(createLiveReadOnlyTransport({ enabled: true, approval: { ...consent, ...server }, executable, executableSha256: hash }), /server isolation/);
    const missing = join(directory, 'missing-adb.exe');
    await assert.rejects(createLiveReadOnlyTransport({ enabled: true, approval: { ...consent, executablePath: missing }, executable: missing, executableSha256: hash }), /server isolation/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('unapproved queries, shell injection and invalid PIDs never reach an executor', async () => {
  const { transport, calls } = fixture();
  await select(transport);
  assert.throws(() => readOnlyArguments(transport.session, 'force-stop'));
  assert.throws(() => readOnlyArguments(transport.session, 'processStat', '1; id'));
  assert.throws(() => readOnlyArguments({ approval: { serial: '-d' } }, 'model'));
  assert.throws(() => readOnlyArguments(transport.session, 'installedApk', '/data/app/x;id/base.apk'));
  assert.throws(() => readOnlyArguments(transport.session, 'installedApk', '/data/app/path with spaces/base.apk'));
  await assert.rejects(transport.query('force-stop'));
  assert.equal(calls.length, 4);
  await assert.rejects(transport.query('model'));
});

test('multiple, unauthorized, or wrong devices are rejected before identity queries', async () => {
  for (const output of [
    'List of devices attached\nMOCK-ONLY device\nOTHER device\n',
    'List of devices attached\nMOCK-ONLY unauthorized\n',
    'List of devices attached\nOTHER device\n',
    'List of devices attached\n',
  ]) {
    const { transport, calls } = fixture({ 0: { stdout: output } });
    await assert.rejects(transport.query('devices'));
    assert.equal(calls.length, 1);
    await assert.rejects(transport.query('model'));
  }
});

test('malformed, oversized, failed and timed-out output fails closed', async () => {
  for (const response of [{ stdout: 'x'.repeat(65537) }, { stdout: Buffer.from([255]) }, { status: 1 }, { stderr: 'unexpected diagnostic' },
    { timedOut: true }, { truncated: true }, { error: 'injected command error' }]) {
    const { transport, calls } = fixture({ 0: response });
    await assert.rejects(transport.query('devices'));
    assert.equal(calls.length, 1);
  }
  const transport = createFixtureReadOnlyTransport({ approval, durationSeconds: 30, utcNow: () => start, monotonicNow: () => 10n, executor: async () => new Promise(() => {}) });
  await assert.rejects(transport.query('devices', undefined, 5));
});

test('monotonic expiry prevents an executor call', async () => {
  const { transport, calls, setTime } = fixture();
  setTime(40_000_000_000n);
  await assert.rejects(transport.query('devices'));
  assert.equal(calls.length, 0);
});

test('concurrent queries close the transport and cannot authorize a later call', async () => {
  let release;
  let count = 0;
  const executor = () => {
    count++;
    return new Promise((resolvePromise) => { release = resolvePromise; });
  };
  const transport = createFixtureReadOnlyTransport({ approval, durationSeconds: 30, utcNow: () => start, monotonicNow: () => 10n, executor });
  const pending = transport.query('devices');
  await Promise.resolve();
  await assert.rejects(transport.query('devices'));
  await assert.rejects(transport.query('devices'));
  release({ status: 0, stdout: 'List of devices attached\nMOCK-ONLY device\n', stderr: '' });
  await assert.rejects(pending);
  assert.equal(count, 1);
});

test('live activation stops before invoking an inert adapter', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'stage-a gated fixture-'));
  try {
    const executable = join(directory, 'adb.exe');
    const contents = 'synthetic non-executable fixture';
    await writeFile(executable, contents, { flag: 'wx' });
    const hash = createHash('sha256').update(contents).digest('hex').toUpperCase();
    const time = Date.now();
    const consent = { ...approval, startsAt: new Date(time - 1000).toISOString(), expiresAt: new Date(time + 60000).toISOString(),
      liveTransport: true, localWatchdog: true, authorizer: 'fixture-authorizer', authorizedQueries: ['devices', 'localWatchdog'],
      executablePath: executable, executableSha256: hash, powershellSha256: 'C'.repeat(64), watchdog: { pid: 123, runId: 'a'.repeat(32), ownerSid: 'S-1-5-21-1-2-3-1000', evidenceDirectory: directory } };
    await assert.rejects(createLiveReadOnlyTransport({ enabled: true, approval: consent, executable, executableSha256: hash }), /server isolation/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('device re-enumeration rejects a switch and requires fresh identity checks', async () => {
  const switched = fixture({ 4: { stdout: 'List of devices attached\nOTHER device\n' } });
  await select(switched.transport);
  await assert.rejects(switched.transport.query('devices'));
  assert.equal(switched.calls.length, 5);
  const unchanged = fixture({ 4: { stdout: 'List of devices attached\nMOCK-ONLY device\n' } });
  await select(unchanged.transport);
  await unchanged.transport.query('devices');
  await assert.rejects(unchanged.transport.query('syntheticPackage'));
  assert.equal(unchanged.calls.length, 5);
});

test('unsupported and malformed Android versions block all subsequent queries', async () => {
  for (const version of ['34\n', '36\n', '35', '35\n36\n', 'unknown\n']) {
    const { transport, calls } = fixture({ 3: { stdout: version } });
    await transport.query('devices');
    await transport.query('model');
    await transport.query('fingerprint');
    await assert.rejects(transport.query('sdkVersion'));
    await assert.rejects(transport.query('syntheticPackage'));
    assert.equal(calls.length, 4);
  }
});

test('timeouts above five seconds are rejected before invoking the executor', async () => {
  for (const timeout of [0, -1, 5001, 1.5, NaN, Infinity]) {
    const { transport, calls } = fixture();
    await assert.rejects(transport.query('devices', undefined, timeout));
    assert.equal(calls.length, 0);
  }
});

test('a late response is rejected even when the overall deadline has not expired', async () => {
  let time = 10_000_000_000n;
  let calls = 0;
  const transport = createFixtureReadOnlyTransport({ approval, durationSeconds: 30, utcNow: () => start, monotonicNow: () => time,
    executor: async () => {
      calls++;
      time += 5_000_000_000n;
      return { status: 0, stdout: 'List of devices attached\nMOCK-ONLY device\n', stderr: '' };
    } });
  await assert.rejects(transport.query('devices', undefined, 5000));
  await assert.rejects(transport.query('devices'));
  assert.equal(calls, 1);
});

test('an oversized fixture response closes the transport without terminating a process', async () => {
  const { transport, calls } = fixture({ 0: { stdout: 'x'.repeat(65537) } });
  await assert.rejects(transport.query('devices'));
  await assert.rejects(transport.query('devices'));
  assert.equal(calls.length, 1);
});

test('remaining overall time bounds the requested command timeout', async () => {
  const { transport, calls, setTime } = fixture();
  setTime(39_000_000_000n);
  await transport.query('devices', undefined, 5000);
  assert.equal(calls[0].timeoutMs, 1000);
});

test('a response arriving after timeout cannot reopen the transport', async () => {
  let release;
  const transport = createFixtureReadOnlyTransport({ approval, durationSeconds: 30, utcNow: () => start, monotonicNow: () => 10n,
    executor: () => new Promise((resolvePromise) => { release = resolvePromise; }) });
  await assert.rejects(transport.query('devices', undefined, 5));
  release({ status: 0, stdout: 'List of devices attached\nMOCK-ONLY device\n', stderr: '' });
  await assert.rejects(transport.query('devices'));
});

test('transport module contains no subprocess execution path', async () => {
  const source = await readFile(new URL('../STAGE_A_READ_ONLY_TRANSPORT.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /node:child_process|\bexecFile\s*\(|\bspawn\s*\(/);
});