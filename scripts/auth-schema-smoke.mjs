import { randomBytes, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { promises as fs } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { startPostgresWithReadiness } from './run-isolated-regression.mjs';

const port = 5433;

function runCommand(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: options.cwd || process.cwd(), env: options.env || process.env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk.toString('utf8'); });
    child.stderr.on('data', (chunk) => { stderr += chunk.toString('utf8'); });
    const timer = setTimeout(() => { child.kill('SIGTERM'); reject(new Error(`${path.basename(command)} timed out after ${options.timeoutMs || 30000} ms.`)); }, options.timeoutMs || 30000);
    child.once('exit', (code, signal) => {
      clearTimeout(timer);
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(`${path.basename(command)} exited with ${code ?? signal}.`));
    });
  });
}

async function portFree() {
  const server = net.createServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
}

async function main() {
  const runId = randomUUID();
  const root = path.join(os.tmpdir(), `TarawaRideSynthetic-${runId}`);
  const dataDirectory = path.join(root, 'data');
  const postgresBin = process.env.POSTGRES_BIN || 'C:\\Program Files\\PostgreSQL\\19\\bin';
  const initdb = path.join(postgresBin, 'initdb.exe');
  const pgCtl = path.join(postgresBin, 'pg_ctl.exe');
  const adminPassword = randomBytes(48).toString('base64url');
  const appPassword = randomBytes(48).toString('base64url');
  let clusterStarted = false;

  await portFree();
  await fs.mkdir(root, { recursive: false });
  await fs.writeFile(path.join(root, '.tarawa-synthetic-run'), runId, { encoding: 'ascii', flag: 'wx' });
  await fs.writeFile(path.join(root, 'bootstrap.pw'), `${adminPassword}\n`, { encoding: 'ascii', flag: 'wx' });

  try {
    await runCommand(initdb, ['-D', dataDirectory, '-U', 'tarawa_synthetic_admin', '--encoding=UTF8', '--auth-host=scram-sha-256', '--auth-local=scram-sha-256', `--pwfile=${path.join(root, 'bootstrap.pw')}`], { timeoutMs: 120000 });
    clusterStarted = true;
    await startPostgresWithReadiness({ pgCtl, dataDirectory, logFile: path.join(root, 'postgres.log'), port, runId });

    const adminUrl = `postgresql://tarawa_synthetic_admin:${encodeURIComponent(adminPassword)}@127.0.0.1:${port}/postgres`;
    const admin = new pg.Client({ connectionString: adminUrl, connectionTimeoutMillis: 3000, ssl: false });
    await admin.connect();
    try {
      await admin.query(`CREATE ROLE tarawa_synthetic_operator LOGIN PASSWORD '${appPassword}'`);
      await admin.query('CREATE DATABASE tarawa_auth_synthetic_test OWNER tarawa_synthetic_operator');
      await admin.query("SET statement_timeout = '30s'; SET lock_timeout = '10s'");
    } finally {
      await admin.end();
    }

    const appUrl = `postgresql://tarawa_synthetic_operator:${encodeURIComponent(appPassword)}@127.0.0.1:${port}/tarawa_auth_synthetic_test`;
    const env = {
      ...process.env,
      DATABASE_URL: appUrl,
      TARAWA_ISOLATED_DATABASE_URL: appUrl,
      TARAWA_DATABASE_MODE: 'synthetic-isolated-v1',
      TARAWA_DATABASE_RUN_ID: runId,
      TARAWA_DATABASE_HOST: '127.0.0.1',
      TARAWA_DATABASE_PORT: String(port),
      TARAWA_DATABASE_CLUSTER_DIR: root,
      TARAWA_DATABASE_ALLOWLIST: 'tarawa_auth_synthetic_test',
      TARAWA_DATABASE_ROLE_ALLOWLIST: 'tarawa_synthetic_operator',
      SQL_HOST: '', SQL_PORT: '', SQL_USER: '', SQL_PASSWORD: '', SQL_DB_NAME: '', SQL_ADMIN_USER: '', SQL_ADMIN_PASSWORD: '', DEVELOPMENT_TEST_DATABASE_URL: '',
      NODE_ENV: 'production', FIREBASE_PROJECT_ID: 'tarawa-ride-web-test', ENABLE_UTAH_TEST_AREA: 'false', STRIPE_MODE: 'test',
    };

    const nodeExecutable = path.resolve(process.execPath);
    const npmCli = path.resolve(path.dirname(nodeExecutable), 'node_modules', 'npm', 'bin', 'npm-cli.js');
    await runCommand(nodeExecutable, [npmCli, 'run', 'db:push'], { cwd: process.cwd(), env, timeoutMs: 120000 });

    const app = new pg.Client({ connectionString: appUrl, connectionTimeoutMillis: 3000, query_timeout: 30000, ssl: false });
    await app.connect();
    try {
      const proof = await app.query(`
        SELECT current_database() AS database, inet_server_addr()::text AS address,
               inet_server_port() AS port, current_user AS username,
               r.rolsuper AS is_superuser
        FROM pg_roles r WHERE r.rolname = current_user
      `);
      const row = proof.rows[0];
      const address = String(row.address || '').replace(/\/\d+$/, '');
      if (row.database !== 'tarawa_auth_synthetic_test' || address !== '127.0.0.1' || Number(row.port) !== port || row.username !== 'tarawa_synthetic_operator' || row.is_superuser !== false) {
        throw new Error(`Synthetic app-role identity verification failed: ${row.username}/${row.database}`);
      }
      const tables = await app.query("SELECT to_regclass('public.users') AS users_table, to_regclass('public.user_credentials') AS credential_table");
      if (!tables.rows[0].users_table || !tables.rows[0].credential_table) throw new Error('Authentication schema verification failed.');
      process.stdout.write(`[auth-schema-smoke run=${runId} utc=${new Date().toISOString()} status=PASS port=${port} database=tarawa_auth_synthetic_test]\n`);
    } finally {
      await app.end();
    }
  } finally {
    if (clusterStarted) {
      await runCommand(pgCtl, ['-D', dataDirectory, '-m', 'fast', '-w', '-t', '30', 'stop'], { timeoutMs: 30000 }).catch(() => {});
      const listener = await new Promise((resolve) => {
        const socket = net.createConnection({ host: '127.0.0.1', port });
        socket.once('connect', () => { socket.destroy(); resolve(true); });
        socket.once('error', () => resolve(false));
      });
      if (listener) throw new Error('Port 5433 remained active after auth schema smoke cleanup.');
    }
    await fs.rm(root, { recursive: true, force: false });
  }
}

main().catch((error) => {
  process.stderr.write(`[auth-schema-smoke status=FAIL error=${String(error instanceof Error ? error.message : 'unknown').replace(/postgres(?:ql)?:\/\/[^\s]+/gi, '<redacted-db-url>')}]\n`);
  process.exitCode = 1;
});
