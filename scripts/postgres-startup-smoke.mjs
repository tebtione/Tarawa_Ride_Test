import { randomBytes, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { promises as fs } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { startPostgresWithReadiness } from './run-isolated-regression.mjs';

const port = 5433;

function runCommand(command, args, timeoutMs = 120000) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: process.cwd(), env: process.env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk.toString('utf8'); });
    child.stderr.on('data', (chunk) => { stderr += chunk.toString('utf8'); });
    const timer = setTimeout(() => { child.kill('SIGTERM'); reject(new Error(`${path.basename(command)} timed out after ${timeoutMs} ms.`)); }, timeoutMs);
    child.once('exit', (code, signal) => {
      clearTimeout(timer);
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(`${path.basename(command)} exited with ${code ?? signal}.`));
    });
  });
}

async function assertPortFree() {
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
  let clusterStarted = false;
  const evidenceDirectory = path.resolve('protected-backups/2026-12-27-db-isolation-hardening');

  await assertPortFree();
  await fs.mkdir(root, { recursive: false });
  await fs.writeFile(path.join(root, '.tarawa-synthetic-run'), runId, { encoding: 'ascii', flag: 'wx' });
  await fs.writeFile(path.join(root, 'bootstrap.pw'), `${adminPassword}\n`, { encoding: 'ascii', flag: 'wx' });

  try {
    await runCommand(initdb, ['-D', dataDirectory, '-U', 'tarawa_synthetic_admin', '--encoding=UTF8', '--auth-host=scram-sha-256', '--auth-local=scram-sha-256', `--pwfile=${path.join(root, 'bootstrap.pw')}`], 120000);
    clusterStarted = true;
    const pid = await startPostgresWithReadiness({
      pgCtl,
      dataDirectory,
      logFile: path.join(root, 'postgres.log'),
      port,
      runId,
    });

    const url = `postgresql://tarawa_synthetic_admin:${encodeURIComponent(adminPassword)}@127.0.0.1:${port}/postgres`;
    const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 3000, query_timeout: 30000, ssl: false });
    await client.connect();
    try {
      const result = await client.query(`
        SELECT current_database() AS database,
               inet_server_addr()::text AS address,
               inet_server_port() AS port,
               current_user AS username,
               r.rolsuper AS is_superuser
        FROM pg_roles r WHERE r.rolname = current_user
      `);
      const row = result.rows[0];
      const normalizedAddress = String(row.address || '').replace(/\/\d+$/, '');
      if (row.database !== 'postgres' || normalizedAddress !== '127.0.0.1' || Number(row.port) !== port || row.username !== 'tarawa_synthetic_admin' || row.is_superuser !== true) {
        throw new Error('Synthetic PostgreSQL identity proof failed.');
      }
      const postmasterPid = (await fs.readFile(path.join(dataDirectory, 'postmaster.pid'), 'utf8').catch(() => '')).split(/\r?\n/)[0];
      if (!/^\d+$/.test(postmasterPid)) throw new Error('Synthetic PostgreSQL postmaster identity is missing.');
      process.stdout.write(`[postgres-startup-smoke run=${runId} utc=${new Date().toISOString()} status=PASS pid=${pid} host=127.0.0.1 port=${port} database=postgres]\n`);
    } finally {
      await client.end();
    }
  } finally {
    if (clusterStarted) {
      await runCommand(pgCtl, ['-D', dataDirectory, '-m', 'fast', '-w', '-t', '30', 'stop'], 30000).catch(() => {});
      if (await new Promise((resolve) => {
        const socket = net.createConnection({ host: '127.0.0.1', port });
        socket.once('connect', () => { socket.destroy(); resolve(true); });
        socket.once('error', () => resolve(false));
      })) throw new Error('Port 5433 remained active after smoke cleanup.');
    }
    const startupLog = path.join(root, 'postgres.log');
    if (await fs.stat(startupLog).then(() => true, () => false)) {
      await fs.mkdir(evidenceDirectory, { recursive: true });
      await fs.copyFile(startupLog, path.join(evidenceDirectory, `postgres-startup-smoke-${runId}.log`));
    }
    await fs.rm(root, { recursive: true, force: false });
  }
}

main().catch((error) => {
  process.stderr.write(`[postgres-startup-smoke status=FAIL error=${String(error instanceof Error ? error.message : 'unknown').replace(/postgres(?:ql)?:\/\/[^\s]+/gi, '<redacted-db-url>')}]\n`);
  process.exitCode = 1;
});
