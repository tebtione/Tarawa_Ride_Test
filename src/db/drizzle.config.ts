import { defineConfig } from 'drizzle-kit';
import dotenv from 'dotenv';
import {
  getDedicatedDevelopmentTestDatabaseUrl,
  isUtahTestAreaEnabled,
  isUtahTestAreaRequested,
} from '../lib/developmentTestArea.ts';
import { assertSyntheticDatabaseTarget, SYNTHETIC_DATABASE_MODE } from '../lib/databaseIsolation.ts';

const isolatedDatabase = process.env.TARAWA_DATABASE_MODE === SYNTHETIC_DATABASE_MODE
  ? assertSyntheticDatabaseTarget(process.env)
  : null;
if (process.env.TARAWA_DATABASE_MODE && !isolatedDatabase) throw new Error('Unknown database isolation mode.');
if (!isolatedDatabase) dotenv.config({ override: false });

const testAreaRequested = isUtahTestAreaRequested();
if (testAreaRequested && !isUtahTestAreaEnabled()) {
  throw new Error(
    'Utah test area requires an authorized test UID, development test payments, and STRIPE_MODE=test.'
  );
}
const sqlHost = (process.env.SQL_HOST || '').trim();
const sqlDbName = (process.env.SQL_DB_NAME || '').trim();
const adminUser = (process.env.SQL_ADMIN_USER || process.env.SQL_USER || '').trim();
const adminPassword = (process.env.SQL_ADMIN_PASSWORD || process.env.SQL_PASSWORD || '').trim();
const databaseUrl = isolatedDatabase?.url || (testAreaRequested
  ? getDedicatedDevelopmentTestDatabaseUrl()
  : (process.env.DATABASE_URL || '').trim());

const useCloudSqlParts =
  !isolatedDatabase && !testAreaRequested && Boolean(sqlHost && sqlDbName && adminUser && adminPassword);

if (!useCloudSqlParts && !databaseUrl) {
  throw new Error(
    'Database credentials missing: set SQL_HOST/SQL_DB_NAME/SQL_ADMIN_USER/SQL_ADMIN_PASSWORD or DATABASE_URL.'
  );
}

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  schemaFilter: ['public'],
  dbCredentials: isolatedDatabase
    ? { url: isolatedDatabase.url }
    : useCloudSqlParts
    ? {
        host: sqlHost,
        port: process.env.SQL_PORT ? Number(process.env.SQL_PORT) : 5432,
        user: adminUser,
        password: adminPassword,
        database: sqlDbName,
        ssl: false,
      }
    : {
        url: databaseUrl,
      },
  verbose: true,
});
