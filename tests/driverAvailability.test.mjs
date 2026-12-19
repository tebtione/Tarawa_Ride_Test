import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canDriverGoOnline,
  canDriverReceiveNewRides,
  DRIVER_LOCATION_TIMEOUT_MS,
  isLocationFresh,
  isStaleAvailabilityUpdate,
  isValidDriverLocation,
} from '../src/lib/driverAvailability.ts';
import {
  DEFAULT_LOCATION_SIMULATION_SETTINGS,
  isDevelopmentLocationSimulationAllowed,
  LOCATION_SIMULATION_PRESETS,
  resolveSimulatedLocation,
} from '../src/lib/locationSimulation.ts';
import { isInsideOperatingArea } from '../src/lib/operatingArea.ts';
import { TARAWA_OPERATING_CITIES } from '../src/data/tarawaOperatingAreas.ts';

const now = Date.parse('2026-12-19T12:00:00.000Z');
const freshDriver = {
  isOnline: true,
  verificationStatus: 'approved',
  backgroundCheckStatus: 'passed',
  lastLocationAt: new Date(now - 10_000),
};

test('only approved, passed, compliant drivers can go online', () => {
  assert.equal(canDriverGoOnline('approved', 'passed', true), true);
  assert.equal(canDriverGoOnline('pending', 'passed', true), false);
  assert.equal(canDriverGoOnline('rejected', 'passed', true), false);
  assert.equal(canDriverGoOnline('suspended', 'passed', true), false);
  assert.equal(canDriverGoOnline('approved', 'failed', true), false);
  assert.equal(canDriverGoOnline('approved', 'pending', true), false);
  assert.equal(canDriverGoOnline('approved', 'passed', false), false);
});

test('location freshness rejects absent, invalid, future, and expired heartbeats', () => {
  assert.equal(isLocationFresh(new Date(now - DRIVER_LOCATION_TIMEOUT_MS + 1), now), true);
  assert.equal(isLocationFresh(new Date(now - DRIVER_LOCATION_TIMEOUT_MS), now), false);
  assert.equal(isLocationFresh(new Date(now + 1), now), false);
  assert.equal(isLocationFresh(null, now), false);
  assert.equal(isLocationFresh(new Date(Number.NaN), now), false);
});

test('older availability events cannot overwrite a more recent status', () => {
  const current = '2026-12-19T12:00:02.000Z';
  assert.equal(isStaleAvailabilityUpdate('2026-12-19T12:00:01.000Z', current), true);
  assert.equal(isStaleAvailabilityUpdate(undefined, current), true);
  assert.equal(isStaleAvailabilityUpdate(current, current), false);
  assert.equal(isStaleAvailabilityUpdate('2026-12-19T12:00:03.000Z', current), false);
  assert.equal(isStaleAvailabilityUpdate('2026-12-19T12:00:01.000Z', undefined), false);
});

test('new ride eligibility requires online approved compliance and a fresh location', () => {
  assert.equal(canDriverReceiveNewRides(freshDriver, true, false, now), true);
  assert.equal(canDriverReceiveNewRides({ ...freshDriver, isOnline: false }, true, false, now), false);
  assert.equal(
    canDriverReceiveNewRides({ ...freshDriver, lastLocationAt: new Date(now - DRIVER_LOCATION_TIMEOUT_MS) }, true, false, now),
    false
  );
  assert.equal(canDriverReceiveNewRides(freshDriver, false, false, now), false);
  assert.equal(canDriverReceiveNewRides(freshDriver, true, true, now), false);
});

test('GPS coordinates must be finite numbers within latitude and longitude bounds', () => {
  assert.equal(isValidDriverLocation(-90, -180), true);
  assert.equal(isValidDriverLocation(90, 180), true);
  assert.equal(isValidDriverLocation(90.01, 0), false);
  assert.equal(isValidDriverLocation(0, -180.01), false);
  assert.equal(isValidDriverLocation('1', 2), false);
  assert.equal(isValidDriverLocation(Number.NaN, 2), false);
  assert.equal(isValidDriverLocation(1, Number.POSITIVE_INFINITY), false);
});

test('GPS simulation presets and custom coordinates resolve to valid locations', () => {
  assert.deepEqual(
    resolveSimulatedLocation({ ...DEFAULT_LOCATION_SIMULATION_SETTINGS, place: 'bairiki' }),
    LOCATION_SIMULATION_PRESETS.bairiki
  );
  assert.deepEqual(
    resolveSimulatedLocation({
      ...DEFAULT_LOCATION_SIMULATION_SETTINGS,
      place: 'custom',
      customLat: '1.33',
      customLng: '172.98',
    }),
    { lat: 1.33, lng: 172.98 }
  );
  assert.equal(
    resolveSimulatedLocation({
      ...DEFAULT_LOCATION_SIMULATION_SETTINGS,
      place: 'custom',
      customLat: '',
      customLng: '',
    }),
    null
  );
  assert.equal(
    resolveSimulatedLocation({
      ...DEFAULT_LOCATION_SIMULATION_SETTINGS,
      place: 'custom',
      customLat: '91',
      customLng: '172.98',
    }),
    null
  );
  assert.equal(
    resolveSimulatedLocation({ ...DEFAULT_LOCATION_SIMULATION_SETTINGS, place: 'actual' }),
    null
  );
});

test('all predefined simulation locations are within configured Kiribati city areas', () => {
  const areas = TARAWA_OPERATING_CITIES.map((city) => ({
    ...city,
    geofencePolygon: [],
  }));
  for (const place of Object.values(LOCATION_SIMULATION_PRESETS)) {
    assert.equal(
      areas.some((area) => isInsideOperatingArea(place.lat, place.lng, area)),
      true,
      `${place.label} should be within at least one configured area`
    );
  }
});

test('configured polygon geofences remain authoritative over radius fallbacks', () => {
  const area = {
    centerLat: 0,
    centerLng: 0,
    radiusKm: 100,
    geofencePolygon: [
      { lat: 1, lng: 1 },
      { lat: 1, lng: 3 },
      { lat: 3, lng: 3 },
      { lat: 3, lng: 1 },
    ],
  };
  assert.equal(isInsideOperatingArea(2, 2, area), true);
  assert.equal(isInsideOperatingArea(0, 0, area), false);
});

test('development GPS simulation requires the backend development environment', () => {
  assert.equal(isDevelopmentLocationSimulationAllowed('development', 'true'), true);
  assert.equal(isDevelopmentLocationSimulationAllowed('production', 'true'), false);
  assert.equal(isDevelopmentLocationSimulationAllowed(undefined, 'true'), false);
  assert.equal(isDevelopmentLocationSimulationAllowed('development', 'false'), false);
});
