import assert from 'node:assert/strict';
import test from 'node:test';
import { buildOfflineProfile } from '../scripts/run-offline-regression.mjs';

const runId = '12345678-1234-4234-8234-123456789abc';

test('serial offline profile disables database flags and excludes inherited credentials', () => {
  const profile = buildOfflineProfile({
    PATH: 'synthetic-path', RUN_ACCOUNT_DELETION_DB_TESTS: '1', RUN_ISOLATED_AUTH_TESTS: '1',
    RUN_REHEARSAL_AUTH_TESTS: '1', DATABASE_URL: 'untrusted', GOOGLE_APPLICATION_CREDENTIALS: 'untrusted',
    NODE_OPTIONS: 'untrusted', SECRET_TOKEN: 'untrusted',
  }, runId, 'synthetic-evidence');
  assert.ok(profile.args.includes('--test-concurrency=1'));
  assert.ok(profile.args.includes('tests/*.test.mjs'));
  assert.equal(profile.env.RUN_ACCOUNT_DELETION_DB_TESTS, '0');
  assert.equal(profile.env.RUN_ISOLATED_AUTH_TESTS, '0');
  assert.equal(profile.env.RUN_REHEARSAL_AUTH_TESTS, '0');
  assert.equal(profile.env.DATABASE_URL, '');
  assert.equal(profile.env.GOOGLE_APPLICATION_CREDENTIALS, '');
  assert.equal(profile.env.TARAWA_OFFLINE_TEST_MODE, '1');
  assert.equal(profile.env.TARAWA_TEST_USE_MOCK_FIREBASE, '1');
  assert.equal(profile.env.FIREBASE_PROJECT_ID, 'tarawa-ride-web-test');
  assert.equal(profile.env.NODE_OPTIONS, undefined);
  assert.equal(profile.env.SECRET_TOKEN, undefined);
});

test('focused offline profile retains concurrency and ownership safety tests', () => {
  const profile = buildOfflineProfile({}, runId, 'synthetic-evidence', true);
  assert.ok(profile.args.includes('tests/isolatedRunnerSafety.test.mjs'));
  assert.ok(profile.args.includes('tests/databaseIsolationNegative.test.mjs'));
  assert.ok(profile.args.includes('tests/androidSyntheticTestSafety.test.mjs'));
  assert.equal(profile.args.includes('tests/*.test.mjs'), false);
  assert.throws(() => buildOfflineProfile({}, 'invalid', 'synthetic-evidence'), /UUID/);
});