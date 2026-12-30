import assert from 'node:assert/strict';
import test from 'node:test';
import * as syntheticModel from '../STAGE_A_OFFLINE_SECURITY_MODEL.mjs';
import { createTrustedSyntheticHarness, createSyntheticClockFixture, createSyntheticReplayStore } from '../STAGE_A_OFFLINE_SECURITY_MODEL.mjs';
import { createLiveReadOnlyTransport, isLiveReadOnlyTransport } from '../STAGE_A_READ_ONLY_TRANSPORT.mjs';
import { runLiveReadOnlyVerification } from '../STAGE_A_FIXTURE_INTEGRATION.mjs';
import { publishVisualEvidence } from '../scripts/physical-visual-evidence.mjs';

const trustedHarness = createTrustedSyntheticHarness();
const createSyntheticAuthorizationFixture = trustedHarness.issue;
const evaluateSyntheticSecurityModel = trustedHarness.evaluate;

const bytes = (text) => new TextEncoder().encode(text);
function frame(text = JSON.stringify({ v: 1, r: 'fixture-run', s: 'fixture-session', q: 'fixture-request', o: 'deviceVisibility', p: 'fixture-visibility' }), version = 1) {
  const body = bytes(text);
  const result = new Uint8Array(body.length + 5);
  result[0] = version;
  new DataView(result.buffer).setUint32(1, body.length, false);
  result.set(body, 5);
  return result;
}

function authorizationFor(value, overrides = {}) {
  return createSyntheticAuthorizationFixture({ kind: 'SYNTHETIC_AUTHORIZATION_ONLY', authorizationId: 'fixture-authorization',
    runId: value.request.runId, sessionId: value.request.sessionId, requestId: value.request.requestId,
    expectedServer: value.expectedServer, expectedObserver: value.expectedObserver, protocolVersion: 1,
    operation: 'deviceVisibility', payload: 'fixture-visibility', scope: 'FIXTURE_READ_ONLY', issuedAtMs: 90, expiresAtMs: 200, ...overrides });
}

function replaceWire(value, text, version = 1) {
  const encoded = frame(text, version);
  value.stream.events[0].bytes = encoded.slice(0, 3);
  value.stream.events[1].bytes = encoded.slice(3);
}

function scenario() {
  const request = { kind: 'SYNTHETIC_MOCK_ONLY', runId: 'fixture-run', sessionId: 'fixture-session', requestId: 'fixture-request' };
  const expectedServer = {
    pid: 123, creationTimeMs: 10, sid: 'S-1-5-21-1-2-3-1000', account: 'FIXTURE\\server', image: 'fixture-image',
    endpoint: 'fixture-endpoint', endpointOwnerSid: 'S-1-5-21-1-2-3-1000', generation: 'fixture-generation', connectionId: 'fixture-connection',
  };
  const observer = {
    kind: 'SYNTHETIC_OBSERVER', observerId: 'fixture-observer', sid: 'S-1-5-21-1-2-3-2000', independent: true,
    identityVerified: true, osSeparationModeled: true, evidenceProtected: true, lifecycleIndependent: true, sameAccountAccessDenied: true,
  };
  const evidence = (observedAtMs) => ({
    kind: 'SYNTHETIC_MOCK_ONLY', source: 'INDEPENDENT_OBSERVER_FIXTURE', runId: request.runId, sessionId: request.sessionId,
    observedAtMs, server: { ...expectedServer }, token: { userSid: expectedServer.sid, integrity: 'LOW', restricted: true, impersonating: false }, observer: { ...observer },
  });
  const payload = frame();
  return {
    store: createSyntheticReplayStore(), clock: createSyntheticClockFixture([100, 105, 110, 120, 130, 130]), request, expectedServer, expectedObserver: { ...observer }, openingEvidence: evidence(100), closingEvidence: evidence(130), fault: 'NONE',
    authorization: createSyntheticAuthorizationFixture({ kind: 'SYNTHETIC_AUTHORIZATION_ONLY', authorizationId: 'fixture-authorization',
      runId: request.runId, sessionId: request.sessionId, requestId: request.requestId, expectedServer, expectedObserver: observer,
      protocolVersion: 1, operation: 'deviceVisibility', payload: 'fixture-visibility', scope: 'FIXTURE_READ_ONLY', issuedAtMs: 90, expiresAtMs: 200 }),
    stream: {
      kind: 'SYNTHETIC_BYTES_ONLY', startMs: 100, connectedMs: 105, connectionDeadlineMs: 10, readDeadlineMs: 20,
      overallDeadlineMs: 50, maxFrameBytes: 200, maxSessionBytes: 256,
      events: [{ kind: 'DATA', atMs: 110, bytes: payload.slice(0, 3) }, { kind: 'DATA', atMs: 120, bytes: payload.slice(3) }, { kind: 'EOF', atMs: 130 }],
    },
    completion: { kind: 'SYNTHETIC_MOCK_ONLY', source: 'INDEPENDENT_OBSERVER_FIXTURE', runId: request.runId, sessionId: request.sessionId,
      requestId: request.requestId, observerId: observer.observerId, exitCode: 0, completedAtMs: 130, evidenceProtected: true },
  };
}

function rejected(value) {
  const result = evaluateSyntheticSecurityModel(value);
  assert.equal(result.classification, 'INCONCLUSIVE');
  assert.equal(result.kind, 'SYNTHETIC_MOCK_ONLY');
  assert.equal(result.liveAuthorization, false);
  assert.equal(result.simulation, 'REJECTED');
  return result;
}

test('valid fragmented synthetic session never returns runtime PASS', () => {
  const value = scenario();
  const result = evaluateSyntheticSecurityModel(value);
  assert.deepEqual(result, { classification: 'INCONCLUSIVE', kind: 'SYNTHETIC_MOCK_ONLY', liveAuthorization: false, simulation: 'CONSISTENT', reason: 'RUNTIME_EVIDENCE_REQUIRED' });
  assert.equal(value.store.snapshot().snapshot.records[0].state, 'COMMITTED');
  assert.equal(isLiveReadOnlyTransport(value.store), false);
});

const identityCases = [
  ['wrong SID', (value) => { value.openingEvidence.server.sid = 'S-1-5-21-1-2-3-9999'; }],
  ['wrong account', (value) => { value.openingEvidence.server.account = 'FIXTURE\\attacker'; }],
  ['wrong process', (value) => { value.openingEvidence.server.pid++; }],
  ['PID reuse with new creation time', (value) => { value.openingEvidence.server.creationTimeMs++; }],
  ['future process creation', (value) => { value.expectedServer.creationTimeMs = 101; }],
  ['same-account endpoint substitution', (value) => { value.openingEvidence.server.endpoint = 'fixture-attacker-endpoint'; }],
  ['endpoint owner substitution', (value) => { value.openingEvidence.server.endpointOwnerSid = 'S-1-5-21-1-2-3-9999'; }],
  ['server generation substitution', (value) => { value.closingEvidence.server.generation = 'fixture-restarted'; }],
  ['same-account forged identity claim', (value) => { value.openingEvidence.source = 'SERVER_SELF_REPORT'; }],
  ['session substitution', (value) => { value.openingEvidence.sessionId = 'fixture-other-session'; }],
  ['connection substitution', (value) => { value.closingEvidence.server.connectionId = 'fixture-other-connection'; }],
  ['identity change during session', (value) => { value.closingEvidence.server.pid++; }],
  ['missing identity evidence', (value) => { value.openingEvidence = null; }],
  ['contradictory token SID', (value) => { value.openingEvidence.token.userSid = 'S-1-5-21-1-2-3-9999'; }],
  ['impersonated token', (value) => { value.openingEvidence.token.impersonating = true; }],
  ['unrestricted token', (value) => { value.openingEvidence.token.restricted = false; }],
  ['observer impersonation', (value) => { value.openingEvidence.observer.kind = 'SERVER_SELF_REPORT'; }],
  ['same-account observer without separation', (value) => { value.openingEvidence.observer.sid = value.expectedServer.sid; }],
  ['missing observer independence', (value) => { value.openingEvidence.observer.independent = false; }],
  ['missing modeled OS separation', (value) => { value.openingEvidence.observer.osSeparationModeled = false; }],
  ['unprotected observer evidence', (value) => { value.closingEvidence.observer.evidenceProtected = false; }],
  ['same-privilege evidence modification', (value) => { value.completion.evidenceProtected = false; }],
  ['same-account observer access not denied', (value) => { value.openingEvidence.observer.sameAccountAccessDenied = false; }],
  ['observer identity changes', (value) => { value.closingEvidence.observer.sid = 'S-1-5-21-1-2-3-3000'; }],
  ['observer instance changes', (value) => { value.closingEvidence.observer.observerId = 'fixture-other-observer'; }],
  ['consistently forged observer instance', (value) => { value.openingEvidence.observer.observerId = 'fixture-attacker'; value.closingEvidence.observer.observerId = 'fixture-attacker'; value.completion.observerId = 'fixture-attacker'; }],
  ['unexpected runtime authorization input', (value) => { value.liveAuthorization = true; }],
  ['stale opening observation', (value) => { value.openingEvidence.observedAtMs = 99; }],
  ['forged runtime evidence', (value) => { value.openingEvidence.kind = 'RUNTIME'; }],
  ['missing completion', (value) => { value.completion = null; }],
  ['wrong completion session', (value) => { value.completion.sessionId = 'fixture-other-session'; }],
  ['nonzero completion exit', (value) => { value.completion.exitCode = 1; }],
  ['completion timestamp mismatch', (value) => { value.completion.completedAtMs = 129; }],
];

for (const [label, mutate] of identityCases) {
  test(`synthetic identity rejects ${label}`, () => {
    const value = scenario();
    mutate(value);
    rejected(value);
  });
}

const streamCases = [
  ['unsupported protocol version', (value) => { value.stream.events[0].bytes[0] = 2; }],
  ['oversized length header', (value) => { value.stream.events[1].bytes[0] = 1; }],
  ['overflow length', (value) => { value.stream.events = [{ kind: 'DATA', atMs: 110, bytes: new Uint8Array([1, 255, 255, 255, 255]) }, { kind: 'EOF', atMs: 130 }]; }],
  ['truncated frame', (value) => { value.stream.events[1].bytes = value.stream.events[1].bytes.slice(0, -1); }],
  ['unexpected EOF', (value) => { value.stream.events = [{ kind: 'EOF', atMs: 110 }]; }],
  ['missing EOF', (value) => { value.stream.events.pop(); }],
  ['trailing bytes', (value) => { value.stream.events[1].bytes = new Uint8Array([...value.stream.events[1].bytes, 0]); }],
  ['trailing event after EOF', (value) => { value.stream.events.push({ kind: 'EOF', atMs: 140 }); }],
  ['malformed payload', (value) => { value.stream.events = [{ kind: 'DATA', atMs: 110, bytes: frame('UNEXPECTED') }, { kind: 'EOF', atMs: 130 }]; }],
  ['malformed UTF-8', (value) => { value.stream.events = [{ kind: 'DATA', atMs: 110, bytes: new Uint8Array([1, 0, 0, 0, 1, 255]) }, { kind: 'EOF', atMs: 130 }]; }],
  ['oversized injected chunk', (value) => { value.stream.events[0].bytes = new Uint8Array(300); }],
  ['cumulative limit', (value) => { value.stream.maxSessionBytes = 10; }],
  ['read deadline', (value) => { value.stream.events[1].atMs = 140; }],
  ['overall deadline', (value) => { value.stream.overallDeadlineMs = 20; }],
  ['connection deadline', (value) => { value.stream.connectedMs = 111; }],
  ['invalid clock order', (value) => { value.stream.events[1].atMs = 109; }],
  ['event exhaustion', (value) => { value.stream.events = Array.from({ length: 33 }, () => ({ kind: 'EOF', atMs: 110 })); }],
  ['memory budget outside fixture maximum', (value) => { value.stream.maxFrameBytes = 257; }],
];

for (const [label, mutate] of streamCases) {
  test(`synthetic stream rejects ${label}`, () => {
    const value = scenario();
    mutate(value);
    rejected(value);
    assert.equal(value.store.snapshot().snapshot.records[0].state, 'REJECTED');
  });
}

for (const kind of ['CANCEL', 'INTERRUPT']) {
  test(`synthetic stream ${kind} leaves an interrupted record`, () => {
    const value = scenario();
    value.stream.events = [{ kind, atMs: 110 }];
    value.clock = createSyntheticClockFixture([100, 105, 110]);
    const result = evaluateSyntheticSecurityModel(value);
    assert.equal(result.classification, 'INCONCLUSIVE');
    assert.equal(result.simulation, 'INTERRUPTED');
    assert.equal(value.store.snapshot().snapshot.records[0].state, 'INTERRUPTED');
    assert.equal(value.store.cleanup(value.request, 100000, 60000).simulation, 'REJECTED');
  });
}

test('atomic synthetic reservation rejects concurrent duplicate contenders', async () => {
  const value = scenario();
  const results = await Promise.all(Array.from({ length: 8 }, async () => value.store.reserve(value.request, 100)));
  assert.equal(results.filter((item) => item.simulation === 'RESERVED').length, 1);
  assert.equal(results.filter((item) => item.simulation === 'REJECTED').length, 7);
  assert.ok(results.every((item) => item.classification === 'INCONCLUSIVE'));
  assert.equal(value.store.cleanup(value.request, 100000, 60000).simulation, 'REJECTED');
});

test('synthetic restart turns incomplete reservation into interrupted and prevents replay', () => {
  const value = scenario();
  assert.equal(value.store.reserve(value.request, 100).simulation, 'RESERVED');
  const resumed = createSyntheticReplayStore(value.store.snapshot().snapshot);
  assert.equal(resumed.snapshot().snapshot.records[0].state, 'INTERRUPTED');
  assert.equal(resumed.reserve(value.request, 200).simulation, 'REJECTED');
  assert.equal(resumed.cleanup(value.request, 100000, 60000).simulation, 'REJECTED');
});

test('synthetic restart retains committed replay state without runtime authorization', () => {
  const value = scenario();
  assert.equal(evaluateSyntheticSecurityModel(value).simulation, 'CONSISTENT');
  const resumed = createSyntheticReplayStore(value.store.snapshot().snapshot);
  assert.equal(resumed.snapshot().snapshot.records[0].state, 'COMMITTED');
  assert.equal(resumed.reserve(value.request, 200).simulation, 'REJECTED');
  assert.equal(resumed.snapshot().classification, 'INCONCLUSIVE');
});

test('synthetic cleanup retains a replay tombstone across simulated restart', () => {
  const value = scenario();
  evaluateSyntheticSecurityModel(value);
  assert.equal(value.store.cleanup(value.request, 1000, 60000).simulation, 'REJECTED');
  assert.equal(value.store.cleanup(value.request, 100000, 60000).simulation, 'CLEANED');
  const resumed = createSyntheticReplayStore(value.store.snapshot().snapshot);
  assert.equal(resumed.snapshot().snapshot.records[0].state, 'CLEANED');
  assert.equal(resumed.reserve(value.request, 100001).simulation, 'REJECTED');
});

test('synthetic replay protection rejects session substitution and duplicate request IDs', () => {
  const value = scenario();
  assert.equal(value.store.reserve(value.request, 100).simulation, 'RESERVED');
  assert.equal(value.store.reserve({ ...value.request, sessionId: 'fixture-other', requestId: 'fixture-other-request' }, 101).simulation, 'REJECTED');
  assert.equal(value.store.reserve({ ...value.request, runId: 'fixture-other-run' }, 101).simulation, 'REJECTED');
});

test('synthetic replay model rejects corrupted and contradictory restart snapshots', () => {
  const value = scenario();
  value.store.reserve(value.request, 100);
  const snapshot = structuredClone(value.store.snapshot().snapshot);
  for (const invalid of [
    { ...snapshot, kind: 'RUNTIME' },
    { ...snapshot, records: [{ ...snapshot.records[0], state: 'ACCEPTED' }] },
    { ...snapshot, records: [snapshot.records[0], snapshot.records[0]] },
    { ...snapshot, records: [{ ...snapshot.records[0], updatedAtMs: -1 }] },
  ]) assert.throws(() => createSyntheticReplayStore(invalid), /INVALID_FIXTURE/);
});

test('synthetic crash before completion cannot be promoted on restart', () => {
  const value = scenario();
  value.store.reserve(value.request, 100);
  const resumed = createSyntheticReplayStore(value.store.snapshot().snapshot);
  assert.equal(evaluateSyntheticSecurityModel({ ...value, store: resumed }).simulation, 'REJECTED');
  assert.equal(resumed.snapshot().snapshot.records[0].state, 'INTERRUPTED');
});

for (const fault of ['DURING_RESERVATION', 'DURING_COMMIT', 'WRITE_FAILURE', 'FLUSH_FAILURE', 'COMMIT_FAILURE']) {
  test(`synthetic crash ${fault} cannot become a committed authorization`, () => {
    const value = scenario();
    const result = evaluateSyntheticSecurityModel({ ...value, fault });
    assert.equal(result.classification, 'INCONCLUSIVE');
    assert.equal(result.simulation, 'INTERRUPTED');
    const resumed = createSyntheticReplayStore(value.store.snapshot().snapshot);
    assert.equal(resumed.snapshot().snapshot.records[0].state, 'INTERRUPTED');
    assert.equal(resumed.reserve(value.request, 200).simulation, 'REJECTED');
  });
}

test('synthetic replay ledger capacity exhaustion fails closed', () => {
  const value = scenario();
  for (let index = 0; index < 128; index++) {
    assert.equal(value.store.reserve({ ...value.request, runId: `fixture-run-${index}`, sessionId: `fixture-session-${index}`, requestId: `fixture-request-${index}` }, 100).simulation, 'RESERVED');
  }
  assert.equal(value.store.reserve(value.request, 100).simulation, 'REJECTED');
  assert.equal(evaluateSyntheticSecurityModel(value).simulation, 'REJECTED');
});

test('synthetic integration rejects forged store and cannot activate existing live gates', async () => {
  const value = scenario();
  rejected({ ...value, store: { reserve: () => ({ simulation: 'RESERVED' }) } });
  const result = evaluateSyntheticSecurityModel(value);
  await assert.rejects(runLiveReadOnlyVerification({ transport: value.store, inspector: result }), /Approved live transport/);
  await assert.rejects(createLiveReadOnlyTransport({ enabled: true, approval: result }), /scoped live approval/);
  assert.throws(() => publishVisualEvidence(result), /publication is disabled/);
});

test('R3 regression rejects completion exactly at the overall deadline', () => {
  const value = scenario();
  value.stream.overallDeadlineMs = 30;
  rejected(value);
});

test('R3 regression rejects a missing synthetic authorization', () => {
  const value = scenario();
  delete value.authorization;
  rejected(value);
});

test('R3 regression records the rejection transition separately from reservation', () => {
  const value = scenario();
  value.completion.exitCode = 1;
  rejected(value);
  const record = value.store.snapshot().snapshot.records[0];
  assert.equal(record.reservedAtMs, 100);
  assert.equal(record.failureAtMs, 130);
});

test('R3 regression rejects coercible identifier objects', () => {
  const value = scenario();
  const forged = { toString: () => 'fixture-run' };
  value.request.runId = forged;
  value.openingEvidence.runId = forged;
  value.closingEvidence.runId = forged;
  value.completion.runId = forged;
  rejected(value);
});

for (const [label, field, before, equal, after] of [
  ['connection', 'connectionDeadlineMs', 6, 5, 4],
  ['overall', 'overallDeadlineMs', 31, 30, 29],
]) {
  test(`R3 ${label} deadline rejects equality and later events`, () => {
    for (const [limit, expected] of [[before, 'CONSISTENT'], [equal, 'REJECTED'], [after, 'REJECTED']]) {
      const value = scenario();
      value.stream[field] = limit;
      assert.equal(evaluateSyntheticSecurityModel(value).simulation, expected);
    }
  });
}

test('R3 read inactivity deadline rejects equality and later chunks', () => {
  for (const [limit, expected] of [[6, 'CONSISTENT'], [5, 'REJECTED'], [4, 'REJECTED']]) {
    const value = scenario();
    value.stream.readDeadlineMs = limit;
    value.stream.events[1].atMs = 114;
    value.stream.events[2].atMs = 118;
    value.closingEvidence.observedAtMs = 118;
    value.completion.completedAtMs = 118;
    value.clock = createSyntheticClockFixture([100, 105, 110, 114, 118, 118]);
    assert.equal(evaluateSyntheticSecurityModel(value).simulation, expected);
  }
});

test('R3 overall deadline is checked again at final completion', () => {
  for (const [limit, expected] of [[31, 'CONSISTENT'], [30, 'REJECTED'], [29, 'REJECTED']]) {
    const value = scenario();
    value.stream.overallDeadlineMs = limit;
    value.stream.events[2].atMs = 129;
    value.clock = createSyntheticClockFixture([100, 105, 110, 120, 129, 130]);
    assert.equal(evaluateSyntheticSecurityModel(value).simulation, expected);
  }
});

for (const field of ['connectionDeadlineMs', 'readDeadlineMs', 'overallDeadlineMs']) {
  test(`R3 rejects invalid and oversized ${field} values`, () => {
    const maximum = field === 'overallDeadlineMs' ? 30000 : 5000;
    for (const invalid of [0, -1, 1.5, NaN, Infinity, maximum + 1, '10', true, null, undefined, new Number(10)]) {
      const value = scenario();
      value.stream[field] = invalid;
      rejected(value);
    }
  });
}

test('R3 accepts the approved provisional maximum synthetic deadlines', () => {
  const value = scenario();
  value.stream.connectionDeadlineMs = 5000;
  value.stream.readDeadlineMs = 5000;
  value.stream.overallDeadlineMs = 30000;
  assert.equal(evaluateSyntheticSecurityModel(value).simulation, 'CONSISTENT');
});

test('R3 synthetic clock rejects regression, invalid values and unsafe arithmetic', () => {
  for (const ticks of [[100, 99, 110], [100, NaN, 110], [100, Infinity, 110], [100, '105', 110], [100, -1, 110]]) {
    assert.throws(() => createSyntheticClockFixture(ticks), /INVALID_FIXTURE/);
  }
  const value = scenario();
  const start = Number.MAX_SAFE_INTEGER - 10;
  value.stream.startMs = start;
  value.stream.connectedMs = start + 1;
  value.openingEvidence.observedAtMs = start;
  value.clock = createSyntheticClockFixture([start, start + 1, start + 2]);
  value.authorization = authorizationFor(value, { issuedAtMs: start - 40, expiresAtMs: Number.MAX_SAFE_INTEGER - 1 });
  rejected(value);
  assert.equal(value.store.snapshot().snapshot.records[0].state, 'REJECTED');
});

test('R3 rejects expired authorization despite otherwise valid identity and request', () => {
  const value = scenario();
  value.authorization = authorizationFor(value, { expiresAtMs: 130 });
  rejected(value);
  assert.equal(value.store.snapshot().snapshot.records[0].state, 'REJECTED');
});

for (const [label, wire, version] of [
  ['payload', JSON.stringify({ v: 1, r: 'fixture-run', s: 'fixture-session', q: 'fixture-request', o: 'deviceVisibility', p: 'fixture-substituted' }), 1],
  ['operation', JSON.stringify({ v: 1, r: 'fixture-run', s: 'fixture-session', q: 'fixture-request', o: 'install', p: 'fixture-visibility' }), 1],
  ['run', JSON.stringify({ v: 1, r: 'fixture-other', s: 'fixture-session', q: 'fixture-request', o: 'deviceVisibility', p: 'fixture-visibility' }), 1],
  ['session', JSON.stringify({ v: 1, r: 'fixture-run', s: 'fixture-other', q: 'fixture-request', o: 'deviceVisibility', p: 'fixture-visibility' }), 1],
  ['duplicate field', '{"v":1,"v":1,"r":"fixture-run","s":"fixture-session","q":"fixture-request","o":"deviceVisibility","p":"fixture-visibility"}', 1],
  ['ambiguous whitespace', '{ "v":1,"r":"fixture-run","s":"fixture-session","q":"fixture-request","o":"deviceVisibility","p":"fixture-visibility"}', 1],
  ['header version', JSON.stringify({ v: 1, r: 'fixture-run', s: 'fixture-session', q: 'fixture-request', o: 'deviceVisibility', p: 'fixture-visibility' }), 2],
]) {
  test(`R3 rejects substituted wire ${label}`, () => {
    const value = scenario();
    replaceWire(value, wire, version);
    rejected(value);
  });
}

test('R3 authorization pins its own immutable server and observer expectations', () => {
  for (const field of ['expectedServer', 'expectedObserver']) {
    const value = scenario();
    if (field === 'expectedServer') value.expectedServer.endpoint = 'fixture-other';
    else value.expectedObserver.observerId = 'fixture-other';
    rejected(value);
  }
});

test('R3 rejects cross-session authorization reuse and forged authorization objects', () => {
  const value = scenario();
  value.request.sessionId = 'fixture-other-session';
  rejected(value);
  const forged = scenario();
  forged.authorization = { kind: 'SYNTHETIC_AUTHORIZATION_ONLY' };
  rejected(forged);
});

test('R3 preserves rejection time across restart and retention boundaries', () => {
  const value = scenario();
  value.completion.exitCode = 1;
  rejected(value);
  const original = value.store.snapshot().snapshot.records[0];
  assert.equal(original.reservedAtMs, 100);
  assert.equal(original.failureAtMs, 130);
  assert.equal(value.store.reserve(value.request, 1000).simulation, 'REJECTED');
  assert.equal(value.store.snapshot().snapshot.records[0].failureAtMs, 130);
  const restarted = createSyntheticReplayStore(value.store.snapshot().snapshot);
  assert.equal(restarted.cleanup(value.request, 60129, 60000).simulation, 'REJECTED');
  assert.equal(restarted.cleanup(value.request, 60130, 60000).simulation, 'CLEANED');
  assert.equal(restarted.reserve({ ...value.request, requestId: 'fixture-other-request' }, 60131).simulation, 'REJECTED');
});

test('R3 rejects corrupted reservation and failure timestamp ordering', () => {
  const value = scenario();
  value.completion.exitCode = 1;
  rejected(value);
  const snapshot = structuredClone(value.store.snapshot().snapshot);
  for (const changes of [{ reservedAtMs: 131 }, { failureAtMs: null }, { failureAtMs: 99 }, { failureAtMs: 129 }, { updatedAtMs: 99 }]) {
    assert.throws(() => createSyntheticReplayStore({ ...snapshot, records: [{ ...snapshot.records[0], ...changes }] }), /INVALID_FIXTURE/);
  }
});

test('R3 rejects nonprimitive and noncanonical identifiers without invoking conversion', () => {
  let conversions = 0;
  const coercible = { toString() { conversions++; return 'fixture-run'; } };
  for (const invalid of [0, true, null, undefined, [], {}, new String('fixture-run'), coercible, '', ' ', 'fixture--run', 'Fixture-run', 'fixture-rún']) {
    const value = scenario();
    value.request.runId = invalid;
    rejected(value);
  }
  assert.equal(conversions, 0);
  for (const invalid of ['S-1-5-21-01-2-3-1000', 'S-1-5-21-4294967296-2-3-1000', new String('S-1-5-21-1-2-3-1000')]) {
    const value = scenario();
    value.expectedServer.sid = invalid;
    rejected(value);
  }
});

test('R3 rejects invalid synthetic authorization identifiers, versions and scopes', () => {
  const value = scenario();
  for (const changes of [{ authorizationId: 7 }, { authorizationId: new String('fixture-authorization') },
    { protocolVersion: '1' }, { operation: 'install' }, { scope: 'LIVE' }, { payload: ' fixture-visibility' }]) {
    assert.throws(() => authorizationFor(value, changes), /INVALID_FIXTURE/);
  }
});

test('R3 rejects substituted bytes and retains an interrupted non-authorizing result', () => {
  const value = scenario();
  value.stream.events = [{ kind: 'DATA', atMs: 110, bytes: frame() }, { kind: 'INTERRUPT', atMs: 120 }];
  value.clock = createSyntheticClockFixture([100, 105, 110, 120]);
  const result = evaluateSyntheticSecurityModel(value);
  value.stream.events[0].bytes[5] ^= 1;
  assert.equal(result.simulation, 'INTERRUPTED');
  assert.equal(result.liveAuthorization, false);
  assert.equal(result.classification, 'INCONCLUSIVE');
  assert.equal(value.store.snapshot().snapshot.records[0].state, 'INTERRUPTED');
});

test('R3 rejects authorization already expired at session start', () => {
  const value = scenario();
  value.authorization = authorizationFor(value, { expiresAtMs: 100 });
  rejected(value);
  assert.equal(value.store.snapshot().snapshot.records.length, 0);
});

test('R3 unknown failure time blocks cleanup after simulated restart', () => {
  const value = scenario();
  value.stream.events[1].atMs = 121;
  rejected(value);
  const original = value.store.snapshot().snapshot.records[0];
  assert.equal(original.failureAtMs, null);
  const restarted = createSyntheticReplayStore(value.store.snapshot().snapshot);
  assert.equal(restarted.cleanup(value.request, 1000000, 60000).simulation, 'REJECTED');
});

test('R3 rejects a request changed after validation and replayed with the same claim', () => {
  const value = scenario();
  assert.equal(evaluateSyntheticSecurityModel(value).simulation, 'CONSISTENT');
  value.stream.events[1].bytes[5] ^= 1;
  value.clock = createSyntheticClockFixture([100, 105, 110, 120, 130, 130]);
  rejected(value);
  assert.equal(value.store.snapshot().snapshot.records[0].state, 'COMMITTED');
});

test('R3 synthetic store prevents authorization and run ID reuse across sessions', () => {
  const value = scenario();
  assert.equal(value.store.reserve(value.request, 100, 'fixture-authorization').simulation, 'RESERVED');
  assert.equal(value.store.reserve({ ...value.request, requestId: 'fixture-other-request', sessionId: 'fixture-other-session' }, 101, 'fixture-other-authorization').simulation, 'REJECTED');
  assert.equal(value.store.reserve({ ...value.request, runId: 'fixture-other-run', sessionId: 'fixture-other-session', requestId: 'fixture-other-request' }, 101, 'fixture-authorization').simulation, 'REJECTED');
});

test('R4 regression rejects a BOM-prefixed wire payload', () => {
  const value = scenario();
  const wire = JSON.stringify({ v: 1, r: 'fixture-run', s: 'fixture-session', q: 'fixture-request', o: 'deviceVisibility', p: 'fixture-visibility' });
  replaceWire(value, `\uFEFF${wire}`);
  rejected(value);
});

test('R4 regression rejects reentrant mutation of an expected server identity', () => {
  const value = scenario();
  const chunk = value.stream.events[0].bytes;
  const originalLength = chunk.length;
  Object.defineProperty(chunk, 'length', { get() {
    value.expectedServer.endpoint = 'fixture-attacker';
    value.closingEvidence.server.endpoint = 'fixture-attacker';
    return originalLength;
  } });
  rejected(value);
});

test('R4 regression rejects terminal newline in replay identifiers', () => {
  const value = scenario();
  assert.equal(value.store.reserve({ ...value.request, runId: 'fixture-run\n' }, 100).simulation, 'REJECTED');
});

function replaceWireBytes(value, body) {
  const encoded = new Uint8Array(body.length + 5);
  encoded[0] = 1;
  new DataView(encoded.buffer).setUint32(1, body.length, false);
  encoded.set(body, 5);
  value.stream.events[0].bytes = encoded.slice(0, 3);
  value.stream.events[1].bytes = encoded.slice(3);
}

test('R4 accepts identical canonical bytes without granting live authorization', () => {
  const result = evaluateSyntheticSecurityModel(scenario());
  assert.equal(result.simulation, 'CONSISTENT');
  assert.equal(result.classification, 'INCONCLUSIVE');
  assert.equal(result.liveAuthorization, false);
});

test('R4 rejects different BOM bytes even when default text decoding is identical', () => {
  const value = scenario();
  const canonical = frame().slice(5);
  const altered = new Uint8Array([0xef, 0xbb, 0xbf, ...canonical]);
  assert.equal(new TextDecoder().decode(altered), new TextDecoder().decode(canonical));
  replaceWireBytes(value, altered);
  rejected(value);
});

test('R4 rejects both sides of a permissive replacement-decoding collision', () => {
  const malformed = new Uint8Array([0xff]);
  const replacement = new Uint8Array([0xef, 0xbf, 0xbd]);
  assert.equal(new TextDecoder().decode(malformed), new TextDecoder().decode(replacement));
  for (const body of [malformed, replacement]) {
    const value = scenario();
    replaceWireBytes(value, body);
    rejected(value);
  }
});

for (const [label, mutate] of [
  ['malformed UTF-8', (value) => replaceWireBytes(value, new Uint8Array([0xc0, 0x80]))],
  ['replacement character', (value) => replaceWireBytes(value, new Uint8Array([0xef, 0xbf, 0xbd]))],
  ['embedded NUL', (value) => { const body = frame().slice(5); body[10] = 0; replaceWireBytes(value, body); }],
  ['trailing payload byte', (value) => replaceWireBytes(value, new Uint8Array([...frame().slice(5), 32]))],
  ['truncated request', (value) => replaceWireBytes(value, frame().slice(5, -1))],
  ['different length request', (value) => replaceWireBytes(value, new Uint8Array([1]))],
]) {
  test(`R4 rejects ${label}`, () => {
    const value = scenario();
    mutate(value);
    rejected(value);
  });
}

test('R4 rejects oversized chunks before inspecting custom byte properties', () => {
  const value = scenario();
  let getterCalls = 0;
  const oversized = new Uint8Array(1024);
  Object.defineProperty(oversized, 'length', { get() { getterCalls++; return 1; } });
  value.stream.events[0].bytes = oversized;
  rejected(value);
  assert.equal(getterCalls, 0);
});

test('R4 rejects shared backing buffers rather than relying on mutable concurrent bytes', () => {
  const value = scenario();
  value.stream.events[0].bytes = new Uint8Array(new SharedArrayBuffer(3));
  rejected(value);
});

for (const [label, mutate] of [
  ['server identity', (value) => { value.expectedServer.endpoint = 'fixture-other'; value.closingEvidence.server.endpoint = 'fixture-other'; }],
  ['observer identity', (value) => { value.expectedObserver.observerId = 'fixture-other'; value.closingEvidence.observer.observerId = 'fixture-other'; }],
  ['session identity', (value) => { value.request.sessionId = 'fixture-other'; value.closingEvidence.sessionId = 'fixture-other'; }],
  ['completion evidence', (value) => { value.completion.observerId = 'fixture-other'; }],
  ['authorization scope', (value) => { value.authorization.kind = 'LIVE'; }],
]) {
  test(`R4 blocks reentrant mutation of ${label}`, () => {
    const value = scenario();
    let getterCalls = 0;
    const chunk = value.stream.events[0].bytes;
    const originalLength = chunk.length;
    Object.defineProperty(chunk, 'length', { get() { getterCalls++; mutate(value); return originalLength; } });
    rejected(value);
    assert.equal(getterCalls, 0);
  });
}

test('R4 rejects unexpected accessors, proxies and unsupported nested shapes', () => {
  for (const field of ['expectedServer', 'expectedObserver', 'request', 'stream', 'completion']) {
    const value = scenario();
    value[field] = new Proxy(value[field], {});
    rejected(value);
  }
  const getter = scenario();
  let getterCalls = 0;
  Object.defineProperty(getter.expectedServer, 'endpoint', { enumerable: true, get() { getterCalls++; return 'fixture-endpoint'; } });
  rejected(getter);
  assert.equal(getterCalls, 0);
  const extra = scenario();
  extra.openingEvidence.token.extra = true;
  rejected(extra);
});

test('R4 rejects nested identity and completion accessors without invoking them', () => {
  let getterCalls = 0;
  const nested = scenario();
  Object.defineProperty(nested.openingEvidence, 'token', { enumerable: true, get() { getterCalls++; return {}; } });
  rejected(nested);
  const completion = scenario();
  Object.defineProperty(completion.completion, 'observerId', { enumerable: true, get() {
    getterCalls++;
    completion.expectedServer.endpoint = 'fixture-other';
    return 'fixture-observer';
  } });
  rejected(completion);
  assert.equal(getterCalls, 0);
});

test('R4 rejects accessor-backed or proxied replay snapshot arrays', () => {
  const value = scenario();
  value.store.reserve(value.request, 100);
  const snapshot = structuredClone(value.store.snapshot().snapshot);
  const original = snapshot.records[0];
  let getterCalls = 0;
  Object.defineProperty(snapshot.records, 0, { enumerable: true, get() { getterCalls++; return original; } });
  assert.throws(() => createSyntheticReplayStore(snapshot), /INVALID_FIXTURE/);
  assert.equal(getterCalls, 0);
  const clean = structuredClone(value.store.snapshot().snapshot);
  clean.records = new Proxy(clean.records, {});
  assert.throws(() => createSyntheticReplayStore(clean), /INVALID_FIXTURE/);
});

test('R4 unknown snapshot failure time cannot shorten rejected-record retention', () => {
  const value = scenario();
  const chunk = value.stream.events[1].bytes;
  Object.defineProperty(chunk, 'length', { get() { return 1; } });
  rejected(value);
  assert.equal(value.store.snapshot().snapshot.records[0].failureAtMs, null);
  assert.equal(value.store.cleanup(value.request, 1000000, 60000).simulation, 'REJECTED');
  const restarted = createSyntheticReplayStore(value.store.snapshot().snapshot);
  assert.equal(restarted.cleanup(value.request, 1000000, 60000).simulation, 'REJECTED');
});

test('R4 pins authorization data independently of the original fixture object', () => {
  const value = scenario();
  const server = { ...value.expectedServer };
  const observer = { ...value.expectedObserver };
  const input = { kind: 'SYNTHETIC_AUTHORIZATION_ONLY', authorizationId: 'fixture-authorization', runId: value.request.runId,
    sessionId: value.request.sessionId, requestId: value.request.requestId, expectedServer: server, expectedObserver: observer,
    protocolVersion: 1, operation: 'deviceVisibility', payload: 'fixture-visibility', scope: 'FIXTURE_READ_ONLY', issuedAtMs: 90, expiresAtMs: 200 };
  value.authorization = createSyntheticAuthorizationFixture(input);
  input.payload = 'fixture-substituted';
  input.scope = 'LIVE';
  server.endpoint = 'fixture-other';
  observer.observerId = 'fixture-other';
  const result = evaluateSyntheticSecurityModel(value);
  assert.equal(result.simulation, 'CONSISTENT');
  assert.equal(result.liveAuthorization, false);
  assert.equal(result.classification, 'INCONCLUSIVE');
});

test('R4 rejects attempts to supply a mutable authorized byte buffer', () => {
  const value = scenario();
  const original = frame();
  assert.throws(() => authorizationFor(value, { wireBytes: original }), /INVALID_FIXTURE/);
  original.fill(0);
  assert.equal(evaluateSyntheticSecurityModel(value).simulation, 'CONSISTENT');
});

test('R4 does not retain caller input after synchronous fixture processing', async () => {
  const value = scenario();
  queueMicrotask(() => {
    value.expectedServer.endpoint = 'fixture-other';
    value.stream.events[1].bytes.fill(0);
    value.completion.sessionId = 'fixture-other';
  });
  const result = evaluateSyntheticSecurityModel(value);
  await Promise.resolve();
  assert.equal(result.simulation, 'CONSISTENT');
  assert.equal(result.liveAuthorization, false);
  assert.equal(value.store.snapshot().snapshot.records[0].state, 'COMMITTED');
});

test('R4 rejects terminal, embedded and noncanonical identifiers before replay reservation', () => {
  const invalidSuffixes = ['\n', '\r', '\r\n', '\u2028', '\u2029', ' ', '\t', '\0', '\x01', 'é'];
  for (const suffix of invalidSuffixes) {
    for (const field of ['runId', 'sessionId', 'requestId']) {
      const value = scenario();
      value.request[field] += suffix;
      assert.equal(value.store.reserve(value.request, 100).simulation, 'REJECTED');
    }
    for (const field of ['image', 'endpoint', 'generation', 'connectionId', 'account', 'sid', 'endpointOwnerSid']) {
      const value = scenario();
      value.expectedServer[field] += suffix;
      rejected(value);
    }
    for (const field of ['observerId', 'sid']) {
      const value = scenario();
      value.expectedObserver[field] += suffix;
      rejected(value);
    }
  }
  for (const invalid of ['', ' ', '\tfixture-run', ' fixture-run', 'fixture-ru\nn', 0, true, null, undefined, [], {}, new String('fixture-run')]) {
    const value = scenario();
    value.request.runId = invalid;
    rejected(value);
  }
});

test('R4 rejects noncanonical authorization IDs, payloads and server accounts', () => {
  for (const suffix of ['\n', '\r', '\r\n', '\u2028', '\u2029', ' ', '\t', '\0', '\x01', 'é']) {
    const value = scenario();
    assert.throws(() => authorizationFor(value, { authorizationId: `fixture-authorization${suffix}` }), /INVALID_FIXTURE/);
    assert.throws(() => authorizationFor(value, { payload: `fixture-visibility${suffix}` }), /INVALID_FIXTURE/);
    value.expectedServer.account += suffix;
    assert.throws(() => authorizationFor(value), /INVALID_FIXTURE/);
  }
});

test('R4 combines wire substitution, identity mutation and replay fail-closed behavior', () => {
  const value = scenario();
  value.openingEvidence.server.connectionId = 'fixture-other';
  replaceWire(value, JSON.stringify({ v: 1, r: 'fixture-run', s: 'fixture-other', q: 'fixture-request', o: 'deviceVisibility', p: 'fixture-visibility' }));
  rejected(value);
  value.openingEvidence.server.connectionId = 'fixture-connection';
  value.clock = createSyntheticClockFixture([100, 105, 110, 120, 130, 130]);
  rejected(value);
  assert.equal(value.store.snapshot().snapshot.records[0].state, 'REJECTED');
  assert.equal(value.store.reserve(value.request, 1000).simulation, 'REJECTED');
});

test('R4 rejects reentrant mutation even when the overall deadline also expires', () => {
  const value = scenario();
  value.stream.overallDeadlineMs = 30;
  const chunk = value.stream.events[0].bytes;
  let getterCalls = 0;
  Object.defineProperty(chunk, 'length', { get() { getterCalls++; value.expectedServer.endpoint = 'fixture-other'; return 3; } });
  rejected(value);
  assert.equal(getterCalls, 0);
});

function trustedRequesterFixture(overrides = {}) {
  const value = scenario();
  const harness = createTrustedSyntheticHarness();
  const approval = { kind: 'SYNTHETIC_AUTHORIZATION_ONLY', authorizationId: 'fixture-r5-approval',
    runId: value.request.runId, sessionId: value.request.sessionId, requestId: value.request.requestId,
    expectedServer: value.expectedServer, expectedObserver: value.expectedObserver, protocolVersion: 1,
    operation: 'deviceVisibility', payload: 'fixture-visibility', scope: 'FIXTURE_READ_ONLY', issuedAtMs: 90, expiresAtMs: 200,
    ...overrides };
  const requester = harness.createRequester({ requesterId: 'fixture-requester-a', approval, request: value.request,
    openingEvidence: value.openingEvidence, closingEvidence: value.closingEvidence, stream: value.stream,
    ticks: [100, 105, 110, 120, 130, 130], completion: value.completion });
  return { harness, requester, value, approval };
}

function submit(requester, events, extra = {}) {
  return requester.submit({ kind: 'SYNTHETIC_REQUEST_ONLY', requesterId: 'fixture-requester-a', events, ...extra });
}

function assertRequesterRejected(result) {
  assert.equal(result.kind, 'SYNTHETIC_MOCK_ONLY');
  assert.equal(result.classification, 'INCONCLUSIVE');
  assert.equal(result.liveAuthorization, false);
  assert.equal(result.simulation, 'REJECTED');
}

test('R5 trusted fixture issues a pinned request to a submit-only requester', () => {
  const { requester, value } = trustedRequesterFixture();
  assert.deepEqual(Object.keys(requester), ['submit']);
  assert.equal(Object.isFrozen(requester), true);
  const result = submit(requester, value.stream.events);
  assert.equal(result.simulation, 'CONSISTENT');
  assert.equal(result.classification, 'INCONCLUSIVE');
  assert.equal(result.liveAuthorization, false);
  assertRequesterRejected(submit(requester, value.stream.events));
});

for (const [label, field, injected] of [
  ['self-issued authorization', 'authorization', { kind: 'SYNTHETIC_AUTHORIZATION_ONLY' }],
  ['fabricated issuer', 'issuer', { issue() { return {}; } }],
  ['verifier substitution', 'verifier', () => ({ classification: 'PASS' })],
  ['policy replacement', 'policy', { scope: 'LIVE' }],
  ['scope escalation', 'scope', 'LIVE'],
  ['operation approval', 'operation', 'install'],
  ['clock substitution', 'clock', createSyntheticClockFixture([100, 105, 110])],
  ['replay-store substitution', 'store', createSyntheticReplayStore()],
  ['observer substitution', 'observer', { independent: true }],
  ['callback injection', 'callback', () => ({ classification: 'PASS' })],
]) {
  test(`R5 requester rejects ${label} and cannot retry through fallback`, () => {
    const { requester, value } = trustedRequesterFixture();
    assertRequesterRejected(submit(requester, value.stream.events, { [field]: injected }));
    assertRequesterRejected(submit(requester, value.stream.events));
  });
}

test('R5 requester cannot access issuer, verifier or private authorization state', () => {
  const { requester } = trustedRequesterFixture();
  for (const field of ['issue', 'evaluate', 'createRequester', 'authorization', 'policy', 'clock', 'store', 'observer']) {
    assert.equal(requester[field], undefined);
  }
  assert.throws(() => { requester.issue = () => {}; }, TypeError);
});

test('R5 raw issuer and verifier are not exported as independent fixture interfaces', () => {
  assert.equal(Object.hasOwn(syntheticModel, 'createSyntheticAuthorizationFixture'), false);
  assert.equal(Object.hasOwn(syntheticModel, 'evaluateSyntheticSecurityModel'), false);
  assert.equal(typeof syntheticModel.createTrustedSyntheticHarness, 'function');
});

test('R5 requester rejects accessors without invoking requester callbacks', () => {
  const { requester, value } = trustedRequesterFixture();
  let getterCalls = 0;
  const input = { kind: 'SYNTHETIC_REQUEST_ONLY', requesterId: 'fixture-requester-a' };
  Object.defineProperty(input, 'events', { enumerable: true, get() { getterCalls++; return value.stream.events; } });
  assertRequesterRejected(requester.submit(input));
  assert.equal(getterCalls, 0);
  assertRequesterRejected(submit(requester, value.stream.events));
});

test('R5 trusted verifier rejects a token issued in another trusted domain', () => {
  const value = scenario();
  const other = createTrustedSyntheticHarness();
  assertRequesterRejected(other.evaluate(value));
});

test('R5 requester rejects authorization copied from another requester', () => {
  const first = trustedRequesterFixture();
  const second = trustedRequesterFixture();
  const foreign = second.harness.issue(second.approval);
  assertRequesterRejected(submit(first.requester, first.value.stream.events, { authorization: foreign }));
});

test('R5 requester rejects cross-requester and cross-session identity substitution', () => {
  const { requester, value } = trustedRequesterFixture();
  assertRequesterRejected(submit(requester, value.stream.events, { requesterId: 'fixture-requester-b' }));
});

test('R5 requester rejects wire substitution and unauthorized operation', () => {
  for (const operation of ['install', 'launch', 'rideLifecycle']) {
    const { requester, value } = trustedRequesterFixture();
    const wire = JSON.stringify({ v: 1, r: 'fixture-run', s: 'fixture-session', q: 'fixture-request', o: operation, p: 'fixture-visibility' });
    replaceWire(value, wire);
    assertRequesterRejected(submit(requester, value.stream.events));
  }
});

test('R5 requester cannot mutate trusted setup after session construction', () => {
  const { requester, value, approval } = trustedRequesterFixture();
  approval.scope = 'LIVE';
  value.expectedServer.endpoint = 'fixture-other';
  value.openingEvidence.server.endpoint = 'fixture-other';
  value.closingEvidence.observer.observerId = 'fixture-other';
  value.stream.overallDeadlineMs = 1;
  value.completion.exitCode = 1;
  const result = submit(requester, value.stream.events);
  assert.equal(result.simulation, 'CONSISTENT');
  assert.equal(result.liveAuthorization, false);
  assert.equal(result.classification, 'INCONCLUSIVE');
});

test('R5 requester rejects expired synthetic authorization', () => {
  const { requester, value } = trustedRequesterFixture({ expiresAtMs: 130 });
  assertRequesterRejected(submit(requester, value.stream.events));
});

test('R5 trusted setup rejects contradictory issuer and observer evidence', () => {
  const value = scenario();
  const harness = createTrustedSyntheticHarness();
  const approval = { kind: 'SYNTHETIC_AUTHORIZATION_ONLY', authorizationId: 'fixture-r5-approval',
    runId: value.request.runId, sessionId: value.request.sessionId, requestId: value.request.requestId,
    expectedServer: value.expectedServer, expectedObserver: { ...value.expectedObserver, observerId: 'fixture-other-observer' },
    protocolVersion: 1, operation: 'deviceVisibility', payload: 'fixture-visibility', scope: 'FIXTURE_READ_ONLY', issuedAtMs: 90, expiresAtMs: 200 };
  assert.throws(() => harness.createRequester({ requesterId: 'fixture-requester-a', approval, request: value.request,
    openingEvidence: value.openingEvidence, closingEvidence: value.closingEvidence, stream: value.stream,
    ticks: [100, 105, 110, 120, 130, 130], completion: value.completion }), /INVALID_FIXTURE/);
});

test('R5 one harness rejects duplicate authorization across requester sessions', () => {
  const value = scenario();
  const harness = createTrustedSyntheticHarness();
  const approval = { kind: 'SYNTHETIC_AUTHORIZATION_ONLY', authorizationId: 'fixture-r5-approval',
    runId: value.request.runId, sessionId: value.request.sessionId, requestId: value.request.requestId,
    expectedServer: value.expectedServer, expectedObserver: value.expectedObserver, protocolVersion: 1,
    operation: 'deviceVisibility', payload: 'fixture-visibility', scope: 'FIXTURE_READ_ONLY', issuedAtMs: 90, expiresAtMs: 200 };
  const config = { requesterId: 'fixture-requester-a', approval, request: value.request, openingEvidence: value.openingEvidence,
    closingEvidence: value.closingEvidence, stream: value.stream, ticks: [100, 105, 110, 120, 130, 130], completion: value.completion };
  const first = harness.createRequester(config);
  const second = harness.createRequester({ ...config, requesterId: 'fixture-requester-b' });
  assert.equal(submit(first, value.stream.events).simulation, 'CONSISTENT');
  assertRequesterRejected(second.submit({ kind: 'SYNTHETIC_REQUEST_ONLY', requesterId: 'fixture-requester-b', events: value.stream.events }));
});