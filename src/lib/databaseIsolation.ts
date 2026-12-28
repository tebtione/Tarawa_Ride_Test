import dotenv from 'dotenv';
import path from 'node:path';

export const SYNTHETIC_DATABASE_MODE = 'synthetic-isolated-v1';

export interface SyntheticDatabaseTarget {
  url: string;
  host: '127.0.0.1';
  port: number;
  database: string;
  username: string;
  runId: string;
  clusterDirectory: string;
}

const forbiddenDatabaseNames = new Set([
  'postgres',
  'template0',
  'template1',
  'tarawa_ride',
  'tarawa_ride_test',
  'tarawa_ride_development_test',
]);
const forbiddenCloudKeys = [
  'SQL_HOST',
  'SQL_PORT',
  'SQL_USER',
  'SQL_PASSWORD',
  'SQL_DB_NAME',
  'SQL_ADMIN_USER',
  'SQL_ADMIN_PASSWORD',
  'DEVELOPMENT_TEST_DATABASE_URL',
] as const;

function failClosed(reason: string): never {
  throw new Error(`Synthetic database isolation rejected configuration: ${reason}`);
}

function parseUrl(value: string, name: string): URL {
  try {
    return new URL(value);
  } catch {
    return failClosed(`${name} is missing or malformed.`);
  }
}

function expectedRole(database: string): string {
  if (database === 'tarawa_account_deletion_synthetic_test' || database === 'tarawa_deletion_rollback_test') return 'tarawa_deletion_operator';
  if (database === 'tarawa_auth_synthetic_test' || database === 'tarawa_ride_rehearsal_test' || /^tarawa_auth_isolated_[a-f0-9]{24}$/.test(database)) {
    return 'tarawa_synthetic_operator';
  }
  return failClosed('database name is not on the supported synthetic allowlist.');
}

export function assertSyntheticDatabaseTarget(env: Record<string, string | undefined>): SyntheticDatabaseTarget {
  if (env.TARAWA_DATABASE_MODE !== SYNTHETIC_DATABASE_MODE) failClosed('explicit synthetic mode marker is missing.');
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(env.TARAWA_DATABASE_RUN_ID || '')) {
    failClosed('run identifier is missing or invalid.');
  }
  for (const key of forbiddenCloudKeys) {
    if ((env[key] || '').trim()) failClosed(`${key} must be empty in isolated test mode.`);
  }

  const rawUrl = (env.TARAWA_ISOLATED_DATABASE_URL || '').trim();
  const databaseUrl = (env.DATABASE_URL || '').trim();
  if (!rawUrl || !databaseUrl) failClosed('both explicit isolated and application database URLs are required.');
  const isolatedUrl = parseUrl(rawUrl, 'TARAWA_ISOLATED_DATABASE_URL');
  const activeUrl = parseUrl(databaseUrl, 'DATABASE_URL');
  if (isolatedUrl.toString() !== activeUrl.toString()) failClosed('DATABASE_URL differs from the approved isolated URL.');
  if (!['postgres:', 'postgresql:'].includes(isolatedUrl.protocol)) failClosed('URL scheme is not PostgreSQL.');
  if (isolatedUrl.hostname !== '127.0.0.1') failClosed('database host must be IPv4 loopback only.');
  const port = Number(env.TARAWA_DATABASE_PORT);
  if (!Number.isInteger(port) || port < 1024 || port > 65535 || port === 5432 || Number(isolatedUrl.port) !== port) {
    failClosed('database port does not match the explicitly approved cluster port.');
  }
  const hostMarker = env.TARAWA_DATABASE_HOST;
  if (hostMarker !== '127.0.0.1') failClosed('explicit cluster host marker must be 127.0.0.1.');
  const database = decodeURIComponent(isolatedUrl.pathname.replace(/^\/+/, ''));
  if (!database || forbiddenDatabaseNames.has(database)) failClosed('database name is original, reserved, or empty.');
  const allowlist = new Set((env.TARAWA_DATABASE_ALLOWLIST || '').split(',').map((entry) => entry.trim()).filter(Boolean));
  if (!allowlist.has(database)) failClosed('database is not in the run-specific allowlist.');
  const username = decodeURIComponent(isolatedUrl.username);
  const roleAllowlist = new Set((env.TARAWA_DATABASE_ROLE_ALLOWLIST || '').split(',').map((entry) => entry.trim()).filter(Boolean));
  if (!username || !isolatedUrl.password || !roleAllowlist.has(username)) failClosed('database role is not explicitly allowlisted.');
  if (expectedRole(database) !== username) failClosed('database is paired with the wrong synthetic role.');

  const runId = env.TARAWA_DATABASE_RUN_ID!;
  const clusterDirectory = path.resolve(env.TARAWA_DATABASE_CLUSTER_DIR || '');
  const normalizedClusterPath = clusterDirectory.replace(/\\/g, '/').toLowerCase();
  if (!path.isAbsolute(env.TARAWA_DATABASE_CLUSTER_DIR || '') || !normalizedClusterPath.includes(`.tarawa-independent-synthetic/${runId.toLowerCase()}`)) {
    failClosed('cluster directory does not identify the independent synthetic workspace for this run.');
  }
  if (normalizedClusterPath.includes('tarawaridesynthetic-')) {
    failClosed('legacy temp synthetic workspace is prohibited.');
  }

  return { url: isolatedUrl.toString(), host: '127.0.0.1', port, database, username, runId, clusterDirectory };
}

export function initializeDatabaseEnvironment(env: Record<string, string | undefined> = process.env): SyntheticDatabaseTarget | null {
  if (env.TARAWA_DATABASE_MODE === SYNTHETIC_DATABASE_MODE) return assertSyntheticDatabaseTarget(env);
  if (env.TARAWA_DATABASE_MODE) failClosed('unknown database mode marker.');
  if (env === process.env) dotenv.config({ override: false });
  return null;
}
