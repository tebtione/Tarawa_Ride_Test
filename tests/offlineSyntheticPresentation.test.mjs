import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { resolveSyntheticHeartbeatLocation } from '../src/lib/syntheticLocationSimulation.ts';

const source = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('synthetic route coordinates survive the active-trip location heartbeat', () => {
  const progressed = { lat: 1.35, lng: 172.93, heading: 42 };
  const configured = { lat: 1.33, lng: 172.98 };

  assert.deepEqual(
    resolveSyntheticHeartbeatLocation(true, progressed, configured),
    progressed
  );
  assert.deepEqual(
    resolveSyntheticHeartbeatLocation(true, null, configured),
    { ...configured, heading: 0 }
  );
  assert.deepEqual(
    resolveSyntheticHeartbeatLocation(false, progressed, configured),
    { ...configured, heading: 0 }
  );
});

test('the Activity receipt clearly distinguishes simulated payments from captured payments', async () => {
  const activity = await source('../src/components/ActivityView.tsx');
  assert.match(activity, /receiptRide\.paymentStatus === 'simulated' && \([\s\S]*?No payment was made and no driver wallet credit was created/);
  assert.match(activity, /receiptRide\.paymentStatus === 'simulated' \? 'Simulated via' : 'Paid via'/);
  assert.match(activity, /receiptRide\.paymentStatus === 'simulated'[\s\S]*?'Simulated Fare \(USD\)'[\s\S]*?'Total Charged \(USD\)'/);
});

test('the route heartbeat uses progressed coordinates while a synthetic trip is active', async () => {
  const driver = await source('../src/components/DriverView.tsx');
  assert.match(driver, /resolveSyntheticHeartbeatLocation\(\s*Boolean\(activeTrip\),\s*driverLiveCoordsRef\.current,\s*simulatedLocation\s*\)/);
});
