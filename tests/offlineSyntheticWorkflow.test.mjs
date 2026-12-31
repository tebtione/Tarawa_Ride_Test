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

function createTestApiHarness(initialState) {
  const values = new Map();
  let timestamp = 0;
  let failStorageWrites = false;
  const storage = {
    getItem: (key) => values.get(key) ?? (initialState ? JSON.stringify(initialState) : null),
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
    snapshot: () => new Map(values),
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

for (const isOnline of [true, false]) {
  test(`availability failure going ${isOnline ? 'online' : 'offline'} restores driver and request visibility`, async () => {
    const harness = createTestApiHarness();
    const { request } = harness;
    if (!isOnline) await setDriverOnline(request);
    const created = await requestRide(request);
    const ride = created.body.ride;
    assert.equal(ride.status, 'requested');
    const workspace = async () => (await request('/api/driver/workspace')).body;
    const before = (await workspace()).driver;
    assert.equal(before.isOnline, !isOnline);
    const change = {
      isOnline,
      lat: before.currentLat + 0.0001,
      lng: before.currentLng + 0.0001,
      heading: 137,
    };
    const update = () => request('/api/driver/availability', 'PATCH', change);

    async function checkViews(driver) {
      const available = await request('/api/passenger/available-drivers');
      assert.deepEqual(available.body.onlineDrivers, driver.isOnline ? [driver] : []);
      const history = await request('/api/passenger/rides');
      assert.deepEqual(history.body.rides, [ride]);
      const view = await workspace();
      assert.deepEqual(view.driver, driver);
      assert.deepEqual(view.openRequests.map(item => item.id), driver.isOnline ? [ride.id] : []);
      assert.deepEqual(view.myTrips, []);
    }

    await checkViews(before);
    const saved = harness.snapshot();
    harness.setStorageWriteFailure(true);
    const failed = await update();
    assert.equal(failed.status, 503);
    assert.match(failed.body.error, /not saved to local synthetic storage.*retry/i);
    assert.equal(failed.body.syntheticOnly, true);
    assert.equal('driver' in failed.body, false);
    assert.deepEqual(harness.snapshot(), saved);
    await checkViews(before);
    harness.reopen();
    await checkViews(before);

    harness.setStorageWriteFailure(false);
    const retry = await update();
    assert.equal(retry.status, 200);
    const driver = retry.body.driver;
    assert.equal(driver.isOnline, isOnline);
    assert.equal(driver.currentLat, change.lat);
    assert.equal(driver.currentLng, change.lng);
    assert.equal(driver.heading, change.heading);
    assert.ok(driver.lastAvailabilityAt);
    assert.notEqual(driver.lastAvailabilityAt, before.lastAvailabilityAt);
    assert.equal(driver.lastLocationAt, isOnline ? driver.lastAvailabilityAt : before.lastLocationAt);
    harness.reopen();
    await checkViews(driver);
    const repeat = await update();
    assert.equal(repeat.status, 200);
    assert.notEqual(repeat.body.driver.lastAvailabilityAt, driver.lastAvailabilityAt);
    assert.equal(repeat.body.driver.lastLocationAt, isOnline ? repeat.body.driver.lastAvailabilityAt : driver.lastLocationAt);
    assert.equal(repeat.body.driver.isOnline, isOnline);
  });
}

test('availability rollback preserves an assigned trip in both views', async () => {
  const harness = createTestApiHarness();
  const { request } = harness;
  await setDriverOnline(request);
  const created = await requestRide(request);
  const accepted = await request(`/api/driver/rides/${created.body.ride.id}/accept`, 'POST');
  assert.equal(accepted.body.ride.status, 'accepted');
  harness.setStorageWriteFailure(true);
  const failed = await request('/api/driver/availability', 'PATCH', { isOnline: false });
  assert.equal(failed.status, 503);
  async function checkAssignment() {
    const workspace = await request('/api/driver/workspace');
    assert.deepEqual(workspace.body.driver, accepted.body.driver);
    assert.deepEqual(workspace.body.myTrips, [accepted.body.ride]);
    assert.deepEqual(workspace.body.openRequests, []);
    const history = await request('/api/passenger/rides');
    assert.deepEqual(history.body.rides, [accepted.body.ride]);
  }
  await checkAssignment();
  harness.reopen();
  await checkAssignment();
});

test('availability rejects ineligible drivers and out-of-area online requests before writing', async () => {
  for (const [override, status] of [
    [{ safetyChecklistDone: false }, 403],
    [{ verificationStatus: 'pending' }, 403],
    [{ backgroundCheckStatus: 'pending' }, 403],
    [{}, 422],
  ]) {
    const state = createInitialSyntheticState();
    Object.assign(state.driver, override);
    let writes = 0;
    const api = createOfflineSyntheticApi({
      storage: { getItem: () => JSON.stringify(state), setItem: () => { writes++; } },
    });
    const gps = status === 422 ? { lat: 0, lng: 0 } : {};
    const result = await api.handle('/api/driver/availability', {
      method: 'PATCH',
      body: JSON.stringify({ isOnline: true, ...gps }),
    });
    assert.equal(result.status, status);
    assert.equal(writes, 0);
  }
});

for (const assigned of [false, true]) {
  test(`driver location rollback and retry with ${assigned ? 'an assigned trip' : 'a pending request'}`, async () => {
    const harness = createTestApiHarness();
    const { request } = harness;
    await setDriverOnline(request);
    const created = await requestRide(request);
    const ride = assigned
      ? (await request(`/api/driver/rides/${created.body.ride.id}/accept`, 'POST')).body.ride
      : created.body.ride;
    assert.equal(ride.status, assigned ? 'accepted' : 'requested');
    const workspace = async () => (await request('/api/driver/workspace')).body;
    const before = (await workspace()).driver;
    assert.equal(before.isOnline, true);
    const change = { lat: before.currentLat + 0.001, lng: before.currentLng + 0.001, heading: 147 };
    const update = () => request('/api/driver/location', 'POST', change);

    async function checkViews(driver) {
      const available = await request('/api/passenger/available-drivers');
      assert.deepEqual(available.body.onlineDrivers, [driver]);
      const history = await request('/api/passenger/rides');
      assert.deepEqual(history.body.rides, [ride]);
      const view = await workspace();
      assert.deepEqual(view.driver, driver);
      assert.deepEqual(view.myTrips, assigned ? [ride] : []);
      const distanceFromDriverKm = haversineKm(driver.currentLat, driver.currentLng, ride.pickupLat, ride.pickupLng);
      assert.deepEqual(view.openRequests, assigned ? [] : [{ ...ride, distanceFromDriverKm }]);
    }

    const saved = harness.snapshot();
    harness.setStorageWriteFailure(true);
    const failed = await update();
    assert.equal(failed.status, 503);
    assert.match(failed.body.error, /not saved to local synthetic storage.*retry/i);
    assert.equal(failed.body.syntheticOnly, true);
    assert.equal('driver' in failed.body, false);
    assert.deepEqual(harness.snapshot(), saved);
    await checkViews(before);
    harness.reopen();
    await checkViews(before);

    harness.setStorageWriteFailure(false);
    const retry = await update();
    assert.equal(retry.status, 200);
    const driver = retry.body.driver;
    assert.ok(driver.lastLocationAt);
    assert.notEqual(driver.lastLocationAt, before.lastLocationAt);
    assert.deepEqual(driver, {
      ...before, currentLat: change.lat, currentLng: change.lng,
      heading: change.heading, lastLocationAt: driver.lastLocationAt,
    });
    harness.reopen();
    await checkViews(driver);
    const repeated = await update();
    assert.equal(repeated.status, 200);
    assert.notEqual(repeated.body.driver.lastLocationAt, driver.lastLocationAt);
    assert.deepEqual(repeated.body.driver, { ...driver, lastLocationAt: repeated.body.driver.lastLocationAt });
  });
}

test('driver location rejects invalid and out-of-area coordinates without writing', async () => {
  let writes = 0;
  const api = createOfflineSyntheticApi({
    storage: { getItem: () => null, setItem: () => { writes++; } },
  });
  const gps = resolveSyntheticGps(findSyntheticCity('KI', 1), 'driver');
  for (const body of [{ ...gps, lat: 'NaN' }, { ...gps, lng: 'Infinity' }, { lat: 0, lng: 0 }]) {
    const result = await api.handle('/api/driver/location', { method: 'POST', body: JSON.stringify(body) });
    assert.equal(result.status, 422);
  }
  assert.equal(writes, 0);
});

async function checkRejectedDriverSave(harness, submit, message) {
  const { request } = harness;
  const workspace = await request('/api/driver/workspace');
  const visible = await request('/api/passenger/available-drivers');
  const history = await request('/api/passenger/rides');
  const saved = harness.snapshot();
  harness.setStorageWriteFailure(true);
  const failed = await submit();
  assert.equal(failed.status, 503);
  assert.match(failed.body.error, message);
  assert.equal(failed.body.syntheticOnly, true);
  assert.equal('driver' in failed.body, false);
  assert.equal('compliance' in failed.body, false);
  assert.deepEqual(harness.snapshot(), saved);
  async function checkViews() {
    assert.deepEqual(await request('/api/driver/workspace'), workspace);
    assert.deepEqual(await request('/api/passenger/available-drivers'), visible);
    assert.deepEqual(await request('/api/passenger/rides'), history);
    if (!workspace.body.driver.safetyChecklistDone || workspace.body.driver.verificationStatus !== 'approved') {
      assert.equal((await request('/api/driver/availability', 'PATCH', { isOnline: true })).status, 403);
    }
  }
  await checkViews();
  harness.reopen();
  await checkViews();
  harness.setStorageWriteFailure(false);
  return workspace.body;
}

for (const pending of [true, false]) {
  test(`registration rollback and retry for ${pending ? 'pending driver' : 'assigned driver'}`, async () => {
    const initial = createInitialSyntheticState();
    if (pending) {
      initial.driver.verificationStatus = 'pending';
      initial.driver.backgroundCheckStatus = 'pending';
    }
    const harness = createTestApiHarness(initial);
    const { request } = harness;
    if (!pending) {
      await setDriverOnline(request);
      const created = await requestRide(request);
      const accepted = await request(`/api/driver/rides/${created.body.ride.id}/accept`, 'POST');
      assert.equal(accepted.body.ride.status, 'accepted');
    }
    const changes = {
      fullName: 'Synthetic Registration', phone: '+18015550102', countryCode: 'US', cityId: 103,
      vehicleCategorySlug: 'comfort', vehicleMake: 'Fixture', vehicleModel: 'Example',
      vehicleYear: 2024, plateNumber: 'TEST-002', licenseNumber: 'SYNTH-LICENSE-02',
    };
    const submit = () => request('/api/driver/register', 'POST', changes);
    const before = await checkRejectedDriverSave(harness, submit, /registration was not saved.*retry/i);
    const expected = {
      ...before.driver, ...changes, verificationStatus: 'approved', backgroundCheckStatus: 'passed', isOnline: false,
    };
    const retry = await submit();
    assert.equal(retry.status, 200);
    assert.deepEqual(retry.body.driver, expected);
    harness.reopen();
    const restored = await request('/api/driver/workspace');
    assert.deepEqual(restored.body.driver, expected);
    assert.deepEqual(restored.body.documents, before.documents);
    assert.deepEqual(restored.body.myTrips, before.myTrips);
    assert.deepEqual((await request('/api/passenger/available-drivers')).body.onlineDrivers, []);
    assert.deepEqual(await submit(), retry);
    const saved = harness.snapshot();
    assert.equal((await request('/api/driver/register', 'POST', { cityId: -1 })).status, 422);
    assert.deepEqual(harness.snapshot(), saved);
  });
}

for (const done of [true, false]) {
  test(`safety acknowledgement rollback and retry setting checklist to ${done}`, async () => {
    const harness = createTestApiHarness();
    const { request } = harness;
    const acknowledge = value => request('/api/driver/safety-ack', 'POST', { safetyChecklistDone: value });
    if (done) await acknowledge(false);
    else await setDriverOnline(request);
    const before = await checkRejectedDriverSave(harness, () => acknowledge(done), /safety acknowledgement was not saved.*retry/i);
    assert.equal(before.driver.safetyChecklistDone, !done);
    const retry = await acknowledge(done);
    assert.equal(retry.status, 200);
    const { driver, compliance } = retry.body;
    if (done) assert.ok(driver.safetyRulesAcceptedAt);
    else assert.equal(driver.safetyRulesAcceptedAt, null);
    assert.deepEqual(driver, {
      ...before.driver, safetyChecklistDone: done, safetyRulesAcceptedAt: driver.safetyRulesAcceptedAt,
    });
    assert.equal(compliance.isReadyToDrive, done);
    harness.reopen();
    const restored = await request('/api/driver/workspace');
    assert.deepEqual(restored.body.driver, driver);
    assert.deepEqual(restored.body.documents, before.documents);
    assert.deepEqual(restored.body.compliance, compliance);
    const repeated = await acknowledge(done);
    assert.equal(repeated.status, 200);
    if (done) assert.notEqual(repeated.body.driver.safetyRulesAcceptedAt, driver.safetyRulesAcceptedAt);
    else assert.deepEqual(repeated, retry);
    assert.equal((await request('/api/driver/availability', 'PATCH', { isOnline: true })).status, done ? 200 : 403);
    assert.equal((await acknowledge('true')).body.driver.safetyChecklistDone, false);
  });
}

test('safety acknowledgement rejects malformed JSON without saving', async () => {
  let writes = 0;
  const api = createOfflineSyntheticApi({
    storage: { getItem: () => null, setItem: () => { writes++; } },
  });
  const response = await api.handle('/api/driver/safety-ack', { method: 'POST', body: '{' });
  assert.equal(response.status, 400);
  assert.equal(writes, 0);
});

test('failed booking preserves history and the next ID for a single successful retry', async () => {
  const harness = createTestApiHarness();
  const { request } = harness;
  await setDriverOnline(request);
  const first = await requestRide(request);
  const firstId = first.body.ride.id;
  assert.equal((await request(`/api/rides/${firstId}/cancel`, 'POST')).status, 200);
  const history = await request('/api/passenger/rides');
  const saved = harness.snapshot();

  harness.setStorageWriteFailure(true);
  const failed = await requestRide(request);
  assert.equal(failed.status, 503);
  assert.match(failed.body.error, /not saved to local synthetic storage.*retry/i);
  assert.equal(failed.body.syntheticOnly, true);
  assert.equal('ride' in failed.body, false);
  assert.equal('paymentReceipt' in failed.body, false);
  assert.deepEqual(harness.snapshot(), saved);
  assert.deepEqual(await request('/api/passenger/rides'), history);
  const workspace = await request('/api/driver/workspace');
  assert.equal(workspace.body.driver.isOnline, true);
  assert.deepEqual(workspace.body.openRequests, []);

  const restored = createOfflineSyntheticApi({
    storage: {
      getItem: key => saved.get(key) ?? null,
      setItem: () => assert.fail('History read must not write'),
    },
  });
  const response = await restored.handle('/api/passenger/rides', {});
  assert.deepEqual(await response.json(), history.body);

  harness.setStorageWriteFailure(false);
  const retry = await requestRide(request);
  assert.equal(retry.status, 201);
  assert.equal(retry.body.ride.id, firstId + 1);
  assert.equal(retry.body.paymentReceipt.simulated, true);
  assert.equal(retry.body.paymentReceipt.totalPaidUsd, 0);
  assert.equal((await requestRide(request)).status, 409);
  const reopened = harness.reopen();
  const rides = await reopened('/api/passenger/rides');
  assert.deepEqual(rides.body.rides.map(ride => ride.id), [firstId + 1, firstId]);
  const queue = await reopened('/api/driver/workspace');
  assert.deepEqual(queue.body.openRequests.map(ride => ride.id), [firstId + 1]);
});

test('failed acceptance leaves the request available for exactly one assignment', async () => {
  const harness = createTestApiHarness();
  const { request } = harness;
  await setDriverOnline(request);
  const created = await requestRide(request);
  const ride = created.body.ride;
  assert.equal(ride.status, 'requested');
  const accept = () => request(`/api/driver/rides/${ride.id}/accept`, 'POST');
  const workspace = async () => (await request('/api/driver/workspace')).body;
  const before = await workspace();
  assert.equal(before.driver.isOnline, true);
  assert.deepEqual(before.openRequests.map(item => item.id), [ride.id]);
  const saved = harness.snapshot();

  harness.setStorageWriteFailure(true);
  const failed = await accept();
  assert.equal(failed.status, 503);
  assert.match(failed.body.error, /not saved to local synthetic storage.*retry/i);
  assert.equal(failed.body.syntheticOnly, true);
  assert.equal('ride' in failed.body, false);
  assert.equal('settlement' in failed.body, false);
  assert.deepEqual(harness.snapshot(), saved);

  async function checkViews(expected, assigned) {
    const history = await request('/api/passenger/rides');
    assert.deepEqual(history.body.rides, [expected]);
    const current = await workspace();
    assert.deepEqual(current.driver, before.driver);
    assert.deepEqual(current.openRequests, assigned ? [] : before.openRequests);
    assert.deepEqual(current.myTrips, assigned ? [expected] : []);
  }

  await checkViews(ride, false);
  harness.reopen();
  await checkViews(ride, false);
  harness.setStorageWriteFailure(false);
  const retry = await accept();
  assert.equal(retry.status, 200);
  const accepted = retry.body.ride;
  assert.equal(accepted.id, ride.id);
  assert.equal(accepted.status, 'accepted');
  assert.ok(accepted.driverUid);
  assert.equal(accepted.driverName, before.driver.fullName);
  assert.equal(retry.body.settlement, null);
  const assigned = harness.snapshot();
  assert.equal((await accept()).status, 409);
  assert.deepEqual(harness.snapshot(), assigned);
  harness.reopen();
  await checkViews(accepted, true);
});

test('failed completion preserves the active trip and allows exactly one reward and trip increment', async () => {
  const harness = createTestApiHarness();
  const { request } = harness;
  await setDriverOnline(request);
  const created = await requestRide(request);
  assert.equal(created.body.paymentReceipt.totalPaidUsd, 0);
  const { id, pickupPin, grossFareUsd } = created.body.ride;
  const path = `/api/driver/rides/${id}`;
  await request(`${path}/accept`, 'POST');
  const update = status => request(`${path}/status`, 'POST', { status, pickupPin });
  await update('arriving');
  const started = await update('in_progress');
  assert.equal(started.body.ride.status, 'in_progress');
  const before = started.body.driver;
  assert.equal(before.isOnline, true);
  const rewards = await request('/api/passenger/rewards');
  const saved = harness.snapshot();

  harness.setStorageWriteFailure(true);
  const failed = await update('completed');
  assert.equal(failed.status, 503);
  assert.match(failed.body.error, /not saved to local synthetic storage.*retry/i);
  assert.equal(failed.body.syntheticOnly, true);
  assert.equal('ride' in failed.body, false);
  assert.equal('paymentReceipt' in failed.body, false);
  assert.deepEqual(harness.snapshot(), saved);

  async function checkTrip(ride, driver, points) {
    const history = await request('/api/passenger/rides');
    assert.deepEqual(history.body.rides, [ride]);
    const workspace = await request('/api/driver/workspace');
    assert.deepEqual(workspace.body.myTrips, [ride]);
    assert.deepEqual(workspace.body.driver, driver);
    const current = await request('/api/passenger/rewards');
    assert.equal(current.body.balance, rewards.body.balance + points);
    assert.equal(current.body.lifetimeEarned, rewards.body.lifetimeEarned + points);
  }

  await checkTrip(started.body.ride, before, 0);
  harness.reopen();
  await checkTrip(started.body.ride, before, 0);
  harness.setStorageWriteFailure(false);
  const retry = await update('completed');
  assert.equal(retry.status, 200);
  const { ride, driver } = retry.body;
  const points = Math.max(10, Math.round(grossFareUsd * 10));
  assert.equal(ride.status, 'completed');
  assert.ok(ride.completedAt);
  assert.equal(ride.pointsEarned, points);
  assert.equal(ride.paymentStatus, 'simulated');
  assert.equal(driver.totalTrips, before.totalTrips + 1);
  assert.equal(driver.isOnline, false);
  assert.equal(driver.lastAvailabilityAt, ride.completedAt);
  const completed = harness.snapshot();
  assert.equal((await update('completed')).status, 409);
  assert.deepEqual(harness.snapshot(), completed);
  harness.reopen();
  await checkTrip(ride, driver, points);
});

for (const [from, to] of [
  ['requested', 'declined'],
  ['accepted', 'arriving'],
  ['arriving', 'in_progress'],
]) {
  test(`failed transition to ${to} rolls back and allows one retry`, async () => {
    const harness = createTestApiHarness();
    const { request } = harness;
    await setDriverOnline(request);
    const created = await requestRide(request);
    const { id, pickupPin } = created.body.ride;
    const path = `/api/driver/rides/${id}`;
    const status = (status, pin) => request(`${path}/status`, 'POST', { status, pickupPin: pin });
    const transition = () => to === 'declined'
      ? request(`${path}/decline`, 'POST')
      : status(to, to === 'in_progress' ? pickupPin : undefined);
    let prior = created.body.ride;
    if (from !== 'requested') prior = (await request(`${path}/accept`, 'POST')).body.ride;
    if (from === 'arriving') prior = (await status('arriving')).body.ride;
    assert.equal(prior.status, from);
    const workspace = async () => (await request('/api/driver/workspace')).body;
    const before = await workspace();
    const saved = harness.snapshot();

    async function checkViews(ride) {
      const history = await request('/api/passenger/rides');
      assert.deepEqual(history.body.rides, [ride]);
      const view = await workspace();
      assert.deepEqual(view.driver, before.driver);
      assert.deepEqual(view.openRequests.map(item => item.id), ride.status === 'requested' ? [id] : []);
      assert.deepEqual(view.myTrips, from === 'requested' ? [] : [ride]);
    }

    harness.setStorageWriteFailure(true);
    const failed = await transition();
    assert.equal(failed.status, 503);
    assert.match(failed.body.error, /not saved to local synthetic storage.*retry/i);
    assert.equal(failed.body.syntheticOnly, true);
    assert.equal('ride' in failed.body, false);
    assert.deepEqual(harness.snapshot(), saved);
    await checkViews(prior);
    harness.reopen();
    await checkViews(prior);

    harness.setStorageWriteFailure(false);
    if (to === 'in_progress') {
      assert.equal((await status(to)).status, 409);
      assert.equal((await status(to, pickupPin + '0')).status, 409);
      await checkViews(prior);
    }
    const retry = await transition();
    assert.equal(retry.status, 200);
    const ride = retry.body.ride;
    assert.equal(ride.id, id);
    assert.equal(ride.status, to);
    if (to === 'in_progress') assert.ok(ride.pinVerifiedAt);
    const committed = harness.snapshot();
    assert.equal((await transition()).status, 409);
    assert.deepEqual(harness.snapshot(), committed);
    harness.reopen();
    await checkViews(ride);
  });
}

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
  assert.equal(created.status, 201);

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