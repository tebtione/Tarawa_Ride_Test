import { types } from 'node:util';

const ID = /^fixture-[a-z0-9]+(?:-[a-z0-9]+)*(?![\s\S])/;
const SID = /^S-1-5-21-(?:0|[1-9][0-9]*)-(?:0|[1-9][0-9]*)-(?:0|[1-9][0-9]*)-(?:0|[1-9][0-9]*)(?![\s\S])/;
const STATES = new Set(['PENDING', 'COMMITTED', 'REJECTED', 'INTERRUPTED', 'CLEANED']);
const stores = new WeakMap();
const clocks = new WeakMap();
const authorizations = new WeakMap();
const RESULT = (simulation, reason, extra = {}) => Object.freeze({
  classification: 'INCONCLUSIVE', kind: 'SYNTHETIC_MOCK_ONLY', liveAuthorization: false, simulation, reason, ...extra,
});

function exact(value, keys) {
  if (!value || types.isProxy(value) || Object.getPrototypeOf(value) !== Object.prototype) throw new Error('INVALID_FIXTURE');
  const descriptors = Object.getOwnPropertyDescriptors(value);
  if (Reflect.ownKeys(descriptors).length !== keys.length ||
      keys.some((key) => !Object.hasOwn(descriptors, key) || !Object.hasOwn(descriptors[key], 'value'))) throw new Error('INVALID_FIXTURE');
  return Object.freeze(Object.fromEntries(keys.map((key) => [key, descriptors[key].value])));
}

function integer(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

function fixtureId(value) {
  return typeof value === 'string' && value.length <= 56 && ID.test(value);
}

function fixtureSid(value) {
  if (typeof value !== 'string' || value.length > 56 || !SID.test(value)) return false;
  return value.split('-').slice(4).every((part) => part.length < 10 || (part.length === 10 && part <= '4294967295'));
}

export function createSyntheticClockFixture(ticks) {
  if (!Array.isArray(ticks) || types.isProxy(ticks) || ticks.length < 3 || ticks.length > 35) throw new Error('INVALID_FIXTURE');
  const descriptors = Object.getOwnPropertyDescriptors(ticks);
  if (Reflect.ownKeys(descriptors).length !== ticks.length + 1) throw new Error('INVALID_FIXTURE');
  const values = [];
  for (let index = 0; index < ticks.length; index++) {
    const descriptor = descriptors[index];
    if (!descriptor || !Object.hasOwn(descriptor, 'value') || !integer(descriptor.value) ||
        (index > 0 && descriptor.value < values[index - 1])) throw new Error('INVALID_FIXTURE');
    values.push(descriptor.value);
  }
  const clock = Object.freeze({ kind: 'SYNTHETIC_CLOCK_ONLY' });
  clocks.set(clock, { values, index: 0 });
  return clock;
}

function clockTick(clock, progress) {
  const state = clocks.get(clock);
  if (!state || state.index >= state.values.length) {
    progress.atMs = null;
    throw new Error('INVALID_FIXTURE');
  }
  const now = state.values[state.index++];
  progress.atMs = now;
  return now;
}

function claim(value) {
  value = exact(value, ['kind', 'runId', 'sessionId', 'requestId']);
  if (value.kind !== 'SYNTHETIC_MOCK_ONLY' || !fixtureId(value.runId) || !fixtureId(value.sessionId) || !fixtureId(value.requestId)) throw new Error('INVALID_FIXTURE');
  return value;
}

function record(value) {
  value = exact(value, ['authorizationId', 'runId', 'sessionId', 'requestId', 'state', 'reservedAtMs', 'failureAtMs', 'updatedAtMs']);
    if (!fixtureId(value.runId) || !fixtureId(value.sessionId) || !fixtureId(value.requestId) ||
        (value.authorizationId !== null && !fixtureId(value.authorizationId)) ||
      typeof value.state !== 'string' || !STATES.has(value.state) || !integer(value.reservedAtMs) || !integer(value.updatedAtMs) ||
      value.updatedAtMs < value.reservedAtMs || (value.failureAtMs !== null && (!integer(value.failureAtMs) || value.failureAtMs < value.reservedAtMs || value.failureAtMs > value.updatedAtMs)) ||
      (value.state === 'REJECTED' && (value.failureAtMs === null ? value.updatedAtMs !== value.reservedAtMs : value.failureAtMs !== value.updatedAtMs)) ||
      (['PENDING', 'COMMITTED', 'INTERRUPTED'].includes(value.state) && value.failureAtMs !== null) ||
      (value.state === 'PENDING' && value.updatedAtMs !== value.reservedAtMs)) throw new Error('INVALID_FIXTURE');
  return { ...value };
}

function matching(state, request) {
  const value = state.records.get(request.requestId);
  return value && value.runId === request.runId && value.sessionId === request.sessionId ? value : null;
}

function transition(store, request, next, atMs, knownTime = true) {
  const state = stores.get(store);
  const value = state && matching(state, request);
  if (!value || value.state !== 'PENDING' || !integer(atMs) || atMs < value.updatedAtMs) throw new Error('INVALID_FIXTURE');
  value.state = next;
  value.updatedAtMs = atMs;
  if (next === 'REJECTED') value.failureAtMs = knownTime ? atMs : null;
}

export function createSyntheticReplayStore(snapshot) {
  const records = new Map();
  if (snapshot !== undefined) {
    snapshot = exact(snapshot, ['kind', 'records']);
    if (snapshot.kind !== 'SYNTHETIC_MOCK_ONLY' || !Array.isArray(snapshot.records) || types.isProxy(snapshot.records) || snapshot.records.length > 128) throw new Error('INVALID_FIXTURE');
    const descriptors = Object.getOwnPropertyDescriptors(snapshot.records);
    if (Reflect.ownKeys(descriptors).length !== snapshot.records.length + 1) throw new Error('INVALID_FIXTURE');
    for (let index = 0; index < snapshot.records.length; index++) {
      const descriptor = descriptors[index];
      if (!descriptor || !Object.hasOwn(descriptor, 'value')) throw new Error('INVALID_FIXTURE');
      const candidate = descriptor.value;
      const value = record(candidate);
      if (records.has(value.requestId) || [...records.values()].some((item) =>
        item.runId === value.runId || item.sessionId === value.sessionId || (value.authorizationId !== null && item.authorizationId === value.authorizationId))) throw new Error('INVALID_FIXTURE');
      if (value.state === 'PENDING') value.state = 'INTERRUPTED';
      records.set(value.requestId, value);
    }
  }
  const store = Object.freeze({
    reserve(request, atMs, authorizationId = null) {
      try {
        request = claim(request);
        if (!integer(atMs) || (authorizationId !== null && !fixtureId(authorizationId)) || records.size >= 128 || records.has(request.requestId) || [...records.values()].some((item) =>
          item.runId === request.runId || item.sessionId === request.sessionId || (authorizationId !== null && item.authorizationId === authorizationId))) throw new Error('INVALID_FIXTURE');
        records.set(request.requestId, { authorizationId, runId: request.runId, sessionId: request.sessionId, requestId: request.requestId, state: 'PENDING', reservedAtMs: atMs, failureAtMs: null, updatedAtMs: atMs });
        return RESULT('RESERVED', 'SYNTHETIC_RESERVATION');
      } catch { return RESULT('REJECTED', 'INVALID_OR_DUPLICATE'); }
    },
    snapshot() {
      return RESULT('SNAPSHOT', 'SIMULATED_MEMORY_ONLY', { snapshot: Object.freeze({ kind: 'SYNTHETIC_MOCK_ONLY', records: Object.freeze([...records.values()].map((item) => Object.freeze({ ...item }))) }) });
    },
    cleanup(request, nowMs, retentionMs) {
      try {
        request = claim(request);
        const value = matching(stores.get(store), request);
        if (!value || !['COMMITTED', 'REJECTED'].includes(value.state) || !integer(nowMs) || !integer(retentionMs) ||
          retentionMs < 60000 || nowMs < value.updatedAtMs || nowMs - value.updatedAtMs < retentionMs ||
          (value.state === 'REJECTED' && (!integer(value.failureAtMs) || value.failureAtMs !== value.updatedAtMs))) throw new Error('INVALID_FIXTURE');
        value.state = 'CLEANED';
        value.updatedAtMs = nowMs;
        return RESULT('CLEANED', 'SIMULATED_MEMORY_ONLY');
      } catch { return RESULT('REJECTED', 'CLEANUP_BLOCKED'); }
    },
  });
  stores.set(store, { records });
  return store;
}

function server(value) {
  value = exact(value, ['pid', 'creationTimeMs', 'sid', 'account', 'image', 'endpoint', 'endpointOwnerSid', 'generation', 'connectionId']);
  if (!Number.isSafeInteger(value.pid) || value.pid < 1 || !integer(value.creationTimeMs) || !fixtureSid(value.sid) ||
      typeof value.account !== 'string' || !/^FIXTURE\\[a-z0-9]+(?:-[a-z0-9]+)*(?![\s\S])/.test(value.account) || value.account.length > 56 ||
      !fixtureId(value.image) || !fixtureId(value.endpoint) || !fixtureSid(value.endpointOwnerSid) ||
      !fixtureId(value.generation) || !fixtureId(value.connectionId)) throw new Error('INVALID_FIXTURE');
  return value;
}

function observer(value, expectedSid) {
  value = exact(value, ['kind', 'observerId', 'sid', 'independent', 'identityVerified', 'osSeparationModeled', 'evidenceProtected', 'lifecycleIndependent', 'sameAccountAccessDenied']);
  if (value.kind !== 'SYNTHETIC_OBSERVER' || !fixtureId(value.observerId) || !fixtureSid(value.sid) || value.sid === expectedSid ||
      value.independent !== true || value.identityVerified !== true || value.osSeparationModeled !== true ||
      value.evidenceProtected !== true || value.lifecycleIndependent !== true || value.sameAccountAccessDenied !== true) throw new Error('INVALID_FIXTURE');
  return value;
}

function createSyntheticAuthorizationFixture(value, issuerDomain) {
  value = exact(value, ['kind', 'authorizationId', 'runId', 'sessionId', 'requestId', 'expectedServer', 'expectedObserver',
    'protocolVersion', 'operation', 'payload', 'scope', 'issuedAtMs', 'expiresAtMs']);
  if (value.kind !== 'SYNTHETIC_AUTHORIZATION_ONLY' || !fixtureId(value.authorizationId) || !fixtureId(value.runId) ||
      !fixtureId(value.sessionId) || !fixtureId(value.requestId) || value.protocolVersion !== 1 ||
      value.operation !== 'deviceVisibility' || !fixtureId(value.payload) ||
      value.scope !== 'FIXTURE_READ_ONLY' || !integer(value.issuedAtMs) || !integer(value.expiresAtMs) ||
      value.expiresAtMs <= value.issuedAtMs || value.expiresAtMs - value.issuedAtMs > 30000) throw new Error('INVALID_FIXTURE');
  const expectedServer = server(value.expectedServer);
  const expectedObserver = observer(value.expectedObserver, expectedServer.sid);
  const wireBytes = new TextEncoder().encode(JSON.stringify({ v: value.protocolVersion, r: value.runId, s: value.sessionId, q: value.requestId, o: value.operation, p: value.payload }));
  if (wireBytes.length > 256) throw new Error('INVALID_FIXTURE');
  const authorization = Object.freeze({ kind: 'SYNTHETIC_AUTHORIZATION_ONLY' });
  authorizations.set(authorization, {
    issuerDomain,
    authorizationId: value.authorizationId, runId: value.runId, sessionId: value.sessionId, requestId: value.requestId,
    expectedServer, expectedObserver,
    issuedAtMs: value.issuedAtMs, expiresAtMs: value.expiresAtMs,
    wireBytes,
  });
  return authorization;
}

function evidence(value, expected, expectedObserver, request, atMs) {
  value = exact(value, ['kind', 'source', 'runId', 'sessionId', 'observedAtMs', 'server', 'token', 'observer']);
  if (value.kind !== 'SYNTHETIC_MOCK_ONLY' || value.source !== 'INDEPENDENT_OBSERVER_FIXTURE' ||
      value.runId !== request.runId || value.sessionId !== request.sessionId || value.observedAtMs !== atMs) throw new Error('INVALID_FIXTURE');
  const actual = server(value.server);
  if (Object.keys(expected).some((key) => expected[key] !== actual[key])) throw new Error('INVALID_FIXTURE');
  const token = exact(value.token, ['userSid', 'integrity', 'restricted', 'impersonating']);
  if (token.userSid !== expected.sid || token.integrity !== 'LOW' || token.restricted !== true || token.impersonating !== false) throw new Error('INVALID_FIXTURE');
  const actualObserver = observer(value.observer, expected.sid);
  if (Object.keys(expectedObserver).some((key) => expectedObserver[key] !== actualObserver[key])) throw new Error('INVALID_FIXTURE');
  return actualObserver;
}

function snapshotEvents(events, maxBytes) {
  if (!Array.isArray(events) || types.isProxy(events) || events.length < 1 || events.length > 32) throw new Error('INVALID_FIXTURE');
  const descriptors = Object.getOwnPropertyDescriptors(events);
  if (Reflect.ownKeys(descriptors).length !== events.length + 1) throw new Error('INVALID_FIXTURE');
  const typedPrototype = Object.getPrototypeOf(Uint8Array.prototype);
  const lengthGetter = Object.getOwnPropertyDescriptor(typedPrototype, 'length').get;
  const bufferGetter = Object.getOwnPropertyDescriptor(typedPrototype, 'buffer').get;
  const copies = [];
  let total = 0;
  for (let index = 0; index < events.length; index++) {
    const descriptor = descriptors[index];
    if (!descriptor || !Object.hasOwn(descriptor, 'value') || types.isProxy(descriptor.value)) throw new Error('INVALID_FIXTURE');
    const kind = Object.getOwnPropertyDescriptor(descriptor.value || {}, 'kind');
    if (!kind || !Object.hasOwn(kind, 'value') || !['DATA', 'EOF', 'CANCEL', 'INTERRUPT'].includes(kind.value)) throw new Error('INVALID_FIXTURE');
    const event = exact(descriptor.value, kind.value === 'DATA' ? ['kind', 'atMs', 'bytes'] : ['kind', 'atMs']);
    if (event.kind !== 'DATA') { copies.push(event); continue; }
    const source = event.bytes;
    if (types.isProxy(source) || !(source instanceof Uint8Array) || Object.getPrototypeOf(source) !== Uint8Array.prototype) throw new Error('INVALID_FIXTURE');
    const length = Reflect.apply(lengthGetter, source, []);
    const backing = Reflect.apply(bufferGetter, source, []);
    if (types.isSharedArrayBuffer(backing) || length < 1 || length > maxBytes || total + length > maxBytes ||
        Reflect.ownKeys(source).length !== length) throw new Error('INVALID_FIXTURE');
    const copy = new Uint8Array(length);
    copy.set(source);
    total += length;
    copies.push(Object.freeze({ kind: event.kind, atMs: event.atMs, bytes: copy }));
  }
  return Object.freeze(copies);
}

function parseStream(stream, progress, clock, authorization) {
  stream = exact(stream, ['kind', 'startMs', 'connectedMs', 'connectionDeadlineMs', 'readDeadlineMs', 'overallDeadlineMs', 'maxFrameBytes', 'maxSessionBytes', 'events']);
  if (stream.kind !== 'SYNTHETIC_BYTES_ONLY' || !integer(stream.startMs) || !integer(stream.connectedMs) || stream.connectedMs < stream.startMs ||
      !integer(stream.connectionDeadlineMs) || stream.connectionDeadlineMs < 1 || stream.connectionDeadlineMs > 5000 || stream.connectedMs - stream.startMs >= stream.connectionDeadlineMs ||
      !integer(stream.readDeadlineMs) || stream.readDeadlineMs < 1 || stream.readDeadlineMs > 5000 || !integer(stream.overallDeadlineMs) || stream.overallDeadlineMs < 1 || stream.overallDeadlineMs > 30000 ||
      !Number.isSafeInteger(stream.startMs + stream.overallDeadlineMs) || !Number.isSafeInteger(stream.startMs + stream.connectionDeadlineMs) ||
      stream.connectedMs - stream.startMs >= stream.overallDeadlineMs || !integer(stream.maxFrameBytes) || stream.maxFrameBytes < 1 || stream.maxFrameBytes > 256 ||
        !integer(stream.maxSessionBytes) || stream.maxSessionBytes < 5 || stream.maxSessionBytes > 512) throw new Error('INVALID_FIXTURE');
  progress.atMs = null;
  const events = snapshotEvents(stream.events, stream.maxSessionBytes);
  if (clockTick(clock, progress) !== stream.connectedMs) throw new Error('INVALID_FIXTURE');
  const buffer = new Uint8Array(stream.maxFrameBytes + 5);
  let used = 0;
  let expectedLength = null;
  let previousMs = stream.connectedMs;
  for (let index = 0; index < events.length; index++) {
    progress.atMs = null;
    const event = events[index];
    const now = clockTick(clock, progress);
    if (!integer(event.atMs) || event.atMs !== now) {
      progress.atMs = null;
      throw new Error('INVALID_FIXTURE');
    }
    if (event.atMs < previousMs || !Number.isSafeInteger(previousMs + stream.readDeadlineMs) ||
      event.atMs - previousMs >= stream.readDeadlineMs || event.atMs - stream.startMs >= stream.overallDeadlineMs) throw new Error('INVALID_FIXTURE');
    previousMs = event.atMs;
    if (event.kind === 'CANCEL' || event.kind === 'INTERRUPT') return { outcome: 'INTERRUPTED', atMs: event.atMs };
    if (event.kind === 'EOF') {
      if (index !== events.length - 1 || expectedLength === null || used !== expectedLength + 5) throw new Error('INVALID_FIXTURE');
      const payload = buffer.subarray(5, used);
      if (payload.length !== authorization.wireBytes.length || payload.some((byte, index) => byte !== authorization.wireBytes[index])) throw new Error('INVALID_FIXTURE');
      new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(payload);
      return { outcome: 'COMPLETE', atMs: event.atMs };
    }
    if (!(event.bytes instanceof Uint8Array) || event.bytes.length < 1 || used + event.bytes.length > stream.maxSessionBytes ||
        used + event.bytes.length > buffer.length) throw new Error('INVALID_FIXTURE');
    buffer.set(event.bytes, used);
    used += event.bytes.length;
    if (used >= 5 && expectedLength === null) {
      if (buffer[0] !== 1) throw new Error('INVALID_FIXTURE');
      expectedLength = new DataView(buffer.buffer).getUint32(1, false);
      if (expectedLength < 1 || expectedLength > stream.maxFrameBytes || expectedLength + 5 > stream.maxSessionBytes) throw new Error('INVALID_FIXTURE');
    }
    if (expectedLength !== null && used > expectedLength + 5) throw new Error('INVALID_FIXTURE');
  }
  throw new Error('INVALID_FIXTURE');
}

function evaluateSyntheticSecurityModel(options, issuerDomain) {
  let reserved = false;
  let reservedAt = 0;
  const progress = { atMs: null };
  let store;
  let request;
  try {
    options = exact(options, ['store', 'request', 'authorization', 'expectedServer', 'expectedObserver', 'openingEvidence', 'closingEvidence', 'stream', 'clock', 'completion', 'fault']);
    const { authorization, expectedServer, expectedObserver, openingEvidence, closingEvidence, stream, clock, completion, fault } = options;
    ({ store, request } = options);
    if (!stores.has(store) || !['NONE', 'DURING_RESERVATION', 'DURING_COMMIT', 'WRITE_FAILURE', 'FLUSH_FAILURE', 'COMMIT_FAILURE'].includes(fault)) throw new Error('INVALID_FIXTURE');
    request = claim(request);
    const expected = server(expectedServer);
    const pinnedObserver = observer(expectedObserver, expected.sid);
    const authorized = authorizations.get(authorization);
    const streamSnapshot = exact(stream, ['kind', 'startMs', 'connectedMs', 'connectionDeadlineMs', 'readDeadlineMs', 'overallDeadlineMs', 'maxFrameBytes', 'maxSessionBytes', 'events']);
    if (!authorized || authorized.issuerDomain !== issuerDomain || authorized.runId !== request.runId || authorized.sessionId !== request.sessionId || authorized.requestId !== request.requestId ||
      Object.keys(authorized.expectedServer).some((key) => authorized.expectedServer[key] !== expected[key]) ||
      Object.keys(authorized.expectedObserver).some((key) => authorized.expectedObserver[key] !== pinnedObserver[key]) ||
      !integer(streamSnapshot.startMs) || streamSnapshot.startMs < authorized.issuedAtMs || streamSnapshot.startMs >= authorized.expiresAtMs ||
      expected.creationTimeMs > streamSnapshot.startMs || clockTick(clock, progress) !== streamSnapshot.startMs) throw new Error('INVALID_FIXTURE');
    const openingObserver = evidence(openingEvidence, authorized.expectedServer, authorized.expectedObserver, request, streamSnapshot.startMs);
    reservedAt = streamSnapshot.startMs;
    progress.atMs = reservedAt;
    if (store.reserve(request, reservedAt, authorized.authorizationId).simulation !== 'RESERVED') throw new Error('INVALID_FIXTURE');
    reserved = true;
    if (fault === 'DURING_RESERVATION') {
      transition(store, request, 'INTERRUPTED', reservedAt);
      return RESULT('INTERRUPTED', 'SYNTHETIC_OPERATION_INTERRUPTED');
    }
    const parsed = parseStream(streamSnapshot, progress, clock, authorized);
    if (parsed.outcome !== 'COMPLETE') {
      transition(store, request, 'INTERRUPTED', parsed.atMs);
      return RESULT('INTERRUPTED', 'SYNTHETIC_OPERATION_INTERRUPTED');
    }
    const completionAt = clockTick(clock, progress);
    const clockState = clocks.get(clock);
    if (completionAt < parsed.atMs || completionAt >= authorized.expiresAtMs || completionAt - streamSnapshot.startMs >= streamSnapshot.overallDeadlineMs || clockState.index !== clockState.values.length) throw new Error('INVALID_FIXTURE');
    const closingObserver = evidence(closingEvidence, authorized.expectedServer, authorized.expectedObserver, request, completionAt);
    if (Object.keys(openingObserver).some((key) => openingObserver[key] !== closingObserver[key])) throw new Error('INVALID_FIXTURE');
    const completed = exact(completion, ['kind', 'source', 'runId', 'sessionId', 'requestId', 'observerId', 'exitCode', 'completedAtMs', 'evidenceProtected']);
    if (completed.kind !== 'SYNTHETIC_MOCK_ONLY' || completed.source !== 'INDEPENDENT_OBSERVER_FIXTURE' ||
      completed.runId !== request.runId || completed.sessionId !== request.sessionId || completed.requestId !== request.requestId ||
      completed.observerId !== closingObserver.observerId || completed.observerId !== openingObserver.observerId ||
      completed.exitCode !== 0 || completed.completedAtMs !== completionAt || completed.evidenceProtected !== true) throw new Error('INVALID_FIXTURE');
    if (['DURING_COMMIT', 'WRITE_FAILURE', 'FLUSH_FAILURE', 'COMMIT_FAILURE'].includes(fault)) {
      transition(store, request, 'INTERRUPTED', completionAt);
      return RESULT('INTERRUPTED', 'SYNTHETIC_OPERATION_INTERRUPTED');
    }
    transition(store, request, 'COMMITTED', completionAt);
    return RESULT('CONSISTENT', 'RUNTIME_EVIDENCE_REQUIRED');
  } catch {
    if (reserved) {
      try { transition(store, request, 'REJECTED', integer(progress.atMs) ? progress.atMs : reservedAt, integer(progress.atMs)); } catch {}
    }
    return RESULT('REJECTED', 'INVALID_FIXTURE');
  }
}

export function createTrustedSyntheticHarness() {
  const issuerDomain = Object.freeze({ kind: 'SYNTHETIC_ISSUER_DOMAIN' });
  const requesterStore = createSyntheticReplayStore();
  function snapshotEvidence(value, expected, expectedObserver, request, atMs) {
    value = exact(value, ['kind', 'source', 'runId', 'sessionId', 'observedAtMs', 'server', 'token', 'observer']);
    evidence(value, expected, expectedObserver, request, atMs);
    return Object.freeze({ ...value, server: server(value.server),
      token: exact(value.token, ['userSid', 'integrity', 'restricted', 'impersonating']), observer: observer(value.observer, expected.sid) });
  }
  return Object.freeze({
    issue(value) { return createSyntheticAuthorizationFixture(value, issuerDomain); },
    evaluate(options) { return evaluateSyntheticSecurityModel(options, issuerDomain); },
    createRequester(config) {
      config = exact(config, ['requesterId', 'approval', 'request', 'openingEvidence', 'closingEvidence', 'stream', 'ticks', 'completion']);
      if (!fixtureId(config.requesterId)) throw new Error('INVALID_FIXTURE');
      const request = claim(config.request);
      const authorization = createSyntheticAuthorizationFixture(config.approval, issuerDomain);
      const approved = authorizations.get(authorization);
      if (approved.runId !== request.runId || approved.sessionId !== request.sessionId || approved.requestId !== request.requestId) throw new Error('INVALID_FIXTURE');
      const stream = exact(config.stream, ['kind', 'startMs', 'connectedMs', 'connectionDeadlineMs', 'readDeadlineMs', 'overallDeadlineMs', 'maxFrameBytes', 'maxSessionBytes', 'events']);
      const completion = exact(config.completion, ['kind', 'source', 'runId', 'sessionId', 'requestId', 'observerId', 'exitCode', 'completedAtMs', 'evidenceProtected']);
      const openingEvidence = snapshotEvidence(config.openingEvidence, approved.expectedServer, approved.expectedObserver, request, stream.startMs);
      const closingEvidence = snapshotEvidence(config.closingEvidence, approved.expectedServer, approved.expectedObserver, request, completion.completedAtMs);
      const clock = createSyntheticClockFixture(config.ticks);
      const requesterId = config.requesterId;
      let used = false;
      return Object.freeze({
        submit(input) {
          if (used) return RESULT('REJECTED', 'REQUESTER_SESSION_CLOSED');
          used = true;
          try {
            input = exact(input, ['kind', 'requesterId', 'events']);
            if (input.kind !== 'SYNTHETIC_REQUEST_ONLY' || !fixtureId(input.requesterId) || input.requesterId !== requesterId) throw new Error('INVALID_FIXTURE');
            return evaluateSyntheticSecurityModel({ store: requesterStore, request, authorization,
              expectedServer: approved.expectedServer, expectedObserver: approved.expectedObserver, openingEvidence, closingEvidence,
              stream: { ...stream, events: input.events }, clock, completion, fault: 'NONE' }, issuerDomain);
          } catch { return RESULT('REJECTED', 'INVALID_REQUESTER_INPUT'); }
        },
      });
    },
  });
}