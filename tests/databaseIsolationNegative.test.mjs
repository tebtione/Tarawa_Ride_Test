import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { assertSyntheticDatabaseTarget, SYNTHETIC_DATABASE_MODE } from '../src/lib/databaseIsolation.ts';

function isolatedEnvironment(overrides = {}) {
  const cluster = 'C:\\Temp\\TarawaRideSynthetic-12345678-1234-4234-8234-123456789abc';
  return {
    TARAWA_DATABASE_MODE: SYNTHETIC_DATABASE_MODE,
    TARAWA_DATABASE_RUN_ID: '12345678-1234-4234-8234-123456789abc',
    TARAWA_DATABASE_HOST: '127.0.0.1',
    TARAWA_DATABASE_PORT: '5433',
    TARAWA_DATABASE_CLUSTER_DIR: cluster,
    TARAWA_DATABASE_ALLOWLIST: 'tarawa_auth_synthetic_test,tarawa_ride_rehearsal_test,tarawa_account_deletion_synthetic_test,tarawa_deletion_rollback_test',
    TARAWA_DATABASE_ROLE_ALLOWLIST: 'tarawa_synthetic_operator,tarawa_deletion_operator',
    TARAWA_ISOLATED_DATABASE_URL: 'postgresql://tarawa_synthetic_operator:isolated-test-secret@127.0.0.1:5433/tarawa_auth_synthetic_test',
    DATABASE_URL: 'postgresql://tarawa_synthetic_operator:isolated-test-secret@127.0.0.1:5433/tarawa_auth_synthetic_test',
    ...overrides,
  };
}

function assertRejectedWithoutConnection(overrides) {
  let connectionAttempts = 0;
  const connect = () => { connectionAttempts += 1; };
  assert.throws(() => {
    const env = isolatedEnvironment(overrides);
    assertSyntheticDatabaseTarget(env);
    connect();
  }, /Synthetic database isolation rejected|Error/);
  assert.equal(connectionAttempts, 0);
}

test('paired synthetic deletion URLs pass validation while a mismatched application URL fails', () => {
  const deletionUrl = 'postgresql://tarawa_deletion_operator:isolated-test-secret@127.0.0.1:5433/tarawa_account_deletion_synthetic_test';
  const env = isolatedEnvironment({
    TARAWA_DATABASE_CLUSTER_DIR: path.resolve('.tarawa-independent-synthetic', '12345678-1234-4234-8234-123456789abc'),
    TARAWA_ISOLATED_DATABASE_URL: deletionUrl,
    DATABASE_URL: deletionUrl,
  });
  assert.equal(assertSyntheticDatabaseTarget(env).database, 'tarawa_account_deletion_synthetic_test');
  assert.throws(() => assertSyntheticDatabaseTarget({ ...env, DATABASE_URL: 'postgresql://tarawa_synthetic_operator:isolated-test-secret@127.0.0.1:5433/tarawa_auth_synthetic_test' }), /differs from the approved isolated URL/);
});

test('synthetic isolation rejects original and reserved databases before connection', () => {
  for (const database of ['tarawa_ride_test', 'tarawa_ride', 'postgres', 'template1']) {
    const url = `postgresql://tarawa_synthetic_operator:isolated-test-secret@127.0.0.1:5433/${database}`;
    assertRejectedWithoutConnection({
      TARAWA_ISOLATED_DATABASE_URL: url,
      DATABASE_URL: url,
    });
  }
});

test('synthetic isolation rejects port 5432, non-loopback hosts, mismatched URLs, and unknown roles', () => {
  assertRejectedWithoutConnection({
    TARAWA_DATABASE_PORT: '5432',
  });
  assertRejectedWithoutConnection({
    TARAWA_ISOLATED_DATABASE_URL: 'postgresql://tarawa_synthetic_operator:isolated-test-secret@localhost:5433/tarawa_auth_synthetic_test',
  });
  assertRejectedWithoutConnection({
    DATABASE_URL: 'postgresql://tarawa_synthetic_operator:isolated-test-secret@127.0.0.1:5433/tarawa_ride_rehearsal_test',
  });
  assertRejectedWithoutConnection({
    TARAWA_ISOLATED_DATABASE_URL: 'postgresql://unexpected_role:isolated-test-secret@127.0.0.1:5433/tarawa_auth_synthetic_test',
    DATABASE_URL: 'postgresql://unexpected_role:isolated-test-secret@127.0.0.1:5433/tarawa_auth_synthetic_test',
  });
});

test('synthetic isolation rejects inherited cloud SQL fallbacks', () => {
  assertRejectedWithoutConnection({ SQL_HOST: '127.0.0.1' });
  assertRejectedWithoutConnection({ SQL_DB_NAME: 'tarawa_ride_test' });
  assertRejectedWithoutConnection({ DEVELOPMENT_TEST_DATABASE_URL: 'postgresql://tarawa_synthetic_operator:secret@127.0.0.1:5433/tarawa_auth_synthetic_test' });
});
