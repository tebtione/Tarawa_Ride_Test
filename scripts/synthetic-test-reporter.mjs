import path from 'node:path';

export function sanitizeEvidenceText(value, limit = 4000) {
  return String(value ?? '')
    .replace(/(?:postgres(?:ql)?|https?):\/\/[^\s"'<>]+/gi, '<redacted-url>')
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer <redacted>')
    .replace(/\b(password|passphrase|secret|token|authorization|api[_-]?key|account_deletion_test_key)(["']?\s*[=:]\s*["']?)[^\s,;"']+/gi, '$1$2<redacted>')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '<redacted-email>')
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, '<redacted-token>')
    .replace(/\b(?:sk|pk)_(?:live|test)_[A-Za-z0-9_-]+\b/gi, '<redacted-key>')
    .replace(/[A-Za-z]:\\Users\\[^\\\s]+/gi, '<user-home>')
    .replace(/(?<!\d)\+?\d[\d ()-]{7,}\d(?!\d)/g, '<redacted-number>')
    .slice(0, limit);
}

  const safeText = sanitizeEvidenceText;

function safeScalar(value) {
  if (typeof value === 'string') return safeText(value);
  return typeof value === 'number' || typeof value === 'boolean' || value === null ? value : '<omitted>';
}

export function sanitizeTestEvent(event) {
  if (event.type === 'test:diagnostic' && typeof event.data?.message === 'string' && event.data.message.startsWith('synthetic-pool-teardown:')) {
    try {
      const value = JSON.parse(event.data.message.slice('synthetic-pool-teardown:'.length));
      const counts = (item) => item && ['total', 'idle', 'waiting'].every((key) => Number.isSafeInteger(item[key]) && item[key] >= 0);
      if (!counts(value.before) || !counts(value.after) || !Number.isSafeInteger(value.elapsedMs) || value.elapsedMs < 0) return null;
      return { runId: process.env.TARAWA_DATABASE_RUN_ID || null, type: 'synthetic:pool-teardown', before: { total: value.before.total, idle: value.before.idle, waiting: value.before.waiting }, after: { total: value.after.total, idle: value.after.idle, waiting: value.after.waiting }, elapsedMs: value.elapsedMs };
    } catch { return null; }
  }
  if (event.type === 'test:diagnostic' && typeof event.data?.message === 'string' && event.data.message.startsWith('synthetic-qualification:')) {
    try {
      const value = JSON.parse(event.data.message.slice('synthetic-qualification:'.length));
      const fields = ['phase', 'revokeCalls', 'deleteCalls', 'effects', 'providerDeleted', 'jobStatus', 'leaseOwned', 'providerResultPersisted', 'sessionRevoked', 'retentionVerified'];
      if (!['after-timeout', 'after-restart'].includes(value.phase) || !['retry', 'completed'].includes(value.jobStatus)) return null;
      const result = { runId: process.env.TARAWA_DATABASE_RUN_ID || null, type: 'synthetic:qualification' };
      for (const field of fields) if (value[field] !== undefined && (typeof value[field] === 'boolean' || Number.isSafeInteger(value[field]) || ['phase', 'jobStatus'].includes(field))) result[field] = value[field];
      return result;
    } catch { return null; }
  }
  if (event.type === 'test:summary') {
    const counts = event.data?.counts || {};
    return {
      runId: /^[0-9a-f-]{36}$/i.test(process.env.TARAWA_DATABASE_RUN_ID || '') ? process.env.TARAWA_DATABASE_RUN_ID : null,
      type: event.type,
      success: Boolean(event.data?.success),
      counts: Object.fromEntries(['tests', 'passed', 'failed', 'cancelled', 'skipped', 'todo', 'suites'].map((key) => [key, Number.isInteger(counts[key]) ? counts[key] : null])),
      durationMs: Number.isFinite(event.data?.duration_ms) ? event.data.duration_ms : null,
    };
  }
  if (!['test:start', 'test:pass', 'test:fail', 'test:plan'].includes(event.type)) return null;
  const data = event.data || {};
  const result = {
    runId: /^[0-9a-f-]{36}$/i.test(process.env.TARAWA_DATABASE_RUN_ID || '') ? process.env.TARAWA_DATABASE_RUN_ID : null,
    type: event.type,
    name: safeText(data.name),
    file: data.file ? safeText(path.relative(process.cwd(), data.file)) : null,
    line: Number.isInteger(data.line) ? data.line : null,
    nesting: Number.isInteger(data.nesting) ? data.nesting : null,
    testNumber: Number.isInteger(data.testNumber) ? data.testNumber : null,
    testId: Number.isInteger(data.testId) ? data.testId : null,
    parentId: Number.isInteger(data.parentId) ? data.parentId : null,
  };
  if (Number.isFinite(data.details?.duration_ms)) result.durationMs = data.details.duration_ms;
  if (data.skip) result.skip = typeof data.skip === 'string' ? safeText(data.skip) : true;
  if (data.todo) result.todo = typeof data.todo === 'string' ? safeText(data.todo) : true;
  if (Number.isInteger(data.count)) result.count = data.count;
  const error = data.details?.error;
  if (error) {
    const cause = error.cause || error;
    result.error = {
      code: safeText(error.code || cause.code || ''),
      failureType: safeText(error.failureType || cause.failureType || ''),
      name: safeText(cause.name || error.name || 'Error'),
      message: safeText(cause.message || error.message || ''),
      expected: safeScalar(cause.expected),
      actual: safeScalar(cause.actual),
      operator: typeof cause.operator === 'string' ? safeText(cause.operator) : null,
      stack: typeof cause.stack === 'string' ? safeText(cause.stack.split(/\r?\n/).slice(0, 16).join('\n')) : null,
    };
  }
  return result;
}

export default async function* syntheticTestReporter(source) {
  for await (const event of source) {
    const sanitized = sanitizeTestEvent(event);
    if (sanitized) yield `${JSON.stringify(sanitized)}\n`;
  }
}