import path from 'node:path';

function safeText(value) {
  return String(value ?? '')
    .replace(/postgres(?:ql)?:\/\/[^\s"'<>]+/gi, '<redacted-db-url>')
    .replace(/\b(password|secret|token|authorization|api[_-]?key)\b\s*[=:]\s*[^\s,;]+/gi, '$1=<redacted>')
    .slice(0, 1000);
}

function safeScalar(value) {
  return typeof value === 'number' || typeof value === 'boolean' || value === null ? value : '<omitted>';
}

export function sanitizeTestEvent(event) {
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
      message: '<omitted: untrusted error text>',
      expected: safeScalar(cause.expected),
      actual: safeScalar(cause.actual),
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