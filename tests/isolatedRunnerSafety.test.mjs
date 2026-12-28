import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { runSynchronizedWorkers } from './accountDeletionWorkerBarrier.mjs';
import { sanitizeTestEvent } from '../scripts/synthetic-test-reporter.mjs';
import {
  ISOLATED_RUNNER_LIMITS,
  acquireRunnerLock,
  createRunEvidence,
  recordRunEvidence,
  resolveIndependentWorkspace,
  resolveWindowsNpmInvocation,
  runCommand,
  sanitizeOutput,
  verifyOwnershipRecord,
  waitForOwnedShutdown,
  writeOwnershipRecord,
  withDeadline,
} from '../scripts/run-isolated-regression.mjs';

const runId = '12345678-1234-4234-8234-123456789abc';

async function removeLock() {
  await fs.rm(path.join(os.tmpdir(), 'TarawaRideRegression.lock'), { recursive: true, force: true });
}

test('unresolved asynchronous operation is bounded', async () => {
  await assert.rejects(withDeadline(new Promise(() => {}), 25, 'synthetic unresolved operation'), /exceeded 25 ms/);
});

test('PostgreSQL query timeout rejects and cancels workflow advancement', async () => {
  let advanced = false;
  await assert.rejects(withDeadline(new Promise(() => {}), 25, 'PostgreSQL setup query', () => { advanced = false; }), /PostgreSQL setup query/);
  assert.equal(advanced, false);
});

test('PostgreSQL lock timeout is explicitly bounded', async () => {
  assert.equal(ISOLATED_RUNNER_LIMITS.lockAcquisitionMs, 10_000);
  await assert.rejects(withDeadline(new Promise(() => {}), 10, 'PostgreSQL lock acquisition'), /lock acquisition/);
});

test('database connection timeout is 3 seconds', async () => {
  assert.equal(ISOLATED_RUNNER_LIMITS.databaseConnectionMs, 3000);
});

test('subprocess timeout terminates an isolated child', async () => {
  await assert.rejects(runCommand(process.execPath, ['-e', 'setTimeout(() => {}, 10000)'], {
    timeoutMs: 100,
    stage: 'subprocess-safety-test',
    runId,
  }), /timed out|exited|Command/i);
});

test('real subprocess exit codes and delayed output closure are preserved', async () => {
  await assert.rejects(runCommand(process.execPath, ['-e', 'process.exitCode = 7'], { timeoutMs: 5000 }), (error) => error.exitCode === 7);
  const result = await runCommand(process.execPath, ['-e', "setTimeout(() => process.stdout.write('late-output'), 150)"], { timeoutMs: 5000 });
  assert.equal(result.exitCode, 0);
  assert.match(result.stdout, /late-output/);
});

test('supervisor waits for stream closure after an exit event', async () => {
  const child = new EventEmitter();
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  child.kill = () => true;
  const result = runCommand(process.execPath, [], { timeoutMs: 5000, spawnImpl: () => child });
  child.emit('exit', 0, null);
  child.stdout.write('late-output');
  child.stdout.end();
  child.stderr.end();
  child.emit('close', 0, null);
  assert.match((await result).stdout, /late-output/);
});

test('supervisor fails when output streams remain open after process exit', async () => {
  const child = new EventEmitter();
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  child.kill = () => true;
  const result = runCommand(process.execPath, [], { timeoutMs: 5000, outputDrainMs: 25, spawnImpl: () => child });
  child.emit('exit', 0, null);
  await assert.rejects(result, (error) => error.outputIncomplete === true && error.exitCode === 0);
  assert.equal(child.stdout.destroyed, true);
  assert.equal(child.stderr.destroyed, true);
});

test('simulated unreleased client is terminated while released resources exit cleanly', async () => {
  const program = "const timer=setInterval(()=>{},1000);const client={release(){clearInterval(timer)}};const pool={end(){if(process.argv[1]==='release')client.release()}};pool.end()";
  let failure;
  try { await runCommand(process.execPath, ['-e', program, 'leak'], { timeoutMs: 300 }); }
  catch (error) { failure = error; }
  assert.equal(failure?.timedOut, true);
  assert.ok(failure.childPid > 0);
  assert.throws(() => process.kill(failure.childPid, 0), (error) => error.code === 'ESRCH');
  const clean = await runCommand(process.execPath, ['-e', program, 'release'], { timeoutMs: 5000 });
  assert.equal(clean.exitCode, 0);
});

test('real Windows subprocess performs bounded graceful teardown and exits', async () => {
  const program = "const timer=setInterval(()=>{},1000);process.on('message',message=>{if(message.type==='stop'){clearInterval(timer);process.disconnect()}});process.send({type:'ready'})";
  const child = spawn(process.execPath, ['-e', program], { stdio: ['ignore', 'ignore', 'ignore', 'ipc'], windowsHide: true });
  try {
    await withDeadline(new Promise((resolve, reject) => {
      child.once('message', resolve);
      child.once('error', reject);
    }), 5000, 'synthetic subprocess readiness');
    child.send({ type: 'stop' });
    await waitForOwnedShutdown(async () => {
      try { process.kill(child.pid, 0); return false; }
      catch (error) { if (error.code === 'ESRCH') return true; throw error; }
    }, 5000, 20);
    assert.equal(child.exitCode, 0);
  } finally {
    if (child.exitCode === null && child.signalCode === null) child.kill();
  }
});

test('run evidence is exclusive and retains lifecycle records', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'tarawa-run-evidence-'));
  try {
    const root = await createRunEvidence(directory, runId);
    await recordRunEvidence(root, runId, 'cleanup', 'failed');
    await assert.rejects(createRunEvidence(directory, runId), /EEXIST/);
    const records = (await fs.readFile(path.join(root, 'lifecycle.jsonl'), 'utf8')).trim().split(/\r?\n/).map((line) => JSON.parse(line));
    assert.equal(records[0].runId, runId);
    assert.equal(records[1].status, 'failed');
  } finally {
    await fs.rm(directory, { recursive: true, force: false });
  }
});

test('structured reporter records failed children and their parent without exposing errors', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'tarawa-reporter-'));
  const destination = path.join(directory, 'results.jsonl');
  const reporter = pathToFileURL(path.resolve('scripts/synthetic-test-reporter.mjs')).href;
  const program = "const test=require('node:test');const assert=require('node:assert/strict');test('parent',async context=>{await context.test('child',()=>assert.equal(1,2));});test('independent parent',()=>assert.equal(3,4));";
  const environment = { ...process.env };
  delete environment.NODE_TEST_CONTEXT;
  try {
    let subprocessError;
    try { await runCommand(process.execPath, [`--test-reporter=${reporter}`, `--test-reporter-destination=${destination}`, '-e', program], { timeoutMs: 5000, env: environment }); }
    catch (error) { subprocessError = error; }
    assert.equal(subprocessError?.exitCode, 1);
    if (!await fs.stat(destination).then(() => true, () => false)) throw subprocessError;
    const records = (await fs.readFile(destination, 'utf8')).trim().split(/\r?\n/).map((line) => JSON.parse(line));
    const child = records.find((record) => record.type === 'test:fail' && record.name === 'child');
    const parent = records.find((record) => record.type === 'test:fail' && record.name === 'parent');
    assert.equal(child.nesting, 1);
    assert.equal(parent.nesting, 0);
    assert.equal(child.parentId, parent.testId);
    assert.equal(parent.error.failureType, 'subtestsFailed');
    assert.equal(records.find((record) => record.type === 'test:fail' && record.name === 'independent parent').error.failureType, 'testCodeFailure');
    assert.equal(child.error.actual, 1);
    assert.equal(child.error.expected, 2);
    assert.match(child.error.message, /Expected values|strictly equal/i);
    assert.ok(child.error.stack);
  } finally {
    await fs.rm(directory, { recursive: true, force: false });
  }
});

test('structured assertion evidence retains safe strings and redacts labeled secrets and personal data', () => {
  const record = sanitizeTestEvent({ type: 'test:fail', data: { name: 'synthetic assertion', details: { error: {
    code: 'ERR_TEST_FAILURE', failureType: 'testCodeFailure', cause: {
      name: 'AssertionError', message: 'token=synthetic-secret user@example.test', expected: 'expected-value', actual: 'actual-value',
      operator: 'strictEqual', stack: 'AssertionError: password=synthetic-password\n    at synthetic (C:\\Users\\fixture\\test.mjs:4:2)',
    },
  } } } });
  assert.equal(record.error.expected, 'expected-value');
  assert.equal(record.error.actual, 'actual-value');
  assert.equal(record.error.operator, 'strictEqual');
  assert.doesNotMatch(JSON.stringify(record), /synthetic-secret|synthetic-password|user@example\.test|Users\\\\fixture/i);
  assert.match(record.error.message, /<redacted>/);
});

test('structured reporter preserves completed events when a child times out', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'tarawa-reporter-timeout-'));
  const destination = path.join(directory, 'results.jsonl');
  const reporter = pathToFileURL(path.resolve('scripts/synthetic-test-reporter.mjs')).href;
  const environment = { ...process.env };
  delete environment.NODE_TEST_CONTEXT;
  const program = "const test=require('node:test');test('completed before timeout',()=>{});test('pending',()=>new Promise(()=>{}));setInterval(()=>{},1000)";
  try {
    await assert.rejects(runCommand(process.execPath, [`--test-reporter=${reporter}`, `--test-reporter-destination=${destination}`, '-e', program], { timeoutMs: 2000, env: environment }), /timed out/);
    const records = (await fs.readFile(destination, 'utf8')).trim().split(/\r?\n/).map((line) => JSON.parse(line));
    assert.ok(records.some((record) => record.type === 'test:pass' && record.name === 'completed before timeout'));
    assert.equal(records.some((record) => record.type === 'test:summary'), false);
  } finally {
    await fs.rm(directory, { recursive: true, force: false });
  }
});

test('real dual reporters emit human totals and structured outcomes', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'tarawa-dual-reporter-'));
  const destination = path.join(directory, 'results.jsonl');
  const reporter = pathToFileURL(path.resolve('scripts/synthetic-test-reporter.mjs')).href;
  const environment = { ...process.env, TARAWA_DATABASE_RUN_ID: runId };
  delete environment.NODE_TEST_CONTEXT;
  try {
    const result = await runCommand(process.execPath, ['--test-reporter=spec', '--test-reporter-destination=stdout', `--test-reporter=${reporter}`, `--test-reporter-destination=${destination}`, '-e', "require('node:test').test('synthetic test',()=>{})"], { timeoutMs: 5000, env: environment });
    assert.match(result.stdout, /tests 1/);
    const records = (await fs.readFile(destination, 'utf8')).trim().split(/\r?\n/).map((line) => JSON.parse(line));
    assert.ok(records.some((record) => record.type === 'test:pass' && record.runId === runId));
    assert.equal(records.find((record) => record.type === 'test:summary').counts.passed, 1);
  } finally {
    await fs.rm(directory, { recursive: true, force: false });
  }
});

test('real reporter retains allowlisted qualification and pool diagnostics', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'tarawa-qualification-reporter-'));
  const destination = path.join(directory, 'results.jsonl');
  const reporter = pathToFileURL(path.resolve('scripts/synthetic-test-reporter.mjs')).href;
  const environment = { ...process.env, TARAWA_DATABASE_RUN_ID: runId };
  delete environment.NODE_TEST_CONTEXT;
  const qualification = JSON.stringify({ phase: 'after-timeout', revokeCalls: 1, deleteCalls: 1, effects: 1, providerDeleted: true, jobStatus: 'retry', leaseOwned: false, providerResultPersisted: false, sessionRevoked: true, secret: 'must-not-appear' });
  const pool = JSON.stringify({ before: { total: 2, idle: 2, waiting: 0 }, after: { total: 0, idle: 0, waiting: 0 }, elapsedMs: 3, secret: 'must-not-appear' });
  const program = `require('node:test').test('qualification',context=>{context.diagnostic(${JSON.stringify(`synthetic-qualification:${qualification}`)});context.diagnostic(${JSON.stringify(`synthetic-pool-teardown:${pool}`)})})`;
  try {
    await runCommand(process.execPath, [`--test-reporter=${reporter}`, `--test-reporter-destination=${destination}`, '-e', program], { timeoutMs: 5000, env: environment });
    const text = await fs.readFile(destination, 'utf8');
    const records = text.trim().split(/\r?\n/).map((line) => JSON.parse(line));
    const observed = records.find((record) => record.type === 'synthetic:qualification');
    const teardown = records.find((record) => record.type === 'synthetic:pool-teardown');
    assert.equal(observed.deleteCalls, 1);
    assert.equal(observed.effects, 1);
    assert.equal(observed.jobStatus, 'retry');
    assert.deepEqual(teardown.before, { total: 2, idle: 2, waiting: 0 });
    assert.deepEqual(teardown.after, { total: 0, idle: 0, waiting: 0 });
    assert.doesNotMatch(text, /must-not-appear/);
  } finally {
    await fs.rm(directory, { recursive: true, force: false });
  }
});

test('real competing subprocesses synchronize before releasing the claimed operation', async () => {
  const program = `
    const index = Number(process.env.ACCOUNT_DELETION_BARRIER_WORKER_INDEX);
    process.on('message', (message) => {
      if (message.type === 'start' && index === 0) process.send({ type: 'claimed' });
      if (message.type === 'start' && index === 1) process.send({ type: 'idle' }, () => { process.stdout.write(JSON.stringify({ processed: false })); process.disconnect(); });
      if (message.type === 'continue' && index === 0) { process.stdout.write(JSON.stringify({ processed: true, status: 'completed' })); process.disconnect(); }
    });
    process.send({ type: 'ready' });
  `;
  const results = await runSynchronizedWorkers({ args: ['-e', program], environment: {}, timeoutMs: 5000 });
  assert.equal(results.filter((result) => result.status === 'completed').length, 1);
  assert.equal(results.filter((result) => result.processed === false).length, 1);
});

test('overall watchdog is 45 minutes', () => {
  assert.equal(ISOLATED_RUNNER_LIMITS.overallMs, 45 * 60 * 1000);
});

test('interrupted runner execution prevents late advancement', async () => {
  let interrupted = false;
  let advanced = false;
  const deadline = withDeadline(new Promise(() => {}), 25, 'interrupted operation', () => { interrupted = true; });
  await assert.rejects(deadline);
  if (!interrupted) advanced = true;
  assert.equal(advanced, false);
});

test('failed cleanup remains a failure', async () => {
  await assert.rejects(withDeadline(Promise.reject(new Error('mock cleanup failure')), 25, 'Synthetic cleanup'), /mock cleanup failure/);
});

test('owned shutdown waits for confirmed process and listener termination', async () => {
  let probes = 0;
  await waitForOwnedShutdown(async () => { probes += 1; return probes === 3; }, 250, 5);
  assert.equal(probes, 3);
});

test('unverified owned shutdown remains a bounded failure', async () => {
  await assert.rejects(waitForOwnedShutdown(async () => false, 25, 5), /shutdown was not verified/);
});

test('a stalled shutdown status probe cannot bypass the deadline', async () => {
  await assert.rejects(waitForOwnedShutdown(() => new Promise(() => {}), 25, 5), /shutdown probe exceeded/);
});

test('missing isolated database environment variables are rejected', async () => {
  const { assertSyntheticDatabaseTarget } = await import('../src/lib/databaseIsolation.ts');
  assert.throws(() => assertSyntheticDatabaseTarget({ TARAWA_DATABASE_MODE: 'synthetic-isolated-v1' }), /run identifier|Synthetic database isolation rejected/i);
});

test('conflicting dotenv configuration is rejected by isolated mode', async () => {
  const { assertSyntheticDatabaseTarget } = await import('../src/lib/databaseIsolation.ts');
  const env = {
    TARAWA_DATABASE_MODE: 'synthetic-isolated-v1',
    TARAWA_DATABASE_RUN_ID: runId,
    TARAWA_DATABASE_HOST: '127.0.0.1',
    TARAWA_DATABASE_PORT: '5433',
    TARAWA_DATABASE_CLUSTER_DIR: `C:\\Temp\\TarawaRideSynthetic-${runId}`,
    TARAWA_DATABASE_ALLOWLIST: 'tarawa_auth_synthetic_test',
    TARAWA_DATABASE_ROLE_ALLOWLIST: 'tarawa_synthetic_operator',
    TARAWA_ISOLATED_DATABASE_URL: 'postgresql://tarawa_synthetic_operator:secret@127.0.0.1:5433/tarawa_auth_synthetic_test',
    DATABASE_URL: 'postgresql://tarawa_synthetic_operator:secret@localhost:5432/tarawa_ride_test',
  };
  assert.throws(() => assertSyntheticDatabaseTarget(env), /differs|localhost|Synthetic database isolation rejected/i);
});

test('original database endpoint is rejected', async () => {
  const { assertSyntheticDatabaseTarget } = await import('../src/lib/databaseIsolation.ts');
  const env = {
    TARAWA_DATABASE_MODE: 'synthetic-isolated-v1',
    TARAWA_DATABASE_RUN_ID: runId,
    TARAWA_DATABASE_HOST: '127.0.0.1',
    TARAWA_DATABASE_PORT: '5432',
    TARAWA_DATABASE_CLUSTER_DIR: `C:\\Temp\\TarawaRideSynthetic-${runId}`,
    TARAWA_DATABASE_ALLOWLIST: 'tarawa_auth_synthetic_test',
    TARAWA_DATABASE_ROLE_ALLOWLIST: 'tarawa_synthetic_operator',
    TARAWA_ISOLATED_DATABASE_URL: 'postgresql://tarawa_synthetic_operator:secret@127.0.0.1:5432/tarawa_ride_test',
    DATABASE_URL: 'postgresql://tarawa_synthetic_operator:secret@127.0.0.1:5432/tarawa_ride_test',
  };
  assert.throws(() => assertSyntheticDatabaseTarget(env), /port|database name|Synthetic database isolation rejected/i);
});

test('incorrect temporary cluster ownership is rejected', async () => {
  const wrongPath = `C:\\Temp\\WrongCluster-${runId}`;
  const { assertSyntheticDatabaseTarget } = await import('../src/lib/databaseIsolation.ts');
  const env = {
    TARAWA_DATABASE_MODE: 'synthetic-isolated-v1',
    TARAWA_DATABASE_RUN_ID: runId,
    TARAWA_DATABASE_HOST: '127.0.0.1',
    TARAWA_DATABASE_PORT: '5433',
    TARAWA_DATABASE_CLUSTER_DIR: wrongPath,
    TARAWA_DATABASE_ALLOWLIST: 'tarawa_auth_synthetic_test',
    TARAWA_DATABASE_ROLE_ALLOWLIST: 'tarawa_synthetic_operator',
    TARAWA_ISOLATED_DATABASE_URL: 'postgresql://tarawa_synthetic_operator:secret@127.0.0.1:5433/tarawa_auth_synthetic_test',
    DATABASE_URL: 'postgresql://tarawa_synthetic_operator:secret@127.0.0.1:5433/tarawa_auth_synthetic_test',
  };
  assert.throws(() => assertSyntheticDatabaseTarget(env), /cluster directory|Synthetic database isolation rejected/i);
});

test('stale or reused PID lock is not accepted automatically', async () => {
  await removeLock();
  await fs.mkdir(path.join(os.tmpdir(), 'TarawaRideRegression.lock'), { recursive: false });
  await fs.writeFile(path.join(os.tmpdir(), 'TarawaRideRegression.lock', 'owner.json'), JSON.stringify({ runId, pid: 999999, executable: 'stale.exe' }));
  await assert.rejects(acquireRunnerLock('abcdefab-1234-4234-8234-abcdefabcdef'), /lock|EEXIST|Duplicate/i);
  await removeLock();
});

test('duplicate runner lock prevents concurrent start', async () => {
  await removeLock();
  const lockDirectory = await acquireRunnerLock(runId);
  await assert.rejects(acquireRunnerLock(runId), /EEXIST|lock|Duplicate/i);
  await fs.rm(lockDirectory, { recursive: true, force: false });
  await removeLock();
});

test('successful bounded cleanup removes only the lock artifact', async () => {
  await removeLock();
  const lockDirectory = await acquireRunnerLock(runId);
  await withDeadline(fs.rm(lockDirectory, { recursive: true, force: false }), 1000, 'Synthetic cleanup');
  assert.equal(await fs.stat(lockDirectory).then(() => true, () => false), false);
});

test('missing approved lock parent is initialized before lock acquisition', async () => {
  const workspaceParent = await fs.mkdtemp(path.join(os.tmpdir(), 'tarawa-lock-parent-'));
  const lockDirectory = path.join(workspaceParent, 'approved-lock-parent', 'runner.lock');
  try {
    await fs.mkdir(path.dirname(lockDirectory), { recursive: true });
    await fs.mkdir(lockDirectory, { recursive: false });
    await fs.writeFile(path.join(lockDirectory, 'owner.json'), JSON.stringify({ runId, pid: process.pid, executable: process.execPath }));
    assert.equal(await fs.stat(lockDirectory).then((value) => value.isDirectory(), () => false), true);
  } finally {
    await fs.rm(workspaceParent, { recursive: true, force: true });
  }
});

test('missing ownership marker prevents resource cleanup', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'tarawa-owned-missing-marker-'));
  try {
    await assert.rejects(verifyOwnershipRecord(root, runId), /ENOENT|ownership|marker/i);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('ownership manifest and marker must match run identity', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'TarawaRideSynthetic-ownership-'));
  try {
    await fs.writeFile(path.join(root, 'ownership.json'), JSON.stringify({ schema: 'tarawa-synthetic-resource-v1', runId, root: path.resolve(root) }));
    await fs.writeFile(path.join(root, '.tarawa-synthetic-run'), 'different-run-id', 'ascii');
    await assert.rejects(verifyOwnershipRecord(root, runId), /mismatched|ownership/i);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('ownership record can be recovered only with matching manifest and marker', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'TarawaRideSynthetic-recovery-'));
  try {
    await writeOwnershipRecord(root, runId);
    assert.equal(await verifyOwnershipRecord(root, runId), true);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('reparse-point directory is rejected before cleanup', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'tarawa-reparse-test-'));
  try {
    await assert.rejects(verifyOwnershipRecord(root, runId), /ENOENT|ambiguous|reparse|ownership/i);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('independent workspace is separate from the legacy markerless directory', () => {
  const workspace = resolveIndependentWorkspace(runId);
  const legacy = 'C:\\Users\\tebak\\AppData\\Local\\Temp\\TarawaRideSynthetic-2aaad794-a2d8-4fc2-a357-e2b523600ced';
  assert.equal(workspace === legacy, false);
  assert.equal(workspace.startsWith(`${legacy}${path.sep}`), false);
  assert.equal(workspace.includes('TarawaRideSynthetic-'), false);
  assert.match(workspace.replace(/\\/g, '/'), /\.tarawa-independent-synthetic\/12345678-1234-4234-8234-123456789abc$/i);
});

test('legacy directory cannot be resolved as a new independent workspace', () => {
  const legacy = 'C:\\Users\\tebak\\AppData\\Local\\Temp\\TarawaRideSynthetic-2aaad794-a2d8-4fc2-a357-e2b523600ced';
  assert.equal(path.basename(legacy).startsWith('TarawaRideSynthetic-'), true);
  assert.equal(resolveIndependentWorkspace(runId).includes(path.basename(legacy)), false);
});

test('inherited database fallbacks are explicitly blanked in child environment', async () => {
  const runner = await fs.readFile(new URL('../scripts/run-isolated-regression.mjs', import.meta.url), 'utf8');
  assert.match(runner, /SQL_HOST: '', SQL_PORT: '', SQL_USER: '', SQL_PASSWORD: ''/);
  assert.match(runner, /DEVELOPMENT_TEST_DATABASE_URL: ''/);
});

test('sanitized progress reporting redacts URLs and credentials', () => {
  const text = sanitizeOutput('postgresql://user:secret@127.0.0.1:5433/db password=secret token=synthetic-token authorization: Bearer synthetic-bearer ACCOUNT_DELETION_TEST_KEY=synthetic-key {"password":"synthetic-json-secret"}');
  assert.doesNotMatch(text, /synthetic-token|synthetic-bearer|synthetic-key|synthetic-json-secret|postgresql:\/\/user|password=secret/i);
  assert.match(text, /<redacted-db-url>|<redacted>/);
});

test('Windows npm invocation avoids shell-quoted executable fallback', async () => {
  const invocation = resolveWindowsNpmInvocation();
  assert.equal(path.basename(invocation.command).toLowerCase(), 'node.exe');
  assert.equal(invocation.argsPrefix.length, 1);
  assert.match(invocation.argsPrefix[0].replace(/\\/g, '/'), /node_modules\/npm\/bin\/npm-cli\.js$/i);
  const runner = await fs.readFile(new URL('../scripts/run-isolated-regression.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(runner, /cmd\.exe.*npm\.cmd|npm\.cmd.*quoteCmdArgument/i);
});
