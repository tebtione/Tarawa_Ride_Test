import { randomUUID } from 'node:crypto';

const criteria = new Set([
  'startup', 'status_bar_safe_area', 'sticky_header', 'navigation', 'scroll_reset',
  'pickup_destination_layout', 'utah_synthetic_setup', 'fare_route_display',
  'simulated_payment_label', 'driver_availability', 'route_progress', 'cancellation',
  'cancelled_simulated_not_paid', 'wallet_balance_unchanged',
]);
const outcomes = new Set(['observed', 'not_observed', 'inconclusive']);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const fields = ['runId', 'evidenceId', 'observedUtc', 'source', 'criterion', 'outcome'];

function exactData(value, names) {
  if (!value || typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype) throw new Error();
  const keys = Reflect.ownKeys(value);
  const descriptors = Object.getOwnPropertyDescriptors(value);
  if (keys.length !== names.length || names.some((name) => !Object.hasOwn(descriptors, name) || !Object.hasOwn(descriptors[name], 'value'))) throw new Error();
  return Object.fromEntries(names.map((name) => [name, descriptors[name].value]));
}

function isUtc(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
}

export function validateVisualEvidenceBatch(records, expectedRunId) {
  try {
    if (typeof expectedRunId !== 'string' || !uuid.test(expectedRunId) || !Array.isArray(records) || records.length < 1 || records.length > 128) throw new Error();
    const seen = new Set();
    for (const candidate of records) {
      const record = exactData(candidate, fields);
      if (record.runId !== expectedRunId || typeof record.evidenceId !== 'string' || !uuid.test(record.evidenceId) || seen.has(record.evidenceId) ||
          !isUtc(record.observedUtc) || record.source !== 'operator_attestation' || !criteria.has(record.criterion) || !outcomes.has(record.outcome)) throw new Error();
      seen.add(record.evidenceId);
    }
    return true;
  } catch {
    throw new Error('Visual evidence rejected.');
  }
}

export function createVisualEvidenceSession() {
  const runId = randomUUID();
  const seen = new Set();
  return Object.freeze({
    runId,
    observe(input) {
      try {
        const observation = exactData(input, ['criterion', 'outcome']);
        if (typeof observation.criterion !== 'string' || typeof observation.outcome !== 'string' ||
            observation.criterion.length > 64 || observation.outcome.length > 32 ||
            !criteria.has(observation.criterion) || !outcomes.has(observation.outcome)) throw new Error();
        const record = Object.freeze({
          runId,
          evidenceId: randomUUID(),
          observedUtc: new Date().toISOString(),
          source: 'operator_attestation',
          criterion: observation.criterion,
          outcome: observation.outcome,
        });
        validateVisualEvidenceBatch([record], runId);
        if (seen.has(record.evidenceId)) throw new Error();
        seen.add(record.evidenceId);
        return record;
      } catch {
        throw new Error('Visual evidence rejected.');
      }
    },
  });
}

export function publishVisualEvidence() {
  throw new Error('Visual evidence publication is disabled.');
}