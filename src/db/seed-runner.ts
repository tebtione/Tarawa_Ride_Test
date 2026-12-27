
import { ensureSeeded } from './seed.ts';
import { createPool } from './index.ts';
import {
  getDedicatedDevelopmentTestDatabaseUrl,
  isUtahTestAreaEnabled,
} from '../lib/developmentTestArea.ts';
import { initializeDatabaseEnvironment } from '../lib/databaseIsolation.ts';

const isolatedDatabase = initializeDatabaseEnvironment();

async function main() {
  const pool = createPool();

  try {
    const result = await pool.query(
      'SELECT current_database() AS database'
    );

    const database = result.rows[0].database;
    const expectedDatabase = isolatedDatabase?.database || (isUtahTestAreaEnabled()
      ? decodeURIComponent(new URL(getDedicatedDevelopmentTestDatabaseUrl()).pathname.replace(/^\/+/, ''))
      : 'tarawa_ride_test');

    console.log('Connected database:', database);

    if (
      database !== expectedDatabase ||
      !/(^|[-_])test$/i.test(database)
    ) {
      throw new Error(
        'Safety check failed: Connected database is not the configured isolated test database.'
      );
    }

    console.log('Starting Tarawa Ride database seeding...');

    await ensureSeeded();

    console.log('Database seeding completed successfully.');
  } catch (error) {
    console.error('Database seeding failed:', error);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
