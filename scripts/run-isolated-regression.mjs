import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { promises as fs } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import pg from 'pg';
import { sanitizeEvidenceText } from './synthetic-test-reporter.mjs';
import { createDurableTestOutput } from './durable-test-output.mjs';
import {
  assertSyntheticDatabaseTarget,
  SYNTHETIC_DATABASE_MODE,
} from '../src/lib/databaseIsolation.ts';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const approvedPort = 5433;
const baseDatabases = [
  'tarawa_auth_synthetic_test',
  'tarawa_ride_rehearsal_test',
  'tarawa_account_deletion_synthetic_test',
  'tarawa_deletion_rollback_test',
];
const safeInheritedKeys = [
  'PATH', 'Path', 'SystemRoot', 'WINDIR', 'TEMP', 'TMP', 'USERPROFILE',
  'APPDATA', 'LOCALAPPDATA', 'ProgramFiles', 'ProgramFiles(x86)', 'ComSpec',
  'PATHEXT', 'NUMBER_OF_PROCESSORS', 'PROCESSOR_ARCHITECTURE', 'OS',
  'HOMEDRIVE', 'HOMEPATH', 'CI', 'TERM', 'FORCE_COLOR', 'NO_COLOR',
];
const forbiddenInheritedKeys = [
  'DATABASE_URL', 'DEVELOPMENT_TEST_DATABASE_URL', 'SQL_HOST', 'SQL_PORT',
  'SQL_USER', 'SQL_PASSWORD', 'SQL_DB_NAME', 'SQL_ADMIN_USER',
  'SQL_ADMIN_PASSWORD', 'GOOGLE_APPLICATION_CREDENTIALS', 'FIREBASE_CONFIG',
  'FIREBASE_AUTH_EMULATOR_HOST', 'STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET',
];
let activeChild;
let interrupted = false;

export const ISOLATED_RUNNER_LIMITS = Object.freeze({
  overallMs: 45 * 60 * 1000,
  databaseReadinessMs: 15 * 1000,
  databaseConnectionMs: 3 * 1000,
  setupQueryMs: 30 * 1000,
  migrationQueryMs: 120 * 1000,
  lockAcquisitionMs: 10 * 1000,
  clusterInitializationMs: 120 * 1000,
  clusterStartupMs: 30 * 1000,
  defaultSubprocessMs: 300 * 1000,
  integratedTestMs: 720 * 1000,
  shutdownMs: 30 * 1000,
  cleanupMs: 120 * 1000,
  heartbeatMs: 30 * 1000,
});

export function emitProgress(runId, stage, status, timeoutMs, detail = '') {
  const timeout = Number.isFinite(timeoutMs) ? ` timeout_ms=${timeoutMs}` : '';
  const suffix = detail ? ` ${detail.replace(/\s+/g, ' ').slice(0, 500)}` : '';
  process.stdout.write(`[isolated-run ${runId} utc=${new Date().toISOString()} stage=${stage} status=${status}${timeout}${suffix}]\n`);
}

function emitHeartbeat(runId, stage, startMs, timeoutMs) {
  const elapsedMs = Date.now() - startMs;
  process.stdout.write(`[isolated-heartbeat ${runId} utc=${new Date().toISOString()} stage=${stage} elapsed_ms=${elapsedMs} timeout_ms=${timeoutMs}]\n`);
}

export function withDeadline(promise, timeoutMs, label, onTimeout) {
  let timer;
  return new Promise((resolve, reject) => {
    timer = setTimeout(() => {
      try { onTimeout?.(); } catch {}
      reject(new Error(`${label} exceeded ${timeoutMs} ms.`));
    }, timeoutMs);
    promise.then(
      (value) => { clearTimeout(timer); resolve(value); },
      (error) => { clearTimeout(timer); reject(error); },
    );
  });
}

function quoteCmdArgument(value) {
  return `"${String(value).replaceAll('"', '""')}"`;
}

export function sanitizeOutput(text) {
  return sanitizeEvidenceText(text, Number.MAX_SAFE_INTEGER)
    .replace(/(PGPASSWORD|DATABASE_URL|TARAWA_ISOLATED_DATABASE_URL)=.*/gi, '$1=<redacted>');
}

export async function createRunEvidence(base, runId) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(runId)) throw new Error('Evidence requires a valid run identifier.');
  await fs.mkdir(base, { recursive: true });
  const directory = await fs.lstat(base);
  if (!directory.isDirectory() || directory.isSymbolicLink()) throw new Error('Refusing ambiguous evidence directory.');
  const root = path.join(base, runId);
  await fs.mkdir(root, { recursive: false });
  const file = await fs.open(path.join(root, 'lifecycle.jsonl'), 'wx', 0o600);
  try {
    await file.writeFile(`${JSON.stringify({ runId, stage: 'runner', status: 'started', utc: new Date().toISOString() })}\n`, 'utf8');
    await file.sync();
  } finally {
    await file.close();
  }
  return root;
}

export async function recordRunEvidence(root, runId, stage, status, detail = {}) {
  const file = await fs.open(path.join(root, 'lifecycle.jsonl'), 'a');
  try {
    await file.writeFile(`${JSON.stringify({ runId, stage, status, utc: new Date().toISOString(), ...detail })}\n`, 'utf8');
    await file.sync();
  } finally {
    await file.close();
  }
}

export async function collectSourceBaseline(root = repoRoot) {
  const files = [];
  async function visit(relative) {
    const full = path.join(root, relative);
    const item = await fs.lstat(full);
    if (item.isSymbolicLink()) throw new Error('Refusing symbolic links in source evidence.');
    if (item.isDirectory()) {
      for (const entry of (await fs.readdir(full)).sort()) await visit(path.join(relative, entry));
    } else if (item.isFile()) {
      const digest = createHash('sha256').update(await fs.readFile(full)).digest('hex');
      files.push({ path: relative.replaceAll('\\', '/'), sha256: digest });
    }
  }
  for (const entry of ['src', 'tests', 'scripts', 'drizzle', 'package.json', 'server.ts']) await visit(entry);
  return files;
}

export async function verifyStructuredTestEvidence(filePath, runId, { allowSkipped = false } = {}) {
  const text = await fs.readFile(filePath, 'utf8');
  if (!text.endsWith('\n')) throw new Error('Structured test evidence is incomplete.');
  let records;
  try { records = text.trim().split(/\r?\n/).map((line) => JSON.parse(line)); }
  catch { throw new Error('Structured test evidence is malformed.'); }
  if (records.some((record) => record.runId !== runId)) throw new Error('Structured test evidence has a mismatched run identifier.');
  const summary = records.filter((record) => record.type === 'test:summary').at(-1);
  const counts = summary?.counts;
  if (!summary?.success || !counts || !Number.isSafeInteger(counts.tests) || counts.tests < 1 || counts.failed !== 0 || counts.cancelled !== 0 || counts.todo !== 0 || (!allowSkipped && counts.skipped !== 0)) {
    throw new Error('Structured test evidence does not establish a successful run.');
  }
  const outcomes = records.filter((record) => record.type === 'test:pass' || record.type === 'test:fail');
  const passed = outcomes.filter((record) => record.type === 'test:pass' && !record.skip && !record.todo).length;
  const skipped = outcomes.filter((record) => record.type === 'test:pass' && Boolean(record.skip)).length;
  if (outcomes.length !== counts.tests || passed !== counts.passed || skipped !== counts.skipped || outcomes.some((record) => record.type === 'test:fail')) {
    throw new Error('Structured test outcome inventory does not match its summary.');
  }
  return counts;
}

function randomSecret() {
  return randomBytes(48).toString('base64url');
}

function makeDatabaseUrl(username, password, database, port) {
  const url = new URL('postgresql://127.0.0.1');
  url.username = username;
  url.password = password;
  url.port = String(port);
  url.pathname = `/${database}`;
  return url.toString();
}

export function buildSyntheticChildEnvironment(parentEnvironment, input) {
  const env = {};
  for (const key of safeInheritedKeys) {
    if (parentEnvironment[key] !== undefined) env[key] = parentEnvironment[key];
  }
  for (const key of forbiddenInheritedKeys) delete env[key];
  Object.assign(env, {
    SQL_HOST: '', SQL_PORT: '', SQL_USER: '', SQL_PASSWORD: '', SQL_DB_NAME: '',
    SQL_ADMIN_USER: '', SQL_ADMIN_PASSWORD: '', DEVELOPMENT_TEST_DATABASE_URL: '',
    NODE_ENV: 'production',
    FIREBASE_PROJECT_ID: 'tarawa-ride-web-test',
    ENABLE_UTAH_TEST_AREA: 'false',
    ENABLE_DEVELOPMENT_TEST_PAYMENTS: 'false',
    STRIPE_MODE: 'test',
    TARAWA_DATABASE_MODE: SYNTHETIC_DATABASE_MODE,
    TARAWA_DATABASE_RUN_ID: input.runId,
    TARAWA_DATABASE_HOST: '127.0.0.1',
    TARAWA_DATABASE_PORT: String(input.port),
    TARAWA_DATABASE_CLUSTER_DIR: input.clusterDirectory,
    TARAWA_DATABASE_ALLOWLIST: input.allowlist.join(','),
    TARAWA_DATABASE_ROLE_ALLOWLIST: 'tarawa_synthetic_operator,tarawa_deletion_operator',
    TARAWA_ISOLATED_DATABASE_URL: input.databaseUrl,
    DATABASE_URL: input.databaseUrl,
    TARAWA_TEST_USE_MOCK_FIREBASE: '1',
    RUN_ISOLATED_AUTH_TESTS: '1',
    RUN_REHEARSAL_AUTH_TESTS: '1',
    RUN_ACCOUNT_DELETION_DB_TESTS: '1',
    REHEARSAL_TEST_DATABASE_URL: input.rehearsalUrl,
    ACCOUNT_DELETION_TEST_DATABASE_URL: input.deletionUrl,
    ACCOUNT_DELETION_TEST_KEY: input.deletionTestKey,
  });
  assertSyntheticDatabaseTarget(env);
  assertSyntheticDatabaseTarget({
    ...env,
    DATABASE_URL: input.rehearsalUrl,
    TARAWA_ISOLATED_DATABASE_URL: input.rehearsalUrl,
  });
  assertSyntheticDatabaseTarget({
    ...env,
    DATABASE_URL: input.deletionUrl,
    TARAWA_ISOLATED_DATABASE_URL: input.deletionUrl,
  });
  return env;
}

export async function writeOwnershipRecord(root, runId) {
  const manifestPath = path.join(root, 'ownership.json');
  const markerPath = path.join(root, '.tarawa-synthetic-run');
  await fs.writeFile(manifestPath, JSON.stringify({
    schema: 'tarawa-synthetic-resource-v1',
    runId,
    root: path.resolve(root),
    createdUtc: new Date().toISOString(),
  }), { encoding: 'utf8', flag: 'wx' });
  await fs.writeFile(markerPath, runId, { encoding: 'ascii', flag: 'wx' });
  return { manifestPath, markerPath };
}

export async function verifyOwnershipRecord(root, runId) {
  const item = await fs.lstat(root);
  if (!item.isDirectory() || item.isSymbolicLink()) throw new Error('Refusing ambiguous or reparse-point temporary directory.');
  const manifestPath = path.join(root, 'ownership.json');
  const markerPath = path.join(root, '.tarawa-synthetic-run');
  const manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8'));
  const marker = (await fs.readFile(markerPath, 'utf8')).trim();
  if (manifest.schema !== 'tarawa-synthetic-resource-v1') throw new Error('Refusing unknown ownership manifest schema.');
  if (manifest.runId !== runId || marker !== runId) throw new Error('Refusing mismatched temporary resource ownership.');
  if (path.resolve(manifest.root) !== path.resolve(root)) throw new Error('Refusing canonical temporary resource path mismatch.');
  return true;
}

export async function cleanupOwnedRun({ root, runId, dataDirectory, clusterStarted, stopCluster }) {
  const resolvedRoot = path.resolve(root);
  const independentWorkspaceRoot = path.resolve(repoRoot, '.tarawa-independent-synthetic', runId);
  if (resolvedRoot !== independentWorkspaceRoot) {
    throw new Error('Refusing cleanup outside the verified independent workspace.');
  }
  await verifyOwnershipRecord(resolvedRoot, runId);
  if (clusterStarted) {
    if (path.resolve(dataDirectory) !== path.join(resolvedRoot, 'data')) {
      throw new Error('Refusing to stop a cluster outside this run-owned directory.');
    }
    await stopCluster(dataDirectory);
  }
  await withDeadline(
    fs.rm(resolvedRoot, { recursive: true, force: false }),
    ISOLATED_RUNNER_LIMITS.cleanupMs,
    'Synthetic cleanup',
  );
}

export async function waitForOwnedShutdown(isStopped, timeoutMs, intervalMs = 100) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const remaining = deadline - Date.now();
    if (await withDeadline(Promise.resolve().then(isStopped), remaining, 'Owned PostgreSQL shutdown probe')) return;
    await new Promise((resolve) => setTimeout(resolve, Math.min(intervalMs, Math.max(0, deadline - Date.now()))));
  }
  throw new Error(`Owned PostgreSQL shutdown was not verified within ${timeoutMs} ms.`);
}

async function assertPortAvailable(port) {
  const listener = net.createServer();
  await new Promise((resolve, reject) => {
    listener.once('error', reject);
    listener.listen(port, '127.0.0.1', resolve);
  });
  await new Promise((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
}

async function readPostmasterIdentity(dataDirectory, strict = false) {
  const pidFile = path.join(dataDirectory, 'postmaster.pid');
  let text;
  try { text = await fs.readFile(pidFile, 'utf8'); }
  catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
  const pid = Number(text.split(/\r?\n/)[0]);
  if (Number.isSafeInteger(pid) && pid > 0) return pid;
  if (strict) throw new Error('Synthetic postmaster PID file is malformed.');
  return null;
}

export async function startPostgresWithReadiness({ pgCtl, dataDirectory, logFile, port, runId }) {
  emitProgress(runId, 'pg_ctl.exe', 'started', ISOLATED_RUNNER_LIMITS.clusterStartupMs);
  const child = spawn(pgCtl, [
    '-D', dataDirectory, '-l', logFile, '-o',
    `-h 127.0.0.1 -p ${port} -c listen_addresses=127.0.0.1`, '-w', '-t', '15', 'start',
  ], { cwd: repoRoot, env: process.env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  activeChild = child;
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (chunk) => { stdout += chunk.toString('utf8'); });
  child.stderr.on('data', (chunk) => { stderr += chunk.toString('utf8'); });

  const exitPromise = new Promise((resolve) => {
    child.once('exit', (code, signal) => resolve({ code, signal }));
  });

  const readinessDeadline = Date.now() + ISOLATED_RUNNER_LIMITS.databaseReadinessMs;
  let pid = null;
  while (Date.now() < readinessDeadline) {
    pid = await readPostmasterIdentity(dataDirectory);
    if (pid) {
      const processInfo = await new Promise((resolve) => {
        const probe = net.createConnection({ host: '127.0.0.1', port });
        probe.once('connect', () => { probe.destroy(); resolve(true); });
        probe.once('error', () => resolve(false));
      });
      if (processInfo) break;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }

  if (!pid) {
    child.kill('SIGTERM');
    await exitPromise.catch(() => {});
    const diagnostic = sanitizeOutput(`${stdout}\n${stderr}`).split(/\r?\n/).filter(Boolean).slice(-30).join('\n');
    emitProgress(runId, 'pg_ctl.exe', 'failed', ISOLATED_RUNNER_LIMITS.clusterStartupMs, 'postmaster.pid and loopback readiness not established');
    throw new Error(`PostgreSQL readiness failed.\n${diagnostic}`);
  }

  emitProgress(runId, 'pg_ctl.exe', 'ready', ISOLATED_RUNNER_LIMITS.clusterStartupMs, 'postmaster.pid and loopback listener verified independently');
  const exit = await Promise.race([
    exitPromise,
    new Promise((resolve) => setTimeout(() => resolve({ code: null, signal: 'still-running-after-readiness', watchdog: true }), 5000)),
  ]);
  activeChild = undefined;
  emitProgress(runId, 'pg_ctl.exe', 'completed', ISOLATED_RUNNER_LIMITS.clusterStartupMs, `exit_code=${exit.code ?? 'null'} signal=${exit.signal ?? 'none'} independent_ready=true pg_ctl_not_terminated=true`);
  return pid;
}

async function waitForOwnedListener(port, processId, timeoutMs = ISOLATED_RUNNER_LIMITS.databaseReadinessMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const probe = net.createConnection({ host: '127.0.0.1', port });
    const connected = await new Promise((resolve) => {
      probe.once('connect', () => resolve(true));
      probe.once('error', () => resolve(false));
    });
    probe.destroy();
    if (connected) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Synthetic PostgreSQL PID ${processId} did not become ready on the approved loopback port.`);
}

function buildPsqlUrl(role, password, database, port) {
  return makeDatabaseUrl(role, password, database, port);
}

function validateIdentity(row, expected) {
  const address = String(row.address || '').replace(/\/\d+$/, '');
  if (
    row.database !== expected.database || address !== '127.0.0.1' || Number(row.port) !== expected.port ||
    row.username !== expected.username || row.is_superuser !== false
  ) {
    throw new Error(`Synthetic database identity proof failed for ${expected.database}.`);
  }
}

async function verifyDatabase(url, expected, dataDirectory) {
  const client = new pg.Client({
    connectionString: url,
    connectionTimeoutMillis: ISOLATED_RUNNER_LIMITS.databaseConnectionMs,
    query_timeout: ISOLATED_RUNNER_LIMITS.setupQueryMs,
    ssl: false,
  });
  await client.connect();
  try {
    const result = await client.query(`
      SELECT current_database() AS database, inet_server_addr()::text AS address,
             inet_server_port() AS port, current_user AS username,
             roles.rolsuper AS is_superuser
      FROM pg_roles roles WHERE roles.rolname = current_user
    `);
    assertSyntheticDatabaseTarget(expected.env);
    validateIdentity(result.rows[0], { ...expected, dataDirectory });
  } finally {
    await client.end();
  }
}

async function execSql(url, sql) {
  const client = new pg.Client({
    connectionString: url,
    connectionTimeoutMillis: ISOLATED_RUNNER_LIMITS.databaseConnectionMs,
    query_timeout: ISOLATED_RUNNER_LIMITS.migrationQueryMs,
    ssl: false,
  });
  await client.connect();
  try {
    await client.query(sql);
  } finally {
    await client.end();
  }
}

async function ensureEmptyUsers(url, expected, dataDirectory) {
  await verifyDatabase(url, expected, dataDirectory);
  const client = new pg.Client({
    connectionString: url,
    connectionTimeoutMillis: ISOLATED_RUNNER_LIMITS.databaseConnectionMs,
    query_timeout: ISOLATED_RUNNER_LIMITS.setupQueryMs,
    ssl: false,
  });
  await client.connect();
  try {
    const count = await client.query('SELECT count(*)::int AS count FROM users');
    if (count.rows[0].count !== 0) throw new Error('Refusing to seed a non-empty synthetic rehearsal users table.');
  } finally {
    await client.end();
  }
  await execSql(url, `
    INSERT INTO users (uid,email,full_name,phone,role,session_version) VALUES
      ('synthetic-rehearsal-owner','owner@example.test','Synthetic Test Owner','+68670000000','owner',1),
      ('synthetic-rehearsal-passenger','passenger@example.test','Synthetic Test Passenger','+68670000001','passenger',1)
  `);
}

async function setupRoleAndDatabases(adminUrl, passwords) {
  const client = new pg.Client({
    connectionString: adminUrl,
    connectionTimeoutMillis: ISOLATED_RUNNER_LIMITS.databaseConnectionMs,
    query_timeout: ISOLATED_RUNNER_LIMITS.setupQueryMs,
    ssl: false,
  });
  await client.connect();
  try {
    const identity = await client.query(`
      SELECT current_database() AS database, inet_server_addr()::text AS address,
             inet_server_port() AS port, current_user AS username,
             roles.rolsuper AS is_superuser
      FROM pg_roles roles WHERE roles.rolname = current_user
    `);
    const server = identity.rows[0];
    if (server.database !== 'postgres' || String(server.address).replace(/\/\d+$/, '') !== '127.0.0.1' || Number(server.port) !== approvedPort || server.username !== 'tarawa_synthetic_admin' || server.is_superuser !== true) {
      throw new Error('Temporary cluster identity verification failed before creating synthetic DBs.');
    }
    await client.query("SET statement_timeout = '30s'; SET lock_timeout = '10s'");
    await client.query(`CREATE ROLE tarawa_synthetic_operator LOGIN CREATEDB PASSWORD '${passwords.synthetic}'`);
    await client.query(`CREATE ROLE tarawa_deletion_operator LOGIN PASSWORD '${passwords.deletion}'`);
    for (const [database, owner] of [
      ['tarawa_auth_synthetic_test', 'tarawa_synthetic_operator'],
      ['tarawa_ride_rehearsal_test', 'tarawa_synthetic_operator'],
      ['tarawa_account_deletion_synthetic_test', 'tarawa_deletion_operator'],
      ['tarawa_deletion_rollback_test', 'tarawa_deletion_operator'],
    ]) await client.query(`CREATE DATABASE "${database}" OWNER "${owner}"`);
    await client.query('REVOKE CONNECT ON DATABASE postgres FROM PUBLIC');
    await client.query('REVOKE CONNECT ON DATABASE template1 FROM PUBLIC');
    await client.query('REVOKE CONNECT ON DATABASE tarawa_account_deletion_synthetic_test FROM PUBLIC');
    await client.query('REVOKE CONNECT ON DATABASE tarawa_deletion_rollback_test FROM PUBLIC');
    await client.query('GRANT CONNECT ON DATABASE tarawa_account_deletion_synthetic_test TO tarawa_deletion_operator');
    await client.query('GRANT CONNECT ON DATABASE tarawa_deletion_rollback_test TO tarawa_deletion_operator');
  } finally {
    await client.end();
  }
}

async function startCluster({ runId, root, dataDirectory, postgresBin, adminPassword, syntheticPassword, deletionPassword, onStarted, onPostmaster }) {
  const pwFile = path.join(root, 'bootstrap.pw');
  await fs.writeFile(pwFile, `${adminPassword}\n`, { encoding: 'ascii', flag: 'wx' });
  await runCommand(path.join(postgresBin, 'initdb.exe'), [
    '-D', dataDirectory, '-U', 'tarawa_synthetic_admin', '--encoding=UTF8',
    '--auth-host=scram-sha-256', '--auth-local=scram-sha-256', `--pwfile=${pwFile}`,
  ], { timeoutMs: 120_000 });
  onStarted();
  const pid = await startPostgresWithReadiness({
    pgCtl: path.join(postgresBin, 'pg_ctl.exe'),
    dataDirectory,
    logFile: path.join(root, 'postgres.log'),
    port: approvedPort,
    runId,
  });
  if (!Number.isSafeInteger(pid) || pid < 1) throw new Error('Synthetic PostgreSQL PID file is invalid.');
  onPostmaster(pid);
  await waitForOwnedListener(approvedPort, pid, ISOLATED_RUNNER_LIMITS.databaseReadinessMs);
  await setupRoleAndDatabases(
    buildPsqlUrl('tarawa_synthetic_admin', adminPassword, 'postgres', approvedPort),
    { synthetic: syntheticPassword, deletion: deletionPassword }
  );
}

function childEnvironment(databaseUrl, options) {
  const env = {};
  for (const key of safeInheritedKeys) {
    if (process.env[key] !== undefined) env[key] = process.env[key];
  }
  for (const key of forbiddenInheritedKeys) delete env[key];
  Object.assign(env, {
    SQL_HOST: '', SQL_PORT: '', SQL_USER: '', SQL_PASSWORD: '', SQL_DB_NAME: '',
    SQL_ADMIN_USER: '', SQL_ADMIN_PASSWORD: '', DEVELOPMENT_TEST_DATABASE_URL: '',
    DATABASE_URL: '', TARAWA_ISOLATED_DATABASE_URL: '',
    TARAWA_DATABASE_MODE: SYNTHETIC_DATABASE_MODE,
    TARAWA_DATABASE_RUN_ID: options.runId,
    TARAWA_DATABASE_HOST: '127.0.0.1',
    TARAWA_DATABASE_PORT: String(approvedPort),
    TARAWA_DATABASE_CLUSTER_DIR: options.root,
    TARAWA_DATABASE_ALLOWLIST: baseDatabases.join(','),
    TARAWA_DATABASE_ROLE_ALLOWLIST: 'tarawa_synthetic_operator,tarawa_deletion_operator',
    TARAWA_ISOLATED_DATABASE_URL: databaseUrl,
    DATABASE_URL: databaseUrl,
    NODE_ENV: 'production',
    FIREBASE_PROJECT_ID: 'tarawa-ride-web-test',
    ENABLE_UTAH_TEST_AREA: 'false',
    ENABLE_DEVELOPMENT_TEST_PAYMENTS: 'false',
    STRIPE_MODE: 'test',
    TARAWA_TEST_USE_MOCK_FIREBASE: '1',
  });
  assertSyntheticDatabaseTarget(env);
  return env;
}

export function resolveWindowsNpmInvocation() {
  if (process.platform !== 'win32') {
    return { command: 'npm', argsPrefix: [] };
  }
  const nodeExecutable = path.resolve(process.execPath);
  const npmCli = path.resolve(path.dirname(nodeExecutable), 'node_modules', 'npm', 'bin', 'npm-cli.js');
  if (path.basename(nodeExecutable).toLowerCase() !== 'node.exe') {
    throw new Error('Refusing npm invocation: verified Node executable is not node.exe.');
  }
  return { command: nodeExecutable, argsPrefix: [npmCli] };
}

function runNpmScript(args, env, outputFile, timeoutMs = ISOLATED_RUNNER_LIMITS.defaultSubprocessMs, stage = 'subprocess') {
  const invocation = resolveWindowsNpmInvocation();
  return runCommand(invocation.command, [...invocation.argsPrefix, ...args], {
    cwd: repoRoot,
    env,
    shell: false,
    timeoutMs,
    outputFile,
    stage,
    runId: env.TARAWA_DATABASE_RUN_ID,
  });
}

export async function runCommand(command, args, options = {}) {
  const result = await new Promise((resolve, reject) => {
    const stage = options.stage || path.basename(command);
    const runId = options.runId || 'standalone';
    const journal = options.evidenceFile ? createDurableTestOutput(options.evidenceFile, { runId, stage, maxLineLength: options.evidenceMaxLineLength }) : null;
    const child = (options.spawnImpl || spawn)(command, args, {
      cwd: options.cwd || repoRoot,
      env: options.env || process.env,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    activeChild = child;
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let settled = false;
    let outputLimitExceeded = false;
    let evidenceFailure = false;
    let drainTimer;
    const maxBytes = options.maxOutputBytes || 32 * 1024 * 1024;
    let bytes = 0;
    const collect = (target) => (chunk) => {
      bytes += chunk.length;
      if (bytes > maxBytes) {
        outputLimitExceeded = true;
        child.kill();
        return;
      }
      try { journal?.write(target, chunk); }
      catch { evidenceFailure = true; child.kill(); return; }
      if (target === 'stdout') stdout += chunk.toString('utf8');
      else stderr += chunk.toString('utf8');
    };
    child.stdout.on('data', collect('stdout'));
    child.stderr.on('data', collect('stderr'));
    const stageStart = Date.now();
    const timeoutMs = options.timeoutMs || ISOLATED_RUNNER_LIMITS.defaultSubprocessMs;
    const heartbeat = setInterval(() => emitHeartbeat(runId, stage, stageStart, timeoutMs), ISOLATED_RUNNER_LIMITS.heartbeatMs);
    const timer = setTimeout(() => {
      timedOut = true;
      emitProgress(runId, stage, 'timeout', timeoutMs, 'terminating only the verified run-owned subprocess');
      child.kill('SIGTERM');
    }, timeoutMs);
    child.once('error', () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      clearTimeout(drainTimer);
      clearInterval(heartbeat);
      activeChild = undefined;
      try { journal?.finish({ exitCode: null, signal: null, timedOut: false, outputIncomplete: true }); }
      catch { journal?.close(); }
      reject(new Error(`Unable to start isolated command ${path.basename(command)}.`));
    });
    const finish = async (code, signal, outputIncomplete = false) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      clearTimeout(drainTimer);
      clearInterval(heartbeat);
      activeChild = undefined;
      const output = `${stdout}\n${stderr}`;
      if (outputIncomplete) {
        child.stdout.destroy();
        child.stderr.destroy();
      }
      try {
        journal?.finish({ exitCode: code, signal, timedOut, outputIncomplete: outputIncomplete || outputLimitExceeded || evidenceFailure });
      } catch {
        journal?.close();
        const error = new Error('Unable to persist or verify incremental test evidence.');
        error.exitCode = code;
        reject(error);
        return;
      }
      if (evidenceFailure) {
        const error = new Error('Incremental test evidence was incomplete.');
        error.exitCode = code;
        reject(error);
        return;
      }
      if (options.outputFile) {
        try { await fs.writeFile(options.outputFile, sanitizeOutput(output), 'utf8'); }
        catch { reject(new Error('Unable to persist isolated command output.')); return; }
      }
      if (timedOut) {
        emitProgress(runId, stage, 'failed', timeoutMs, 'late subprocess completion ignored after timeout');
        const error = new Error(`${path.basename(command)} timed out after ${timeoutMs} ms.`);
        error.exitCode = code;
        error.timedOut = true;
        error.childPid = child.pid;
        reject(error);
        return;
      }
      if (outputLimitExceeded || outputIncomplete) {
        const error = new Error(outputLimitExceeded ? 'Isolated command output exceeded the bounded capture size.' : `Isolated command output streams did not close after exit (exit_code=${code ?? 'null'}).`);
        error.exitCode = code;
        error.outputIncomplete = outputIncomplete;
        reject(error);
        return;
      }
      emitProgress(runId, stage, code === 0 ? 'completed' : 'failed', timeoutMs, `exit_code=${code ?? 'null'} signal=${signal ?? 'none'} event=close`);
      if (code !== 0) {
        const excerpt = sanitizeOutput(output).split(/\r?\n/).filter(Boolean).slice(-35).join('\n');
        const error = new Error(`${path.basename(command)} exited with ${code ?? signal}.\n${excerpt}`);
        error.exitCode = code;
        error.signal = signal;
        reject(error);
      } else resolve({ stdout, stderr, exitCode: code });
    };
    child.once('exit', (code, signal) => {
      drainTimer = setTimeout(() => { void finish(code, signal, true); }, options.outputDrainMs || 5000);
    });
    child.once('close', (code, signal) => finish(code, signal));
  });
  return result;
}

function summarizeTestOutput(output) {
  const sanitized = sanitizeOutput(output);
  const totals = sanitized.match(/ℹ tests \d+[\s\S]*?ℹ duration_ms [^\r\n]+/g) || [];
  return totals.map((section) => section.split(/\r?\n/).filter((line) => /ℹ tests|ℹ pass|ℹ fail|ℹ skipped|ℹ duration_ms/.test(line)).join('\n')).join('\n');
}

export function resolveIndependentWorkspace(runId) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(runId)) {
    throw new Error('Independent workspace requires a valid UUID v4 run identifier.');
  }
  const workspaceRoot = path.resolve(repoRoot, '.tarawa-independent-synthetic', runId);
  const legacyTempRoot = path.resolve(os.tmpdir(), `TarawaRideSynthetic-2aaad794-a2d8-4fc2-a357-e2b523600ced`);
  if (workspaceRoot === legacyTempRoot || workspaceRoot.startsWith(`${legacyTempRoot}${path.sep}`) || legacyTempRoot.startsWith(`${workspaceRoot}${path.sep}`)) {
    throw new Error('Independent workspace overlaps the preserved legacy directory.');
  }
  if (workspaceRoot.startsWith(`${path.resolve(os.tmpdir())}${path.sep}`)) {
    throw new Error('Independent workspace must be outside the OS temporary directory.');
  }
  return workspaceRoot;
}

export async function acquireRunnerLock(runId, lockDirectory = path.join(os.tmpdir(), 'TarawaRideRegression.lock')) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(runId)) {
    throw new Error('Duplicate-run lock requires a valid UUID v4 run identifier.');
  }
  await fs.mkdir(path.dirname(lockDirectory), { recursive: true });
  const lockParent = await fs.lstat(path.dirname(lockDirectory));
  if (!lockParent.isDirectory() || lockParent.isSymbolicLink()) {
    throw new Error('Refusing ambiguous runner lock parent directory.');
  }
  await fs.mkdir(lockDirectory, { recursive: false });
  await fs.writeFile(path.join(lockDirectory, 'owner.json'), JSON.stringify({
    runId,
    pid: process.pid,
    executable: process.execPath,
  }), { encoding: 'utf8', flag: 'wx' });
  return lockDirectory;
}

async function runIsolatedRegression() {
  const runId = randomUUID();
  const root = resolveIndependentWorkspace(runId);
  const workspaceRoot = path.resolve(repoRoot, '.tarawa-independent-synthetic');
  const dataDirectory = path.join(root, 'data');
  const ownershipMarker = path.join(root, '.tarawa-synthetic-run');
  const postgresBin = process.env.POSTGRES_BIN || 'C:\\Program Files\\PostgreSQL\\19\\bin';
  const initdb = path.join(postgresBin, 'initdb.exe');
  const pgCtl = path.join(postgresBin, 'pg_ctl.exe');
  const psql = path.join(postgresBin, 'psql.exe');
  const adminPassword = randomSecret();
  const syntheticPassword = randomSecret();
  const deletionPassword = randomSecret();
  const deletionTestKey = randomBytes(32).toString('base64');
  let clusterStarted = false;
  let ownedPostmasterPid;
  let successful = false;
  let stage = 'preflight';
  let lockDirectory;
  let evidenceDirectory;

  const runnerStart = Date.now();
  emitProgress(runId, 'preflight', 'started', ISOLATED_RUNNER_LIMITS.overallMs, 'fresh run');
  await fs.mkdir(workspaceRoot, { recursive: true });
  lockDirectory = await acquireRunnerLock(runId, path.join(workspaceRoot, 'runner.lock'));
  const heartbeat = setInterval(() => emitHeartbeat(runId, stage, runnerStart, ISOLATED_RUNNER_LIMITS.overallMs), ISOLATED_RUNNER_LIMITS.heartbeatMs);

  for (const executable of [initdb, pgCtl, psql]) {
    await fs.access(executable).catch(() => { throw new Error(`Required PostgreSQL executable is unavailable: ${path.basename(executable)}.`); });
  }
  await assertPortAvailable(approvedPort).catch(() => { throw new Error('Approved isolated port 5433 is already in use; refusing to reuse an unknown listener.'); });
  await fs.mkdir(workspaceRoot, { recursive: true });
  await fs.mkdir(root, { recursive: false });
  await writeOwnershipRecord(root, runId);

  const handleSignal = () => {
    interrupted = true;
    emitProgress(runId, stage, 'interrupted', ISOLATED_RUNNER_LIMITS.overallMs, 'graceful cancellation requested');
    activeChild?.kill('SIGTERM');
  };
  process.once('SIGINT', handleSignal);
  process.once('SIGTERM', handleSignal);

  const watchdog = setTimeout(() => {
    interrupted = true;
    emitProgress(runId, stage, 'timeout', ISOLATED_RUNNER_LIMITS.overallMs, '45-minute overall watchdog expired');
    activeChild?.kill('SIGTERM');
  }, ISOLATED_RUNNER_LIMITS.overallMs);

  try {
    evidenceDirectory = await createRunEvidence(path.join(repoRoot, '.tarawa-run-evidence'), runId);
    await recordRunEvidence(evidenceDirectory, runId, 'source-baseline', 'captured', { files: await collectSourceBaseline() });
    stage = 'cluster-startup';
    emitProgress(runId, stage, 'started', ISOLATED_RUNNER_LIMITS.clusterStartupMs);
    await startCluster({
      runId, root, dataDirectory, postgresBin, adminPassword, syntheticPassword, deletionPassword,
      onStarted: () => { clusterStarted = true; },
      onPostmaster: (pid) => { ownedPostmasterPid = pid; },
    });
    emitProgress(runId, stage, 'completed', ISOLATED_RUNNER_LIMITS.clusterStartupMs);
    const authUrl = makeDatabaseUrl('tarawa_synthetic_operator', syntheticPassword, 'tarawa_auth_synthetic_test', approvedPort);
    const rehearsalUrl = makeDatabaseUrl('tarawa_synthetic_operator', syntheticPassword, 'tarawa_ride_rehearsal_test', approvedPort);
    const deletionUrl = makeDatabaseUrl('tarawa_deletion_operator', deletionPassword, 'tarawa_account_deletion_synthetic_test', approvedPort);
    const rollbackUrl = makeDatabaseUrl('tarawa_deletion_operator', deletionPassword, 'tarawa_deletion_rollback_test', approvedPort);

    for (const [databaseUrl, username, database] of [
      [authUrl, 'tarawa_synthetic_operator', 'tarawa_auth_synthetic_test'],
      [rehearsalUrl, 'tarawa_synthetic_operator', 'tarawa_ride_rehearsal_test'],
      [deletionUrl, 'tarawa_deletion_operator', 'tarawa_account_deletion_synthetic_test'],
      [rollbackUrl, 'tarawa_deletion_operator', 'tarawa_deletion_rollback_test'],
    ]) {
      stage = `database-${database}`;
      emitProgress(runId, stage, 'started', ISOLATED_RUNNER_LIMITS.migrationQueryMs);
      const env = childEnvironment(databaseUrl, { runId, root });
      await verifyDatabase(databaseUrl, { database, username, port: approvedPort, env }, dataDirectory);
      const outputFile = path.join(root, `${database}-schema.log`);
      await runNpmScript(['run', 'db:push'], env, outputFile, ISOLATED_RUNNER_LIMITS.migrationQueryMs, `${database}-schema`);
      if (database === 'tarawa_account_deletion_synthetic_test') {
        const jobsMigration = await fs.readFile(path.join(repoRoot, 'drizzle/0008_account_deletion_jobs.sql'), 'utf8');
        const durableMigration = await fs.readFile(path.join(repoRoot, 'drizzle/0009_durable_account_deletion.sql'), 'utf8');
        await execSql(databaseUrl, jobsMigration);
        await execSql(databaseUrl, durableMigration);
      }
      if (database === 'tarawa_ride_rehearsal_test') {
        await ensureEmptyUsers(databaseUrl, { database, username, port: approvedPort, env }, dataDirectory);
      }
      emitProgress(runId, stage, 'completed', ISOLATED_RUNNER_LIMITS.migrationQueryMs);
    }

    const testEnv = childEnvironment(authUrl, { runId, root });
    Object.assign(testEnv, {
      RUN_ISOLATED_AUTH_TESTS: '1',
      RUN_REHEARSAL_AUTH_TESTS: '1',
      RUN_ACCOUNT_DELETION_DB_TESTS: '1',
      REHEARSAL_TEST_DATABASE_URL: rehearsalUrl,
      ACCOUNT_DELETION_TEST_DATABASE_URL: deletionUrl,
      ACCOUNT_DELETION_TEST_KEY: deletionTestKey,
    });
    stage = 'integrated-tests';
    emitProgress(runId, stage, 'started', ISOLATED_RUNNER_LIMITS.integratedTestMs);
    const targetPattern = (process.env.TARAWA_TARGET_TEST_PATTERN || '').trim();
    const reporterArgs = [
      '--test-reporter=spec', '--test-reporter-destination=stdout',
      `--test-reporter=${pathToFileURL(path.join(repoRoot, 'scripts', 'synthetic-test-reporter.mjs')).href}`,
      `--test-reporter-destination=${path.join(evidenceDirectory, 'tests.jsonl')}`,
    ];
    const testArgs = targetPattern
      ? ['--import', 'tsx', '--test', ...reporterArgs, `--test-name-pattern=${targetPattern}`, 'tests/accountDeletionDatabase.test.mjs']
      : ['--import', 'tsx', '--test', '--test-concurrency=1', ...reporterArgs, 'tests/*.test.mjs'];
    const testStarted = process.hrtime.bigint();
    await recordRunEvidence(evidenceDirectory, runId, 'test-process', 'started', { targeted: Boolean(targetPattern) });
    let testOutput;
    try {
      testOutput = await runCommand(process.execPath, testArgs, {
        cwd: repoRoot,
        env: testEnv,
        timeoutMs: ISOLATED_RUNNER_LIMITS.integratedTestMs,
        stage: targetPattern ? 'targeted-account-deletion-test' : 'integrated-tests',
        runId,
        outputFile: path.join(evidenceDirectory, 'console.log'),
        evidenceFile: path.join(evidenceDirectory, 'process-output.jsonl'),
      });
      await verifyStructuredTestEvidence(path.join(evidenceDirectory, 'tests.jsonl'), runId);
      await recordRunEvidence(evidenceDirectory, runId, 'test-process', 'completed', { exitCode: testOutput.exitCode, elapsedMs: Number((process.hrtime.bigint() - testStarted) / 1000000n) });
    } catch (error) {
      await recordRunEvidence(evidenceDirectory, runId, 'test-process', 'failed', { exitCode: error.exitCode ?? null, timedOut: Boolean(error.timedOut), elapsedMs: Number((process.hrtime.bigint() - testStarted) / 1000000n) });
      throw error;
    }
    const testSummary = summarizeTestOutput(testOutput.stdout + testOutput.stderr);
    process.stdout.write(`${testSummary}\n`);
    const totalsMatch = testSummary.match(/ℹ tests (\d+)[\s\S]*?ℹ pass (\d+)[\s\S]*?ℹ fail (\d+)[\s\S]*?ℹ skipped (\d+)/);
    if (!totalsMatch || Number(totalsMatch[3]) !== 0 || Number(totalsMatch[4]) !== 0) {
      throw new Error('Integrated isolated regression totals were missing or reported failures/skips.');
    }

    stage = 'lint';
    emitProgress(runId, stage, 'started', ISOLATED_RUNNER_LIMITS.defaultSubprocessMs);
    const lint = await runNpmScript(['run', 'lint'], testEnv, path.join(root, 'lint.log'), ISOLATED_RUNNER_LIMITS.defaultSubprocessMs, 'lint');
    process.stdout.write(sanitizeOutput(lint.stdout + lint.stderr).trim());
    process.stdout.write('\n');

    const productionEnv = { ...testEnv, VITE_TARAWA_OFFLINE_SYNTHETIC: 'false', VITE_ENABLE_DRIVER_LOCATION_SIMULATION: 'false', VITE_ENABLE_UTAH_TEST_AREA: 'false' };
    const syntheticEnv = { ...testEnv, VITE_TARAWA_OFFLINE_SYNTHETIC: 'true', VITE_ENABLE_DRIVER_LOCATION_SIMULATION: 'true', VITE_ENABLE_UTAH_TEST_AREA: 'false' };
    stage = 'production-build';
    await runNpmScript(['run', 'build'], productionEnv, path.join(root, 'production-build.log'), ISOLATED_RUNNER_LIMITS.defaultSubprocessMs, 'production-build');
    stage = 'offline-web-build';
    await runNpmScript(['run', 'build:offline-mobile'], syntheticEnv, path.join(root, 'offline-build.log'), ISOLATED_RUNNER_LIMITS.defaultSubprocessMs, 'offline-web-build');
    stage = 'android-build-blocked-by-request';
    emitProgress(runId, stage, 'skipped', ISOLATED_RUNNER_LIMITS.overallMs, 'Android build is prohibited by this authorization');
    process.stdout.write('Production and offline web builds passed; Android build skipped.\n');
    successful = true;
  } finally {
    clearTimeout(watchdog);
    clearInterval(heartbeat);
    stage = 'cleanup';
    const cleanupStarted = process.hrtime.bigint();
    emitProgress(runId, stage, 'started', ISOLATED_RUNNER_LIMITS.cleanupMs);
    process.removeListener('SIGINT', handleSignal);
    process.removeListener('SIGTERM', handleSignal);
    if (evidenceDirectory) await recordRunEvidence(evidenceDirectory, runId, 'cleanup', 'started');
    try {
      await cleanupOwnedRun({
      root,
      runId,
      dataDirectory,
      clusterStarted,
      stopCluster: async (directory) => {
        const pidFilePid = await readPostmasterIdentity(directory, true);
        if (pidFilePid && ownedPostmasterPid && pidFilePid !== ownedPostmasterPid) throw new Error('Postmaster identity changed before shutdown.');
        const pid = ownedPostmasterPid || pidFilePid;
        if (!pid) {
          if (await portIsListening(approvedPort)) throw new Error('Cannot verify shutdown: isolated port still has a listener.');
          emitProgress(runId, 'cleanup', 'completed', ISOLATED_RUNNER_LIMITS.shutdownMs, 'no live postmaster.pid or isolated listener');
          return;
        }
        const shutdownStarted = process.hrtime.bigint();
        const observations = {};
        let probes = 0;
        const observe = (name) => {
          if (!observations[name]) observations[name] = { elapsedMs: Number((process.hrtime.bigint() - shutdownStarted) / 1000000n), utc: new Date().toISOString() };
        };
        if (evidenceDirectory) await recordRunEvidence(evidenceDirectory, runId, 'postgres-shutdown', 'started', { pid, monotonicStartNs: shutdownStarted.toString() });
        try {
          if (pidFilePid) {
            const stopStarted = process.hrtime.bigint();
            if (evidenceDirectory) await recordRunEvidence(evidenceDirectory, runId, 'postgres-stop-request', 'started');
            const stopped = await runCommand(pgCtl, ['-D', directory, '-m', 'fast', '-W', 'stop'], { timeoutMs: ISOLATED_RUNNER_LIMITS.shutdownMs, stage: 'pg_ctl-stop-request', runId });
            if (evidenceDirectory) await recordRunEvidence(evidenceDirectory, runId, 'postgres-stop-request', 'completed', { exitCode: stopped.exitCode, elapsedMs: Number((process.hrtime.bigint() - stopStarted) / 1000000n) });
          }
          emitProgress(runId, 'postgres-shutdown', 'started', ISOLATED_RUNNER_LIMITS.cleanupMs, `waiting for owned postmaster pid=${pid}`);
          await waitForOwnedShutdown(async () => {
            probes += 1;
            const currentPid = await readPostmasterIdentity(directory, true);
            if (currentPid && currentPid !== pid) throw new Error('Postmaster identity changed during shutdown.');
            if (!currentPid) observe('pidFileMissing');
            const listening = await portIsListening(approvedPort);
            if (!listening) observe('listenerClosed');
            let processGone = false;
            try {
              process.kill(pid, 0);
            } catch (error) {
              if (error.code !== 'ESRCH') throw error;
              processGone = true;
              observe('processGone');
            }
            return !currentPid && !listening && processGone;
          }, ISOLATED_RUNNER_LIMITS.cleanupMs);
        } catch (error) {
          if (evidenceDirectory) await recordRunEvidence(evidenceDirectory, runId, 'postgres-shutdown', 'failed', { pid, elapsedMs: Number((process.hrtime.bigint() - shutdownStarted) / 1000000n), probes, observations });
          throw error;
        }
        if (evidenceDirectory) await recordRunEvidence(evidenceDirectory, runId, 'postgres-shutdown', 'completed', { pid, elapsedMs: Number((process.hrtime.bigint() - shutdownStarted) / 1000000n), probes, observations });
        emitProgress(runId, 'postgres-shutdown', 'completed', ISOLATED_RUNNER_LIMITS.cleanupMs, `owned postmaster pid=${pid} exited and isolated listener closed`);
      },
      });
      await fs.rm(lockDirectory, { recursive: true, force: false });
    } catch (error) {
      if (evidenceDirectory) {
        await recordRunEvidence(evidenceDirectory, runId, 'cleanup', 'failed', { elapsedMs: Number((process.hrtime.bigint() - cleanupStarted) / 1000000n) });
        await recordRunEvidence(evidenceDirectory, runId, 'runner', 'failed', { exitCode: 1 });
      }
      throw error;
    }
    if (evidenceDirectory) await recordRunEvidence(evidenceDirectory, runId, 'cleanup', 'completed', { elapsedMs: Number((process.hrtime.bigint() - cleanupStarted) / 1000000n) });
    emitProgress(runId, 'cleanup', 'completed', ISOLATED_RUNNER_LIMITS.cleanupMs);
    if (interrupted) {
      if (evidenceDirectory) await recordRunEvidence(evidenceDirectory, runId, 'runner', 'failed', { exitCode: 1, interrupted: true });
      throw new Error('Isolated test run was interrupted and owned resources were cleaned.');
    }
    if (evidenceDirectory) await recordRunEvidence(evidenceDirectory, runId, 'runner', successful ? 'completed' : 'failed', { exitCode: successful ? 0 : 1 });
  }
  if (!successful) throw new Error('Isolated test run did not complete successfully.');
}

async function portIsListening(port) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host: '127.0.0.1', port });
    socket.once('connect', () => { socket.destroy(); resolve(true); });
    socket.once('error', () => resolve(false));
  });
}

async function listJavascript(directory) {
  const files = [];
  async function visit(current) {
    for (const entry of await fs.readdir(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) await visit(full);
      else if (entry.name.endsWith('.js')) files.push(await fs.readFile(full, 'utf8'));
    }
  }
  await visit(directory);
  return files;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runIsolatedRegression().catch((error) => {
    process.stderr.write(`${sanitizeOutput(error instanceof Error ? error.message : 'Isolated regression failed.')}\n`);
    process.exitCode = 1;
  });
}
