const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const HASH = /^[A-F0-9]{64}$/;
const SID = /^S-1-5-21-(?:[0-9]+-){3}[0-9]+$/;
const MAX_EVIDENCE_AGE_MS = 1000;
const MAX_DURATION_MS = 5000;
const MAX_RESPONSE_BYTES = 65536;
const MAX_REQUESTS = 32;

function exact(value, keys) {
  if (!value || Object.getPrototypeOf(value) !== Object.prototype) throw new Error('INVALID_FIXTURE');
  const descriptors = Object.getOwnPropertyDescriptors(value);
  if (Reflect.ownKeys(descriptors).length !== keys.length ||
      keys.some((key) => !Object.hasOwn(descriptors, key) || !Object.hasOwn(descriptors[key], 'value'))) throw new Error('INVALID_FIXTURE');
  return value;
}

function fixtureArray(value, limit) {
  if (!Array.isArray(value) || value.length < 1 || value.length > limit) throw new Error('INVALID_FIXTURE');
  const descriptors = Object.getOwnPropertyDescriptors(value);
  if (Reflect.ownKeys(descriptors).length !== value.length + 1) throw new Error('INVALID_FIXTURE');
  for (let index = 0; index < value.length; index++) {
    if (!Object.hasOwn(descriptors[index] || {}, 'value')) throw new Error('INVALID_FIXTURE');
  }
  return value;
}

function timestamp(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

function identity(value) {
  exact(value, ['serverInstanceId', 'connectionId', 'executableSha256', 'pid', 'creationTimeMs', 'account', 'sid', 'boundary']);
  if (!ID.test(value.serverInstanceId) || !ID.test(value.connectionId) || !HASH.test(value.executableSha256) ||
      !Number.isSafeInteger(value.pid) || value.pid < 1 || !timestamp(value.creationTimeMs) ||
      typeof value.account !== 'string' || !/^FIXTURE\\[A-Za-z0-9_-]{1,32}$/.test(value.account) ||
      !SID.test(value.sid) || value.boundary !== 'FIXTURE_ISOLATED') throw new Error('INVALID_FIXTURE');
  return value;
}

function validateEvidence(value, expected, runId, atMs, notBeforeMs = 0) {
  exact(value, ['kind', 'source', 'runId', 'observedAtMs', 'connectionBinding', 'identity']);
  if (value.kind !== 'SYNTHETIC_MOCK_ONLY' || value.source !== 'INDEPENDENT_OBSERVER_FIXTURE' ||
      value.runId !== runId || value.connectionBinding !== 'SIMULATED_BOUND' || !timestamp(value.observedAtMs) ||
      value.observedAtMs > atMs || value.observedAtMs < notBeforeMs || atMs - value.observedAtMs > MAX_EVIDENCE_AGE_MS) throw new Error('INVALID_FIXTURE');
  const actual = identity(value.identity);
  if (actual.creationTimeMs > value.observedAtMs || Object.keys(expected).some((key) => actual[key] !== expected[key])) throw new Error('INVALID_FIXTURE');
}

function validateResponse(response, request, maxBytes) {
  exact(response, ['requestId', 'operation', 'status', 'payload']);
  exact(response.payload, ['deviceCount', 'fixtureLabel']);
  if (typeof response.requestId !== 'string' || typeof response.operation !== 'string' || typeof response.status !== 'string' ||
      typeof response.payload.fixtureLabel !== 'string' || !Number.isSafeInteger(response.payload.deviceCount)) throw new Error('INVALID_FIXTURE');
  if (Buffer.byteLength(JSON.stringify(response), 'utf8') > maxBytes ||
      response.payload.fixtureLabel !== 'SYNTHETIC_ONLY' ||
      !Number.isSafeInteger(response.payload.deviceCount) || response.payload.deviceCount < 0 || response.payload.deviceCount > 1 ||
      response.requestId !== request.requestId || response.operation !== request.operation || response.status !== 'OK') throw new Error('INVALID_FIXTURE');
}

export function createOfflineServerIdentityFixtureHarness() {
  const consumedAuthorizations = new Set();
  const consumedRunIds = new Set();
  const consumedRequestIds = new Set();
  return Object.freeze({
    evaluate(scenario) {
      try {
        exact(scenario, ['kind', 'authorization', 'openingEvidence', 'requests', 'nowMs']);
        if (scenario.kind !== 'SYNTHETIC_MOCK_ONLY' || !timestamp(scenario.nowMs)) throw new Error('INVALID_FIXTURE');
        const approval = exact(scenario.authorization, ['kind', 'authorizationId', 'runId', 'issuedAtMs', 'expiresAtMs',
          'allowedOperations', 'maxDurationMs', 'maxResponseBytes', 'expectedIdentity']);
        if (approval.kind !== 'SYNTHETIC_MOCK_ONLY' || !ID.test(approval.authorizationId) || !ID.test(approval.runId) ||
            !timestamp(approval.issuedAtMs) || !timestamp(approval.expiresAtMs) || approval.issuedAtMs > scenario.nowMs ||
            scenario.nowMs >= approval.expiresAtMs || approval.expiresAtMs - approval.issuedAtMs > 300000 ||
            !Number.isSafeInteger(approval.maxDurationMs) || approval.maxDurationMs < 1 || approval.maxDurationMs > MAX_DURATION_MS ||
            !Number.isSafeInteger(approval.maxResponseBytes) || approval.maxResponseBytes < 1 || approval.maxResponseBytes > MAX_RESPONSE_BYTES ||
            fixtureArray(approval.allowedOperations, 1)[0] !== 'deviceVisibility') throw new Error('INVALID_FIXTURE');
        if (consumedAuthorizations.has(approval.authorizationId) || consumedRunIds.has(approval.runId)) throw new Error('INVALID_FIXTURE');
        consumedAuthorizations.add(approval.authorizationId);
        consumedRunIds.add(approval.runId);
        const expected = identity(approval.expectedIdentity);
        validateEvidence(scenario.openingEvidence, expected, approval.runId, scenario.nowMs, approval.issuedAtMs);
        let lastMs = scenario.nowMs;
        for (const request of fixtureArray(scenario.requests, MAX_REQUESTS)) {
          exact(request, ['requestId', 'runId', 'operation', 'startedAtMs', 'finishedAtMs', 'outcome', 'beforeEvidence', 'afterEvidence', 'completion', 'response']);
          if (!ID.test(request.requestId) || consumedRequestIds.has(request.requestId)) throw new Error('INVALID_FIXTURE');
          consumedRequestIds.add(request.requestId);
          if (request.runId !== approval.runId || request.operation !== 'deviceVisibility' ||
              !approval.allowedOperations.includes(request.operation) || !timestamp(request.startedAtMs) || !timestamp(request.finishedAtMs) ||
              request.startedAtMs < lastMs || request.finishedAtMs < request.startedAtMs || request.finishedAtMs >= approval.expiresAtMs ||
              request.finishedAtMs - request.startedAtMs > approval.maxDurationMs || request.outcome !== 'completed') throw new Error('INVALID_FIXTURE');
          validateEvidence(request.beforeEvidence, expected, approval.runId, request.startedAtMs, approval.issuedAtMs);
          validateEvidence(request.afterEvidence, expected, approval.runId, request.finishedAtMs, request.startedAtMs);
          const completion = exact(request.completion, ['kind', 'source', 'runId', 'requestId', 'observedAtMs']);
          if (completion.kind !== 'SYNTHETIC_MOCK_ONLY' || completion.source !== 'INDEPENDENT_OBSERVER_FIXTURE' ||
              completion.runId !== approval.runId || completion.requestId !== request.requestId ||
              !timestamp(completion.observedAtMs) || completion.observedAtMs < request.startedAtMs || completion.observedAtMs > request.finishedAtMs) throw new Error('INVALID_FIXTURE');
          validateResponse(request.response, request, approval.maxResponseBytes);
          lastMs = request.finishedAtMs;
        }
        return Object.freeze({ classification: 'INCONCLUSIVE', simulation: 'CONSISTENT', reason: 'RUNTIME_EVIDENCE_REQUIRED' });
      } catch {
        return Object.freeze({ classification: 'INCONCLUSIVE', simulation: 'REJECTED', reason: 'INVALID_FIXTURE' });
      }
    },
  });
}