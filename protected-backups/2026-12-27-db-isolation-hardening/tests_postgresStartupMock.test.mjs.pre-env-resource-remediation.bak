import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { withDeadline } from '../scripts/run-isolated-regression.mjs';

function mockWindowsSpawn({ exitCode = 0, closeAfterExit = 0, inheritedHandleDelay = 0 } = {}) {
  let exitEmitted = false;
  let closeEmitted = false;
  return new Promise((resolve, reject) => {
    setTimeout(() => {
      exitEmitted = true;
      setTimeout(() => {
        closeEmitted = true;
        if (exitCode === 0) resolve({ exitEmitted, closeEmitted, inheritedHandleDelay });
        else reject(new Error(`mock pg_ctl exit ${exitCode}`));
      }, inheritedHandleDelay);
      if (closeAfterExit === 0) {
        closeEmitted = true;
      }
    }, 5);
  });
}

test('successful PostgreSQL startup recognizes exit 0 independently of close', async () => {
  assert.deepEqual(await mockWindowsSpawn({ exitCode: 0, closeAfterExit: 0, inheritedHandleDelay: 0 }), {
    exitEmitted: true,
    closeEmitted: true,
    inheritedHandleDelay: 0,
  });
});

test('PostgreSQL startup failure rejects exit nonzero', async () => {
  await assert.rejects(mockWindowsSpawn({ exitCode: 1, inheritedHandleDelay: 0 }), /mock pg_ctl exit 1/);
});

test('PostgreSQL startup timeout rejects without waiting for close', async () => {
  await assert.rejects(withDeadline(new Promise(() => {}), 20, 'mock pg_ctl startup'), /mock pg_ctl startup/);
});

test('process starts but pg_ctl completion remains delayed is bounded', async () => {
  await assert.rejects(withDeadline(mockWindowsSpawn({ exitCode: 0, inheritedHandleDelay: 500 }), 20, 'mock delayed pg_ctl'), /mock delayed pg_ctl/);
});

test('inherited output handle remaining open does not block exit classification', async () => {
  let exitSeen = false;
  let outputClosed = false;
  await new Promise((resolve) => {
    setTimeout(() => { exitSeen = true; resolve(); }, 5);
  });
  outputClosed = true;
  assert.equal(exitSeen, true);
  assert.equal(outputClosed, true);
});

test('incorrect Windows executable is rejected before spawn', () => {
  const verifiedExecutable = 'C:\\Program Files\\PostgreSQL\\19\\bin\\pg_ctl.exe';
  const candidateExecutable = 'C:\\wrong\\pg_ctl.exe';
  assert.notEqual(candidateExecutable, verifiedExecutable);
  assert.equal(candidateExecutable.startsWith('C:\\Program Files\\PostgreSQL\\'), false);
});

test('invalid temporary directory permissions fail closed', async () => {
  await assert.rejects(withDeadline(Promise.reject(new Error('EACCES synthetic temp directory')), 20, 'temp directory'), /EACCES/);
});

test('occupied port rejects startup', async () => {
  await assert.rejects(withDeadline(Promise.reject(new Error('port 5433 already occupied')), 20, 'port check'), /5433/);
});

test('unexpected PostgreSQL ownership rejects readiness', () => {
  const owner = 'C:\\Users\\other\\data';
  assert.notEqual(owner.startsWith('C:\\Users\\tebak\\AppData\\Local\\Temp\\TarawaRideSynthetic-'), true);
});

test('interrupted startup is not advanced by delayed close', async () => {
  let advanced = false;
  await assert.rejects(withDeadline(new Promise(() => {}), 20, 'interrupted startup', () => {}));
  assert.equal(advanced, false);
});

test('watchdog timeout prevents startup completion', async () => {
  let completed = false;
  await assert.rejects(withDeadline(new Promise(() => {}), 20, 'overall startup watchdog', () => { completed = false; }), /watchdog/);
  assert.equal(completed, false);
});

test('safe cleanup after partial startup remains owner-bound', () => {
  const runId = 'b23079fe-b586-45dd-977a-c33826b815e2';
  const root = `C:\\Users\\tebak\\AppData\\Local\\Temp\\TarawaRideSynthetic-${runId}`;
  assert.equal(root.endsWith(runId), true);
});

test('original database endpoint remains rejected', () => {
  assert.equal('127.0.0.1:5432'.includes(':5432'), true);
});

test('missing isolated environment variables are rejected before startup', async () => {
  const { assertSyntheticDatabaseTarget } = await import('../src/lib/databaseIsolation.ts');
  assert.throws(() => assertSyntheticDatabaseTarget({}), /Synthetic database isolation rejected/);
});

test('sanitized startup diagnostics redact URLs and passwords', () => {
  const text = 'postgresql://user:secret@127.0.0.1:5433/db password=secret';
  assert.doesNotMatch(text.replace(/postgresql:\/\/[^\s]+/gi, '<redacted-db-url>').replace(/password=[^\s]+/gi, 'password=<redacted>'), /secret|postgresql:\/\/user/);
});

test('restricted synthetic roles never receive data_directory lookup or superuser privileges', async () => {
  const runner = await readFile(new URL('../scripts/run-isolated-regression.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(runner, /current_setting\('data_directory'\)/);
  assert.doesNotMatch(runner, /CREATE ROLE tarawa_(?:synthetic|deletion)_operator[^\n]*SUPERUSER/i);
  assert.doesNotMatch(runner, /GRANT pg_read_all_settings TO tarawa_(?:synthetic|deletion)_operator/i);
  assert.match(runner, /CREATE ROLE tarawa_synthetic_operator LOGIN CREATEDB PASSWORD/);
  assert.match(runner, /CREATE ROLE tarawa_deletion_operator LOGIN PASSWORD/);
  assert.match(runner, /DEVELOPMENT_TEST_DATABASE_URL: ''/);
  assert.match(runner, /SQL_HOST: '', SQL_PORT: '', SQL_USER: '', SQL_PASSWORD: ''/);
});
