
import 'dotenv/config';
import { ensureSeeded } from './seed.ts';
import { createPool } from './index.ts';

async function main() {
  const pool = createPool();

  try {
    const result = await pool.query(
      'SELECT current_database() AS database'
    );

    const database = result.rows[0].database;

    console.log('Connected database:', database);

    if (database !== 'tarawa_ride_test') {
      throw new Error(
        'Safety check failed: Not the testing database.'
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
