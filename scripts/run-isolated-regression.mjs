import { randomBytes, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { promises as fs } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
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

function quoteCmdArgument(value) {
  return `"${String(value).replaceAll('"', '""')}"`;
}

function sanitizeOutput(text) {
  return String(text)
    .replace(/postgres(?:ql)?:\/\/[^\s"'<>]+/gi, '<redacted-db-url>')
    .replace(/(password\s*[=:]\s*)[^\s,;]+/gi, '$1<redacted>')
    .replace(/(PGPASSWORD|DATABASE_URL|TARAWA_ISOLATED_DATABASE_URL)=.*/gi, '$1=<redacted>');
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

export async function cleanupOwnedRun({ root, runId, dataDirectory, clusterStarted, stopCluster }) {
  const resolvedRoot = path.resolve(root);
  const tempRoot = path.resolve(os.tmpdir());
  const ownerMarker = path.join(resolvedRoot, '.tarawa-synthetic-run');
  if (path.dirname(resolvedRoot) !== tempRoot || path.basename(resolvedRoot) !== `TarawaRideSynthetic-${runId}`) {
    throw new Error('Refusing cleanup outside this run-owned temporary directory.');
  }
  if ((await fs.readFile(ownerMarker, 'utf8').catch(() => '')).trim() !== runId) {
    throw new Error('Refusing cleanup without the matching synthetic run ownership marker.');
  }
  if (clusterStarted) {
    if (path.resolve(dataDirectory) !== path.join(resolvedRoot, 'data')) {
      throw new Error('Refusing to stop a cluster outside this run-owned directory.');
    }
    await stopCluster(dataDirectory);
  }
  await fs.rm(resolvedRoot, { recursive: true, force: false });
}

async function assertPortAvailable(port) {
  const listener = net.createServer();
  await new Promise((resolve, reject) => {
    listener.once('error', reject);
    listener.listen(port, '127.0.0.1', resolve);
  });
  await new Promise((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
}

async function waitForOwnedListener(port, processId, timeoutMs = 15_000) {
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
  const expectedDir = path.resolve(expected.dataDirectory).replace(/\\/g, '/').toLowerCase();
  const actualDir = path.resolve(row.data_directory).replace(/\\/g, '/').toLowerCase();
  if (
    row.database !== expected.database || address !== '127.0.0.1' || Number(row.port) !== expected.port ||
    row.username !== expected.username || actualDir !== expectedDir || row.is_superuser !== false
  ) {
    throw new Error(`Synthetic database identity proof failed for ${expected.database}.`);
  }
}

async function verifyDatabase(url, expected, dataDirectory) {
  const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 3000, ssl: false });
  await client.connect();
  try {
    const result = await client.query(`
      SELECT current_database() AS database, inet_server_addr()::text AS address,
             inet_server_port() AS port, current_user AS username,
             current_setting('data_directory') AS data_directory,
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
  const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 3000, ssl: false });
  await client.connect();
  try {
    await client.query(sql);
  } finally {
    await client.end();
  }
}

async function ensureEmptyUsers(url, expected, dataDirectory) {
  await verifyDatabase(url, expected, dataDirectory);
  const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 3000, ssl: false });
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
  const client = new pg.Client({ connectionString: adminUrl, connectionTimeoutMillis: 3000, ssl: false });
  await client.connect();
  try {
    const identity = await client.query(`
      SELECT current_database() AS database, inet_server_addr()::text AS address,
             inet_server_port() AS port, current_user AS username,
             current_setting('data_directory') AS data_directory, roles.rolsuper AS is_superuser
      FROM pg_roles roles WHERE roles.rolname = current_user
    `);
    const server = identity.rows[0];
    if (server.database !== 'postgres' || String(server.address).replace(/\/\d+$/, '') !== '127.0.0.1' || Number(server.port) !== approvedPort || server.username !== 'tarawa_synthetic_admin' || server.is_superuser !== true) {
      throw new Error('Temporary cluster identity verification failed before creating synthetic DBs.');
    }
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

async function startCluster({ root, dataDirectory, postgresBin, adminPassword, syntheticPassword, deletionPassword, onStarted }) {
  const pwFile = path.join(root, 'bootstrap.pw');
  await fs.writeFile(pwFile, `${adminPassword}\n`, { encoding: 'ascii', flag: 'wx' });
  await runCommand(path.join(postgresBin, 'initdb.exe'), [
    '-D', dataDirectory, '-U', 'tarawa_synthetic_admin', '--encoding=UTF8',
    '--auth-host=scram-sha-256', '--auth-local=scram-sha-256', `--pwfile=${pwFile}`,
  ], { timeoutMs: 120_000 });
  await runCommand(path.join(postgresBin, 'pg_ctl.exe'), [
    '-D', dataDirectory, '-l', path.join(root, 'postgres.log'), '-o',
    `-h 127.0.0.1 -p ${approvedPort} -c listen_addresses=127.0.0.1`, '-w', 'start',
  ], { timeoutMs: 30_000 });
  onStarted();
  const pidText = (await fs.readFile(path.join(dataDirectory, 'postmaster.pid'), 'utf8')).split(/\r?\n/)[0];
  const pid = Number(pidText);
  if (!Number.isSafeInteger(pid) || pid < 1) throw new Error('Synthetic PostgreSQL PID file is invalid.');
  await waitForOwnedListener(approvedPort, pid);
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

function runNpmScript(args, env, outputFile, timeoutMs = 300_000) {
  const npmCommand = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const cmd = process.platform === 'win32';
  const shell = cmd
    ? [quoteCmdArgument(npmCommand), ...args.map(quoteCmdArgument)].join(' ')
    : null;
  return runCommand(cmd ? 'cmd.exe' : npmCommand, cmd ? ['/d', '/s', '/c', shell] : args, {
    cwd: repoRoot,
    env,
    shell: false,
    timeoutMs,
    outputFile,
  });
}

async function runCommand(command, args, options = {}) {
  const result = await new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: options.cwd || repoRoot,
      env: options.env || process.env,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    activeChild = child;
    let stdout = '';
    let stderr = '';
    const maxBytes = options.maxOutputBytes || 32 * 1024 * 1024;
    let bytes = 0;
    const collect = (target) => (chunk) => {
      bytes += chunk.length;
      if (bytes > maxBytes) {
        child.kill();
        reject(new Error('Isolated command output exceeded the bounded capture size.'));
        return;
      }
      if (target === 'stdout') stdout += chunk.toString('utf8');
      else stderr += chunk.toString('utf8');
    };
    child.stdout.on('data', collect('stdout'));
    child.stderr.on('data', collect('stderr'));
    const timer = setTimeout(() => child.kill(), options.timeoutMs || 300_000);
    child.once('error', () => {
      clearTimeout(timer);
      activeChild = undefined;
      reject(new Error(`Unable to start isolated command ${path.basename(command)}.`));
    });
    child.once('close', (code, signal) => {
      clearTimeout(timer);
      activeChild = undefined;
      const output = `${stdout}\n${stderr}`;
      if (options.outputFile) fs.writeFile(options.outputFile, output, 'utf8').catch(() => {});
      if (code !== 0) {
        const excerpt = sanitizeOutput(output).split(/\r?\n/).filter(Boolean).slice(-35).join('\n');
        reject(new Error(`${path.basename(command)} exited with ${code ?? signal}.\n${excerpt}`));
      } else resolve({ stdout, stderr });
    });
  });
  return result;
}

function summarizeTestOutput(output) {
  const sanitized = sanitizeOutput(output);
  const totals = sanitized.match(/ℹ tests \d+[\s\S]*?ℹ duration_ms [^\r\n]+/g) || [];
  return totals.map((section) => section.split(/\r?\n/).filter((line) => /ℹ tests|ℹ pass|ℹ fail|ℹ skipped|ℹ duration_ms/.test(line)).join('\n')).join('\n');
}

async function runIsolatedRegression() {
  const runId = randomUUID();
  const root = path.join(os.tmpdir(), `TarawaRideSynthetic-${runId}`);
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
  let successful = false;

  for (const executable of [initdb, pgCtl, psql]) {
    await fs.access(executable).catch(() => { throw new Error(`Required PostgreSQL executable is unavailable: ${path.basename(executable)}.`); });
  }
  await assertPortAvailable(approvedPort).catch(() => { throw new Error('Approved isolated port 5433 is already in use; refusing to reuse an unknown listener.'); });
  await fs.mkdir(root, { recursive: false });
  await fs.writeFile(ownershipMarker, runId, { encoding: 'ascii', flag: 'wx' });

  const handleSignal = () => {
    interrupted = true;
    activeChild?.kill();
  };
  process.once('SIGINT', handleSignal);
  process.once('SIGTERM', handleSignal);

  try {
    await startCluster({
      root, dataDirectory, postgresBin, adminPassword, syntheticPassword, deletionPassword,
      onStarted: () => { clusterStarted = true; },
    });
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
      const env = childEnvironment(databaseUrl, { runId, root });
      await verifyDatabase(databaseUrl, { database, username, port: approvedPort, env }, dataDirectory);
      const outputFile = path.join(root, `${database}-schema.log`);
      await runNpmScript(['run', 'db:push'], env, outputFile);
      if (database === 'tarawa_account_deletion_synthetic_test') {
        const jobsMigration = await fs.readFile(path.join(repoRoot, 'drizzle/0008_account_deletion_jobs.sql'), 'utf8');
        const durableMigration = await fs.readFile(path.join(repoRoot, 'drizzle/0009_durable_account_deletion.sql'), 'utf8');
        await execSql(databaseUrl, jobsMigration);
        await execSql(databaseUrl, durableMigration);
      }
      if (database === 'tarawa_ride_rehearsal_test') {
        await ensureEmptyUsers(databaseUrl, { database, username, port: approvedPort, env }, dataDirectory);
      }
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
    const testOutput = await runNpmScript(['test', '--', '--test-concurrency=1'], testEnv, path.join(root, 'regression.log'), 12 * 60 * 1000);
    const testSummary = summarizeTestOutput(testOutput.stdout + testOutput.stderr);
    process.stdout.write(`${testSummary}\n`);
    const totalsMatch = testSummary.match(/ℹ tests (\d+)[\s\S]*?ℹ pass (\d+)[\s\S]*?ℹ fail (\d+)[\s\S]*?ℹ skipped (\d+)/);
    if (!totalsMatch || Number(totalsMatch[3]) !== 0 || Number(totalsMatch[4]) !== 0) {
      throw new Error('Integrated isolated regression totals were missing or reported failures/skips.');
    }

    const lint = await runNpmScript(['run', 'lint'], testEnv, path.join(root, 'lint.log'));
    process.stdout.write(sanitizeOutput(lint.stdout + lint.stderr).trim());
    process.stdout.write('\n');

    const productionEnv = { ...testEnv, VITE_TARAWA_OFFLINE_SYNTHETIC: 'false', VITE_ENABLE_DRIVER_LOCATION_SIMULATION: 'false', VITE_ENABLE_UTAH_TEST_AREA: 'false' };
    const syntheticEnv = { ...testEnv, VITE_TARAWA_OFFLINE_SYNTHETIC: 'true', VITE_ENABLE_DRIVER_LOCATION_SIMULATION: 'true', VITE_ENABLE_UTAH_TEST_AREA: 'false' };
    await runNpmScript(['run', 'build'], productionEnv, path.join(root, 'production-build.log'));
    await runNpmScript(['run', 'build:offline-mobile'], syntheticEnv, path.join(root, 'offline-build.log'));
    await runNpmScript(['run', 'build:android-offline'], syntheticEnv, path.join(root, 'android-build.log'), 12 * 60 * 1000);
    process.stdout.write('Production, offline, and Android builds passed.\n');
    successful = true;
  } finally {
    process.removeListener('SIGINT', handleSignal);
    process.removeListener('SIGTERM', handleSignal);
    await cleanupOwnedRun({
      root,
      runId,
      dataDirectory,
      clusterStarted,
      stopCluster: async (directory) => {
        await runCommand(pgCtl, ['-D', directory, '-m', 'fast', '-w', 'stop'], { timeoutMs: 30_000 });
        if (await portIsListening(approvedPort)) throw new Error('Approved test port still has a listener after owned cluster shutdown.');
      },
    });
    if (interrupted) throw new Error('Isolated test run was interrupted and owned resources were cleaned.');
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
