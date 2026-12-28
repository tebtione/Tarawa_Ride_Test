import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createInitialSyntheticState,
  createOfflineSyntheticApi,
} from '../src/lib/offlineSyntheticApi.ts';
import {
  findSyntheticCity,
  isSyntheticLocationInArea,
  OFFLINE_SYNTHETIC_CATEGORIES,
  OFFLINE_SYNTHETIC_CITIES,
  OFFLINE_SYNTHETIC_COUNTRIES,
  OFFLINE_SYNTHETIC_PLACES,
  resolveSyntheticGps,
} from '../src/data/offlineSyntheticCatalog.ts';
import { COUNTRY_FORMATS } from '../src/lib/countryFormats.ts';
import { calculateFareBreakdown, formatRideFare, haversineKm } from '../src/lib/pricing.ts';

function createTestApiHarness() {
  const values = new Map();
  let timestamp = 0;
  let failStorageWrites = false;
  const storage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      if (failStorageWrites) throw new Error('Synthetic test storage write failure.');
      values.set(key, value);
    },
  };
  const now = () => new Date(Date.UTC(2026, 0, 1, 0, 0, timestamp++));
  const createApi = () => createOfflineSyntheticApi({ storage, now });
  let api = createApi();
  const request = async (path, method = 'GET', body) => {
    const response = await api.handle(path, {
      method,
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, body: await response.json() };
  };
  return {
    request,
    reopen() {
      api = createApi();
      return request;
    },
    setStorageWriteFailure(fail) {
      failStorageWrites = fail;
    },
  };
}

function createTestApi() {
  return createTestApiHarness().request;
}

async function setDriverOnline(request, countryCode = 'KI', cityId = 1) {
  await request(`/api/driver/workspace?countryCode=${countryCode}&cityId=${cityId}`);
  const city = findSyntheticCity(countryCode, cityId);
  const gps = resolveSyntheticGps(city, 'driver');
  return request('/api/driver/availability', 'PATCH', { isOnline: true, ...gps });
}

test('canonical country configuration keeps names currencies dial codes and cities compatible', () => {
  const kiribati = OFFLINE_SYNTHETIC_COUNTRIES.find((country) => country.code === 'KI');
  const unitedStates = OFFLINE_SYNTHETIC_COUNTRIES.find((country) => country.code === 'US');

  assert.deepEqual(
    { name: kiribati?.name, currencyCode: kiribati?.currencyCode, dialCode: COUNTRY_FORMATS.KI.dialCode },
    { name: 'Kiribati', currencyCode: 'AUD', dialCode: '+686' }
  );
  assert.deepEqual(
    { name: unitedStates?.name, currencyCode: unitedStates?.currencyCode, dialCode: COUNTRY_FORMATS.US.dialCode },
    { name: 'United States', currencyCode: 'USD', dialCode: '+1' }
  );
  assert.ok(OFFLINE_SYNTHETIC_CITIES.some((city) => city.countryCode === 'KI' && city.name === 'South Tarawa'));
  assert.ok(OFFLINE_SYNTHETIC_CITIES.some((city) => city.countryCode === 'US' && city.name === 'Utah County'));
  assert.equal(OFFLINE_SYNTHETIC_CITIES.some((city) => city.countryCode === 'US' && city.name === 'South Tarawa'), false);
  assert.equal(findSyntheticCity('US', 1), undefined);
  assert.equal(findSyntheticCity('KI', 103), undefined);
});

test('historical ride fares keep their original currency after the passenger changes countries', () => {
  const kiribati = OFFLINE_SYNTHETIC_COUNTRIES.find((country) => country.code === 'KI');
  const unitedStates = OFFLINE_SYNTHETIC_COUNTRIES.find((country) => country.code === 'US');
  assert.ok(kiribati && unitedStates);

  assert.equal(formatRideFare({
    countryCode: 'US', currencyCode: 'USD', exchangeRate: 1, grossFareUsd: 9.8,
  }, OFFLINE_SYNTHETIC_COUNTRIES, kiribati), '$9.80');
  assert.equal(formatRideFare({
    countryCode: 'KI', currencyCode: 'AUD', exchangeRate: 1.54, grossFareUsd: 9.05,
  }, OFFLINE_SYNTHETIC_COUNTRIES, unitedStates), 'A$13.94');
});

async function requestRide(request, countryCode = 'KI', cityId = 1) {
  const city = findSyntheticCity(countryCode, cityId);
  return request('/api/rides', 'POST', {
    countryCode,
    cityId,
    serviceType: 'ride',
    vehicleCategorySlug: 'economy',
    pickupAddress: `${city.name} Synthetic Pickup`,
    pickupLat: city.centerLat,
    pickupLng: city.centerLng,
    dropoffAddress: `${city.name} Synthetic Destination`,
    dropoffLat: city.centerLat + 0.008,
    dropoffLng: city.centerLng + 0.008,
    distanceKm: 1.2,
    durationMin: 8,
    adultAccompaniedConfirmed: true,
  });
}

test('synthetic passenger and driver share a PIN-gated, simulated ride lifecycle', async () => {
  const request = createTestApi();
  const online = await setDriverOnline(request);
  assert.equal(online.status, 200);

  const created = await requestRide(request);
  assert.equal(created.status, 201);
  assert.equal(created.body.ride.status, 'requested');
  assert.equal(created.body.ride.paymentStatus, 'simulated');
  assert.equal(created.body.paymentReceipt.totalPaidUsd, 0);
  assert.ok(created.body.ride.grossFareUsd > 0);

  const workspace = await request('/api/driver/workspace?countryCode=KI&cityId=1');
  assert.equal(workspace.body.openRequests[0].id, created.body.ride.id);
  const accepted = await request(`/api/driver/rides/${created.body.ride.id}/accept`, 'POST');
  assert.equal(accepted.body.ride.status, 'accepted');

  const skippedArrival = await request(`/api/driver/rides/${created.body.ride.id}/status`, 'POST', {
    status: 'in_progress',
    pickupPin: created.body.ride.pickupPin,
  });
  assert.equal(skippedArrival.status, 409);

  const arrived = await request(`/api/driver/rides/${created.body.ride.id}/status`, 'POST', { status: 'arriving' });
  assert.equal(arrived.body.ride.status, 'arriving');
  const wrongPin = await request(`/api/driver/rides/${created.body.ride.id}/status`, 'POST', {
    status: 'in_progress',
    pickupPin: '0000',
  });
  assert.equal(wrongPin.status, 409);
  const started = await request(`/api/driver/rides/${created.body.ride.id}/status`, 'POST', {
    status: 'in_progress',
    pickupPin: created.body.ride.pickupPin,
  });
  assert.equal(started.body.ride.status, 'in_progress');

  const completed = await request(`/api/driver/rides/${created.body.ride.id}/status`, 'POST', { status: 'completed' });
  assert.equal(completed.body.ride.status, 'completed');
  assert.equal(completed.body.ride.paymentStatus, 'simulated');
  assert.equal(completed.body.driver.availableBalanceUsd, 0);
  const history = await request('/api/passenger/rides');
  assert.equal(history.body.rides[0].status, 'completed');
  const driverHistory = await request('/api/driver/workspace?countryCode=KI&cityId=1');
  assert.equal(driverHistory.body.myTrips[0].status, 'completed');

  const payout = await request('/api/driver/payouts', 'POST', { amountUsd: 20 });
  assert.equal(payout.status, 403);
});

test('Utah County synthetic ride preserves lifecycle, history, and nonpayable financial invariants', async () => {
  const request = createTestApi();
  const countryCode = 'US';
  const cityId = 103;
  const city = findSyntheticCity(countryCode, cityId);
  assert.ok(city);

  const selectedArea = await request('/api/passenger/operating-area', 'POST', { countryCode, cityId });
  assert.equal(selectedArea.body.city.name, 'Utah County');
  const online = await setDriverOnline(request, countryCode, cityId);
  assert.equal(online.status, 200);
  assert.equal(online.body.driver.isOnline, true);

  const pickup = resolveSyntheticGps(city, 'passenger');
  const destination = OFFLINE_SYNTHETIC_PLACES.find((place) => place.id === 'us-provo-center');
  assert.ok(destination);
  assert.equal(destination.city, 'Utah County');
  assert.equal(isSyntheticLocationInArea(countryCode, cityId, pickup.lat, pickup.lng), true);
  assert.equal(isSyntheticLocationInArea(countryCode, cityId, destination.lat, destination.lng), true);
  const distanceKm = haversineKm(pickup.lat, pickup.lng, destination.lat, destination.lng);
  const durationMin = Math.max(3, Math.ceil(distanceKm * 3));
  const created = await request('/api/rides', 'POST', {
    countryCode,
    cityId,
    serviceType: 'ride',
    vehicleCategorySlug: 'economy',
    pickupAddress: 'Utah County Synthetic GPS',
    pickupLat: pickup.lat,
    pickupLng: pickup.lng,
    dropoffAddress: destination.address,
    dropoffLat: destination.lat,
    dropoffLng: destination.lng,
    distanceKm,
    durationMin,
    adultAccompaniedConfirmed: true,
  });
  assert.equal(created.status, 201);
  assert.equal(created.body.ride.status, 'requested');
  assert.equal(created.body.ride.countryCode, countryCode);
  assert.equal(created.body.ride.cityId, cityId);
  assert.equal(created.body.ride.paymentStatus, 'simulated');
  assert.equal(created.body.ride.paymentMethod, 'Synthetic Test Payment');
  assert.equal(created.body.paymentReceipt.simulated, true);
  assert.equal(created.body.paymentReceipt.totalPaidUsd, 0);

  const ride = created.body.ride;
  const economy = OFFLINE_SYNTHETIC_CATEGORIES.find((category) => category.slug === 'economy');
  assert.ok(economy);
  const expectedFare = calculateFareBreakdown({
    distanceKm,
    durationMin,
    rule: {
      baseFareUsd: economy.baseFareUsd,
      perKmUsd: economy.perKmUsd,
      perMinUsd: economy.perMinUsd,
      bookingFeeUsd: economy.bookingFeeUsd,
      serviceFeePct: economy.serviceFeePct,
      commissionPct: economy.commissionPct,
      minFareUsd: 1.95,
      surgeMultiplier: city.surgeMultiplier,
    },
    paymentMethod: 'Synthetic Test Payment',
  });
  assert.equal(ride.currencyCode, 'USD');
  assert.equal(ride.exchangeRate, 1);
  assert.equal(ride.pickupAddress, 'Utah County Synthetic GPS');
  assert.deepEqual([ride.pickupLat, ride.pickupLng], [pickup.lat, pickup.lng]);
  assert.equal(ride.dropoffAddress, destination.address);
  assert.deepEqual([ride.dropoffLat, ride.dropoffLng], [destination.lat, destination.lng]);
  assert.equal(ride.grossFareUsd, expectedFare.grossFareUsd);
  assert.equal(ride.commissionAmountUsd, expectedFare.commissionAmountUsd);
  assert.equal(ride.driverEarningsUsd, expectedFare.driverEarningsUsd);
  assert.equal(ride.paymentProcessingFeeUsd, expectedFare.paymentProcessingFeeUsd);
  assert.equal(ride.netCompanyProfitUsd, expectedFare.netCompanyProfitUsd);
  assert.equal(created.body.paymentReceipt.driverEarningsUsd, ride.driverEarningsUsd);

  const workspace = await request(`/api/driver/workspace?countryCode=${countryCode}&cityId=${cityId}`);
  assert.equal(workspace.body.openRequests[0].id, ride.id);
  const accepted = await request(`/api/driver/rides/${ride.id}/accept`, 'POST');
  assert.equal(accepted.body.ride.status, 'accepted');
  assert.equal(accepted.body.ride.driverUid, 'synthetic-offline-driver');

  const arrived = await request(`/api/driver/rides/${ride.id}/status`, 'POST', { status: 'arriving' });
  assert.equal(arrived.body.ride.status, 'arriving');
  const started = await request(`/api/driver/rides/${ride.id}/status`, 'POST', {
    status: 'in_progress',
    pickupPin: ride.pickupPin,
  });
  assert.equal(started.body.ride.status, 'in_progress');
  const completed = await request(`/api/driver/rides/${ride.id}/status`, 'POST', { status: 'completed' });
  assert.equal(completed.body.ride.status, 'completed');
  assert.equal(completed.body.ride.paymentStatus, 'simulated');
  assert.equal(completed.body.driver.isOnline, false);
  assert.equal(completed.body.driver.availableBalanceUsd, 0);

  const passengerHistory = await request('/api/passenger/rides');
  const driverHistory = await request(`/api/driver/workspace?countryCode=${countryCode}&cityId=${cityId}`);
  assert.equal(passengerHistory.body.rides[0].rideCode, ride.rideCode);
  assert.equal(passengerHistory.body.rides[0].status, 'completed');
  assert.equal(driverHistory.body.myTrips[0].rideCode, ride.rideCode);
  assert.equal(driverHistory.body.myTrips[0].status, 'completed');
  assert.equal((await request('/api/passenger/rewards')).body.balance, completed.body.ride.pointsEarned);

  const payout = await request('/api/driver/payouts', 'POST', { amountUsd: 1 });
  assert.equal(payout.status, 403);
  assert.equal(payout.body.syntheticOnly, true);
  assert.equal((await request('/api/driver/payouts')).body.availableBalanceUsd, 0);
});

test('declines and cancellations are terminal and cannot be accepted afterward', async () => {
  const request = createTestApi();
  await setDriverOnline(request);
  const declinedRide = await requestRide(request);
  const declined = await request(`/api/driver/rides/${declinedRide.body.ride.id}/decline`, 'POST');
  assert.equal(declined.body.ride.status, 'declined');
  const reaccept = await request(`/api/driver/rides/${declinedRide.body.ride.id}/accept`, 'POST');
  assert.equal(reaccept.status, 409);

  const cancelledRide = await requestRide(request);
  const cancelled = await request(`/api/rides/${cancelledRide.body.ride.id}/cancel`, 'POST');
  assert.equal(cancelled.body.ride.status, 'cancelled');
  const arrival = await request(`/api/driver/rides/${cancelledRide.body.ride.id}/status`, 'POST', { status: 'arriving' });
  assert.equal(arrival.status, 409);
});

test('synthetic rides can be cancelled before pickup but not after the trip starts', async () => {
  for (const cancelAt of ['requested', 'accepted', 'arriving']) {
    const request = createTestApi();
    await setDriverOnline(request);
    const created = await requestRide(request);
    const rideId = created.body.ride.id;

    if (cancelAt !== 'requested') {
      await request(`/api/driver/rides/${rideId}/accept`, 'POST');
    }
    if (cancelAt === 'arriving') {
      await request(`/api/driver/rides/${rideId}/status`, 'POST', { status: 'arriving' });
    }

    const cancelled = await request(`/api/rides/${rideId}/cancel`, 'POST');
    assert.equal(cancelled.status, 200);
    assert.equal(cancelled.body.ride.status, 'cancelled');
    assert.equal(cancelled.body.ride.paymentStatus, 'simulated');
    const activeAgain = await request(`/api/driver/rides/${rideId}/status`, 'POST', {
      status: 'arriving',
    });
    assert.equal(activeAgain.status, 409);
  }

  const request = createTestApi();
  await setDriverOnline(request);
  const created = await requestRide(request);
  const rideId = created.body.ride.id;
  await request(`/api/driver/rides/${rideId}/accept`, 'POST');
  await request(`/api/driver/rides/${rideId}/status`, 'POST', { status: 'arriving' });
  const started = await request(`/api/driver/rides/${rideId}/status`, 'POST', {
    status: 'in_progress',
    pickupPin: created.body.ride.pickupPin,
  });
  assert.equal(started.body.ride.status, 'in_progress');

  const cancelled = await request(`/api/rides/${rideId}/cancel`, 'POST');
  assert.equal(cancelled.status, 409);
  const workspace = await request('/api/driver/workspace?countryCode=KI&cityId=1');
  assert.equal(workspace.body.myTrips[0].status, 'in_progress');
  assert.equal(workspace.body.myTrips[0].paymentStatus, 'simulated');
  assert.equal(workspace.body.driver.availableBalanceUsd, 0);
  assert.deepEqual((await request('/api/passenger/rides')).body.cancellationEvents, []);
});

test('cancellation audit stays unique and consistent across passenger, driver, and API reload', async () => {
  const harness = createTestApiHarness();
  const { request } = harness;
  await setDriverOnline(request);
  const created = await requestRide(request);
  const rideId = created.body.ride.id;
  await request(`/api/driver/rides/${rideId}/accept`, 'POST');
  await request(`/api/driver/rides/${rideId}/status`, 'POST', { status: 'arriving' });

  const cancelled = await request(`/api/rides/${rideId}/cancel`, 'POST');
  assert.equal(cancelled.status, 200);
  assert.equal(cancelled.body.ride.status, 'cancelled');
  assert.equal(cancelled.body.ride.paymentStatus, 'simulated');
  assert.ok(cancelled.body.ride.cancelledAt);

  const event = cancelled.body.cancellationEvent;
  assert.deepEqual(event, {
    eventId: `cancellation-${rideId}`,
    eventType: 'ride.cancelled',
    rideId,
    rideCode: created.body.ride.rideCode,
    status: 'cancelled',
    occurredAt: cancelled.body.ride.cancelledAt,
    actorUid: 'synthetic-offline-user',
  });

  const duplicate = await request(`/api/rides/${rideId}/cancel`, 'POST');
  assert.equal(duplicate.status, 409);

  const passengerHistory = await request('/api/passenger/rides');
  assert.equal(passengerHistory.body.rides.length, 1);
  assert.equal(passengerHistory.body.rides[0].status, 'cancelled');
  assert.deepEqual(passengerHistory.body.cancellationEvents, [event]);

  const driverHistory = await request('/api/driver/workspace?countryCode=KI&cityId=1');
  assert.equal(driverHistory.body.myTrips[0].status, 'cancelled');
  assert.equal(driverHistory.body.myTrips[0].cancelledAt, event.occurredAt);
  assert.deepEqual(driverHistory.body.cancellationEvents, [event]);
  assert.equal(driverHistory.body.driver.availableBalanceUsd, 0);

  const reloadedRequest = harness.reopen();
  const reloadedHistory = await reloadedRequest('/api/passenger/rides');
  assert.equal(reloadedHistory.body.rides.length, 1);
  assert.equal(reloadedHistory.body.rides[0].status, 'cancelled');
  assert.deepEqual(reloadedHistory.body.cancellationEvents, [event]);
});

test('failed cancellation persistence returns an error and rolls back state and audit event', async () => {
  const harness = createTestApiHarness();
  const { request } = harness;
  const created = await requestRide(request);
  const rideId = created.body.ride.id;

  harness.setStorageWriteFailure(true);
  const cancelled = await request(`/api/rides/${rideId}/cancel`, 'POST');
  assert.equal(cancelled.status, 503);
  assert.match(cancelled.body.error, /not saved to local synthetic storage/i);

  harness.setStorageWriteFailure(false);
  const history = await request('/api/passenger/rides');
  assert.equal(history.body.rides[0].status, 'requested');
  assert.deepEqual(history.body.cancellationEvents, []);

  const reloadedRequest = harness.reopen();
  const reloadedHistory = await reloadedRequest('/api/passenger/rides');
  assert.equal(reloadedHistory.body.rides[0].status, 'requested');
  assert.deepEqual(reloadedHistory.body.cancellationEvents, []);

  const retry = await reloadedRequest(`/api/rides/${rideId}/cancel`, 'POST');
  assert.equal(retry.status, 200);
  const recoveredHistory = await reloadedRequest('/api/passenger/rides');
  assert.equal(recoveredHistory.body.rides.length, 1);
  assert.equal(recoveredHistory.body.rides[0].status, 'cancelled');
  assert.equal(recoveredHistory.body.cancellationEvents.length, 1);
});

test('cancellation fails closed when only memory fallback storage is available', async () => {
  const api = createOfflineSyntheticApi();
  const request = async (path, method = 'GET', body) => {
    const response = await api.handle(path, {
      method,
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, body: await response.json() };
  };
  const created = await requestRide(request);

  const cancelled = await request(`/api/rides/${created.body.ride.id}/cancel`, 'POST');
  assert.equal(cancelled.status, 503);
  assert.match(cancelled.body.error, /not saved to local synthetic storage/i);

  const history = await request('/api/passenger/rides');
  assert.equal(history.body.rides[0].status, 'requested');
  assert.deepEqual(history.body.cancellationEvents, []);
});

test('legacy synthetic state without cancellation events remains readable', () => {
  const legacyState = createInitialSyntheticState();
  delete legacyState.cancellationEvents;
  const api = createOfflineSyntheticApi({
    storage: {
      getItem: () => JSON.stringify(legacyState),
      setItem: () => {},
    },
  });

  assert.deepEqual(api.getState().cancellationEvents, []);
});

test('synthetic GPS is deterministic and requests outside selected service areas fail closed', async () => {
  const city = findSyntheticCity('US', 103);
  assert.ok(city);
  assert.deepEqual(resolveSyntheticGps(city, 'passenger'), resolveSyntheticGps(city, 'passenger'));
  assert.equal(isSyntheticLocationInArea('US', 103, city.centerLat, city.centerLng), true);
  assert.equal(isSyntheticLocationInArea('US', 103, 0, 0), false);

  const request = createTestApi();
  const selected = await request('/api/passenger/operating-area', 'POST', { countryCode: 'US', cityId: 103 });
  assert.equal(selected.body.country.currencyCode, 'USD');
  assert.equal(selected.body.city.name, 'Utah County');
  assert.equal((await request('/api/me')).body.user.preferredCityId, 103);

  const outsideArea = await request('/api/rides', 'POST', {
    countryCode: 'US',
    cityId: 103,
    vehicleCategorySlug: 'economy',
    pickupLat: 0,
    pickupLng: 0,
    dropoffLat: city.centerLat,
    dropoffLng: city.centerLng,
    distanceKm: 1,
    durationMin: 5,
    adultAccompaniedConfirmed: true,
  });
  assert.equal(outsideArea.status, 422);
});

test('synthetic passenger and driver profiles persist local Utah County settings', async () => {
  const request = createTestApi();
  await request('/api/passenger/operating-area', 'POST', { countryCode: 'US', cityId: 103 });
  const profileUpdate = await request('/api/me/profile', 'PATCH', {
    fullName: 'Offline Sample Passenger',
    phone: '+18015550101',
    preferredCityId: 103,
  });
  assert.equal(profileUpdate.body.user.fullName, 'Offline Sample Passenger');
  assert.equal((await request('/api/me')).body.user.preferredCityId, 103);

  const workspace = await request('/api/driver/workspace?countryCode=US&cityId=103');
  assert.equal(workspace.body.driver.countryCode, 'US');
  assert.equal(workspace.body.compliance.isReadyToDrive, true);
  const profile = await request('/api/driver/profile');
  assert.equal(profile.body.city.name, 'Utah County');
  assert.equal(profile.body.gps.synthetic, true);

  const outsideGps = await request('/api/driver/availability', 'PATCH', { isOnline: true, lat: 0, lng: 0 });
  assert.equal(outsideGps.status, 422);

  const savedDriver = await request('/api/driver/profile', 'PATCH', { vehicleColor: 'Green' });
  assert.equal(savedDriver.body.driver.vehicleColor, 'Green');
  const online = await setDriverOnline(request, 'US', 103);
  assert.equal(online.status, 200);
  const available = await request('/api/passenger/available-drivers');
  assert.equal(available.body.onlineDrivers[0].countryCode, 'US');

  const ride = await requestRide(request, 'US', 103);
  assert.equal(ride.status, 201);
  assert.equal(ride.body.ride.countryCode, 'US');
});