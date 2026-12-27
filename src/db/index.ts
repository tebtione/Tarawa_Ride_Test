import dotenv from 'dotenv';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool, PoolConfig } from 'pg';
import * as schema from './schema.ts';
import {
  getDedicatedDevelopmentTestDatabaseUrl,
  isUtahTestAreaEnabled,
  isUtahTestAreaRequested,
} from '../lib/developmentTestArea.ts';
import { assertSyntheticDatabaseTarget, SYNTHETIC_DATABASE_MODE } from '../lib/databaseIsolation.ts';

if (process.env.TARAWA_DATABASE_MODE === SYNTHETIC_DATABASE_MODE) {
  assertSyntheticDatabaseTarget(process.env);
} else {
  if (process.env.TARAWA_DATABASE_MODE) throw new Error('Unknown database isolation mode.');
  dotenv.config({ override: false });
}

declare global {
  var _postgresPool: Pool | undefined;
  var _accountDeletionLockPool: Pool | undefined;
}

const TRANSIENT_DB_ERROR_CODES = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'ETIMEDOUT',
  'EPIPE',
  '57P01', // admin_shutdown
  '57P02', // crash_shutdown
  '57P03', // cannot_connect_now (starting up)
  '08000', // connection_exception
  '08003', // connection_does_not_exist
  '08006', // connection_failure
  '08001', // sqlclient_unable_to_establish_sqlconnection
]);

export function isTransientDbError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: string; message?: string; cause?: unknown };
  if (e.code && TRANSIENT_DB_ERROR_CODES.has(e.code)) return true;
  const msg = String(e.message || '').toLowerCase();
  if (
    msg.includes('connection terminated') ||
    msg.includes('timeout expired') ||
    msg.includes('starting up') ||
    msg.includes('econnrefused') ||
    msg.includes('econnreset') ||
    msg.includes('socket hang up')
  ) {
    return true;
  }
  if (e.cause && e.cause !== err) {
    return isTransientDbError(e.cause);
  }
  return false;
}

export async function withDbRetry<T>(
  operation: () => Promise<T>,
  maxAttempts = 3,
  baseDelayMs = 800
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await operation();
    } catch (err) {
      lastError = err;
      if (attempt >= maxAttempts || !isTransientDbError(err)) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, baseDelayMs * attempt));
    }
  }
  throw lastError;
}

function buildPoolConfig(): PoolConfig {
  if (process.env.TARAWA_DATABASE_MODE === SYNTHETIC_DATABASE_MODE) {
    const target = assertSyntheticDatabaseTarget(process.env);
    return {
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
      keepAlive: true,
      keepAliveInitialDelayMillis: 10_000,
      connectionString: target.url,
      ssl: false,
    };
  }
  if (process.env.TARAWA_DATABASE_MODE) throw new Error('Unknown database isolation mode.');
  const testAreaRequested = isUtahTestAreaRequested();
  if (testAreaRequested && !isUtahTestAreaEnabled()) {
    throw new Error(
      'Utah test area requires an authorized test UID, development test payments, and STRIPE_MODE=test.'
    );
  }
  const databaseUrl = testAreaRequested
    ? getDedicatedDevelopmentTestDatabaseUrl()
    : (process.env.DATABASE_URL || '').trim();
  const hasCloudSqlVars = Boolean(
    process.env.SQL_HOST && process.env.SQL_USER && process.env.SQL_DB_NAME
  );

  const baseOptions: PoolConfig = {
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 30_000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10_000,
  };

  if (hasCloudSqlVars && !testAreaRequested) {
    return {
      ...baseOptions,
      host: process.env.SQL_HOST,
      port: process.env.SQL_PORT ? Number(process.env.SQL_PORT) : 5432,
      user: process.env.SQL_USER,
      password: process.env.SQL_PASSWORD,
      database: process.env.SQL_DB_NAME,
    };
  }

  if (databaseUrl) {
    const wantsSsl =
      databaseUrl.includes('sslmode=require') ||
      databaseUrl.includes('sslmode=verify') ||
      (process.env.PGSSLMODE || '').toLowerCase() === 'require';
    return {
      ...baseOptions,
      connectionString: databaseUrl,
      ...(wantsSsl ? { ssl: { rejectUnauthorized: false } } : {}),
    };
  }

  return baseOptions;
}

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool(buildPoolConfig());

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

export function getAccountDeletionLockPool(): Pool {
  if (!global._accountDeletionLockPool) {
    global._accountDeletionLockPool = new Pool({
      ...buildPoolConfig(),
      max: 20,
      connectionTimeoutMillis: 10_000,
    });
    global._accountDeletionLockPool.on('error', () => {
      console.error('Account deletion coordination connection failed.');
    });
  }
  return global._accountDeletionLockPool;
}

export const postgresPool = createPool();

export const db = drizzle(postgresPool, { schema });
