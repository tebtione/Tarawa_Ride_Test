import pg from 'pg';
import { initializeDatabaseEnvironment } from '../src/lib/databaseIsolation.ts';

const isolatedDatabase = initializeDatabaseEnvironment();

const databases = isolatedDatabase ? [
  [isolatedDatabase.database, { connectionString: isolatedDatabase.url }],
] : [
  ['tarawa_ride_test', process.env.SQL_HOST ? {
    host: process.env.SQL_HOST,
    port: Number(process.env.SQL_PORT ?? 5432),
    user: process.env.SQL_USER,
    password: process.env.SQL_PASSWORD,
    database: process.env.SQL_DB_NAME,
  } : { connectionString: process.env.DATABASE_URL }],
  ['tarawa_ride_development_test', { connectionString: process.env.DEVELOPMENT_TEST_DATABASE_URL }],
];

for (const [expected, config] of databases) {
  if (!config.host && !config.connectionString) {
    console.log(`${expected}: connection configuration unavailable`);
    process.exitCode = 1;
    continue;
  }
  const client = new pg.Client({ ...config, options: '-c default_transaction_read_only=on', connectionTimeoutMillis: 10000 });
  try {
    await client.connect();
    const database = (await client.query('select current_database() as name')).rows[0].name;
    if (database !== expected) {
      console.log(`${expected}: configured database does not match; skipped`);
      process.exitCode = 1;
      continue;
    }
    const columns = await client.query(
      'select column_name, data_type, is_nullable, column_default from information_schema.columns where table_schema=$1 and table_name=$2 order by ordinal_position',
      ['public', 'google_identity_links']
    );
    const constraints = await client.query(
      'select conname, pg_get_constraintdef(oid) as definition from pg_constraint where conrelid=to_regclass($1) order by conname',
      ['public.google_identity_links']
    );
    const indexes = await client.query(
      'select indexname, indexdef from pg_indexes where schemaname=$1 and tablename=$2 order by indexname',
      ['public', 'google_identity_links']
    );
    let counts = null;
    if (columns.rowCount) {
      counts = (await client.query('select count(*)::int as total, count(*) filter (where length(firebase_project_id)=0)::int as blank_projects from public.google_identity_links')).rows[0];
    }
    console.log(JSON.stringify({ database, columns: columns.rows, constraints: constraints.rows, indexes: indexes.rows, counts }));
  } catch (error) {
    console.log(`${expected}: inspection failed (${error.code ?? error.name})`);
    process.exitCode = 1;
  } finally {
    await client.end().catch(() => {});
  }
}