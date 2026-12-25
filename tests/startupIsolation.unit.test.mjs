import assert from 'node:assert/strict';
import test from 'node:test';
import { canRunRehearsalStartup } from '../src/lib/startupIsolation.ts';

const base = {
  NODE_ENV: 'development',
  ENABLE_REHEARSAL_ISOLATION: 'true',
  PORT: '3001',
  DATABASE_URL: 'postgresql://rehearsal_user:placeholder@127.0.0.1:5433/tarawa_ride_rehearsal_test',
};

test('rehearsal startup requires port 3001, port 5433 and exact primary database', () => {
  assert.equal(canRunRehearsalStartup(base), true);
  assert.equal(canRunRehearsalStartup({ ...base, PORT: '3000' }), false);
  assert.equal(canRunRehearsalStartup({ ...base, DATABASE_URL: base.DATABASE_URL.replace(':5433/', ':5432/') }), false);
  assert.equal(canRunRehearsalStartup({ ...base, DATABASE_URL: base.DATABASE_URL.replace('tarawa_ride_rehearsal_test', 'tarawa_ride_test') }), false);
  assert.equal(canRunRehearsalStartup({ ...base, ENABLE_REHEARSAL_ISOLATION: 'false' }), false);
});
