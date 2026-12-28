import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createOfflineSyntheticApi,
  readOfflineCancellationAuditEvidence,
} from '../src/lib/offlineSyntheticApi.ts';
import { findSyntheticCity } from '../src/data/offlineSyntheticCatalog.ts';

const FIXED_TIMESTAMP = '2026-12-28T12:34:56.000Z';

function createStorage(value = null) {
  return {
    value,
    reads: 0,
    writes: 0,
    getItem() {
      this.reads += 1;
      return this.value;
    },
    setItem(_key, nextValue) {
      this.writes += 1;
      this.value = nextValue;
    },
  };
}

async function createCancelledRide(storage) {
  const city = findSyntheticCity('KI', 1);
  assert.ok(city);
  const api = createOfflineSyntheticApi({
    storage,
    now: () => new Date(FIXED_TIMESTAMP),
  });
  const createdResponse = await api.handle('/api/rides', {
    method: 'POST',
    body: JSON.stringify({
      countryCode: 'KI',
      cityId: city.id,
      serviceType: 'ride',
      vehicleCategorySlug: 'economy',
      pickupAddress: 'Synthetic Pickup',
      pickupLat: city.centerLat,
      pickupLng: city.centerLng,
      dropoffAddress: 'Synthetic Destination',
      dropoffLat: city.centerLat + 0.008,
      dropoffLng: city.centerLng + 0.008,
      distanceKm: 1.2,
      durationMin: 8,
      adultAccompaniedConfirmed: true,
    }),
  });
  assert.equal(createdResponse.status, 201);
  const created = await createdResponse.json();
  const cancelResponse = await api.handle(`/api/rides/${created.ride.id}/cancel`, {
    method: 'POST',
  });
  assert.equal(cancelResponse.status, 200);
  return { api, ride: created.ride, cancelled: await cancelResponse.json() };
}

test('read-only diagnostics verify persisted cancellation across API reload and duplicate rejection', async () => {
  const storage = createStorage();
  const { ride, cancelled } = await createCancelledRide(storage);
  const rawBeforeRead = storage.value;
  const writesBeforeRead = storage.writes;

  const snapshot = readOfflineCancellationAuditEvidence(storage);
  assert.equal(snapshot.storageStatus, 'available');
  assert.equal(snapshot.persistedEventCount, 1);
  assert.equal(snapshot.invalidEventCount, 0);
  assert.equal(snapshot.duplicateEventCount, 0);
  assert.equal(snapshot.rides[0].verification, 'verified');
  assert.equal(snapshot.rides[0].recordCount, 1);
  assert.deepEqual(snapshot.rides[0].records[0], {
    eventId: `cancellation-${ride.id}`,
    eventType: 'ride.cancelled',
    rideId: ride.id,
    rideCode: ride.rideCode,
    status: 'cancelled',
    occurredAt: cancelled.ride.cancelledAt,
    actorRole: 'Synthetic passenger',
  });
  assert.equal(Object.hasOwn(snapshot.rides[0].records[0], 'actorUid'), false);

  const reloadedApi = createOfflineSyntheticApi({
    storage,
    now: () => new Date(FIXED_TIMESTAMP),
  });
  const reloadedHistory = await reloadedApi.handle('/api/passenger/rides');
  assert.equal(reloadedHistory.status, 200);
  assert.equal((await reloadedHistory.json()).cancellationEvents.length, 1);

  const duplicate = await reloadedApi.handle(`/api/rides/${ride.id}/cancel`, {
    method: 'POST',
  });
  assert.equal(duplicate.status, 409);
  const repeatedSnapshot = readOfflineCancellationAuditEvidence(storage);
  assert.equal(repeatedSnapshot.rides[0].verification, 'verified');
  assert.equal(repeatedSnapshot.persistedEventCount, 1);
  assert.equal(storage.value, rawBeforeRead);
  assert.equal(storage.writes, writesBeforeRead);
});

test('missing state and missing legacy event collection are not reported as verified', () => {
  const emptySnapshot = readOfflineCancellationAuditEvidence(createStorage());
  assert.equal(emptySnapshot.storageStatus, 'missing');
  assert.equal(emptySnapshot.persistedEventCount, null);

  const legacyState = {
    version: 1,
    rides: [{
      id: 7,
      rideCode: 'OFF-00007',
      status: 'cancelled',
      cancelledAt: FIXED_TIMESTAMP,
    }],
  };
  const legacySnapshot = readOfflineCancellationAuditEvidence(
    createStorage(JSON.stringify(legacyState))
  );
  assert.equal(legacySnapshot.storageStatus, 'missing');
  assert.equal(legacySnapshot.persistedEventCount, null);
  assert.equal(legacySnapshot.rides[0].verification, 'missing');
  assert.equal(legacySnapshot.rides[0].recordCount, 0);
});

test('unavailable, malformed, and invalidly shaped storage are distinguished', () => {
  const unavailable = readOfflineCancellationAuditEvidence({
    getItem() {
      throw new Error('Storage unavailable');
    },
    setItem() {
      assert.fail('Read-only diagnostics must not write storage.');
    },
  });
  assert.equal(unavailable.storageStatus, 'unavailable');

  assert.equal(
    readOfflineCancellationAuditEvidence(createStorage('{not-json')).storageStatus,
    'invalid'
  );

  const malformedCollection = {
    version: 1,
    rides: [],
    cancellationEvents: { eventId: 'not-an-array' },
  };
  const malformedSnapshot = readOfflineCancellationAuditEvidence(
    createStorage(JSON.stringify(malformedCollection))
  );
  assert.equal(malformedSnapshot.storageStatus, 'invalid');
  assert.equal(malformedSnapshot.persistedEventCount, null);
});

test('invalid audit fields are counted without exposing arbitrary persisted identifiers', () => {
  const invalidState = {
    version: 1,
    rides: [{
      id: 7,
      rideCode: 'OFF-00007',
      status: 'cancelled',
      cancelledAt: FIXED_TIMESTAMP,
    }],
    cancellationEvents: [{
      eventId: 'private@example.invalid',
      eventType: 'ride.cancelled',
      rideId: 7,
      rideCode: 'OFF-00007',
      status: 'cancelled',
      occurredAt: FIXED_TIMESTAMP,
      actorUid: 'private-actor-identifier',
    }],
  };
  const snapshot = readOfflineCancellationAuditEvidence(
    createStorage(JSON.stringify(invalidState))
  );
  const publicEvidence = JSON.stringify(snapshot);

  assert.equal(snapshot.storageStatus, 'invalid');
  assert.equal(snapshot.invalidEventCount, 1);
  assert.equal(snapshot.rides[0].verification, 'invalid');
  assert.equal(publicEvidence.includes('private@example.invalid'), false);
  assert.equal(publicEvidence.includes('private-actor-identifier'), false);
});

test('duplicate persisted cancellation records are reported as duplicate, not silently collapsed', async () => {
  const storage = createStorage();
  const { ride } = await createCancelledRide(storage);
  const state = JSON.parse(storage.value);
  state.cancellationEvents.push({ ...state.cancellationEvents[0] });
  storage.value = JSON.stringify(state);

  const snapshot = readOfflineCancellationAuditEvidence(storage);
  assert.equal(snapshot.storageStatus, 'duplicate');
  assert.equal(snapshot.persistedEventCount, 2);
  assert.equal(snapshot.invalidEventCount, 0);
  assert.equal(snapshot.duplicateEventCount, 1);
  assert.equal(snapshot.rides[0].rideId, ride.id);
  assert.equal(snapshot.rides[0].verification, 'duplicate');
  assert.equal(snapshot.rides[0].recordCount, 2);
});
