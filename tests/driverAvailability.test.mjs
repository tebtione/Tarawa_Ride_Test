import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canDriverGoOnline,
  canDriverGoOnlineInArea,
  canDriverReceiveNewRides,
  DRIVER_LOCATION_TIMEOUT_MS,
  isLocationFresh,
  isSameOperatingArea,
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
import { isDriverProfilePatchAllowed } from '../src/lib/driverProfile.ts';
import { validatePhoneForCountry } from '../src/lib/countryFormats.ts';
import {
  getPaymentProviderStatus,
  isDevelopmentPaymentSimulationAuthorized,
  PaymentProcessingError,
  processRidePayment,
  processRideRefund,
} from '../src/lib/payments.ts';
import {
  getPaymentMethodRequiredMessage,
  isDevelopmentTestPaymentVisible,
  shouldRecordFinancialSettlement,
} from '../src/lib/paymentPolicy.ts';
import { TARAWA_OPERATING_CITIES } from '../src/data/tarawaOperatingAreas.ts';
import { UTAH_TEST_COUNTRY, UTAH_TEST_OPERATING_AREAS } from '../src/data/utahTestOperatingAreas.ts';
import {
  canUseOperatingCountry,
  getDedicatedDevelopmentTestDatabaseUrl,
  isUtahTestAreaEnabled,
} from '../src/lib/developmentTestArea.ts';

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

test('driver online eligibility uses the assigned operating area and current GPS fix', () => {
  const provo = UTAH_TEST_OPERATING_AREAS.find((area) => area.name === 'Provo');
  assert.ok(provo);
  const driver = { verificationStatus: 'approved', backgroundCheckStatus: 'passed' };
  assert.equal(
    canDriverGoOnlineInArea(driver, true, provo, { lat: 40.2338, lng: -111.6585 }),
    true
  );
  assert.equal(
    canDriverGoOnlineInArea(driver, true, provo, { lat: 1.3291, lng: 172.979 }),
    false
  );
  assert.equal(
    canDriverGoOnlineInArea(driver, true, provo, { lat: 91, lng: -111.6585 }),
    false
  );
  assert.equal(
    canDriverGoOnlineInArea({ ...driver, verificationStatus: 'pending' }, true, provo, {
      lat: 40.2338,
      lng: -111.6585,
    }),
    false
  );
  assert.equal(canDriverGoOnlineInArea(driver, false, provo, { lat: 40.2338, lng: -111.6585 }), false);
  assert.equal(canDriverGoOnlineInArea(driver, true, null, { lat: 40.2338, lng: -111.6585 }), false);
});

test('driver profile edits reject contact, area, verification, role, and financial fields', () => {
  assert.equal(isDriverProfilePatchAllowed({ fullName: 'Test Driver' }), true);
  assert.equal(isDriverProfilePatchAllowed({ vehicleColor: 'Blue', vehicleYear: 2022 }), true);
  for (const field of [
    'phone',
    'email',
    'countryCode',
    'cityId',
    'verificationStatus',
    'backgroundCheckStatus',
    'role',
    'rating',
    'availableBalanceUsd',
    'isOnline',
  ]) {
    assert.equal(isDriverProfilePatchAllowed({ [field]: 'unauthorized' }), false, `${field} is protected`);
  }
  assert.equal(isDriverProfilePatchAllowed({}), false);
  assert.equal(isDriverProfilePatchAllowed([]), false);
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

test('passenger-driver matching requires the same country and operating city', () => {
  const passengerArea = { countryCode: 'US', cityId: 2 };
  assert.equal(isSameOperatingArea(passengerArea, { countryCode: 'US', cityId: 2 }), true);
  assert.equal(isSameOperatingArea(passengerArea, { countryCode: 'US', cityId: 3 }), false);
  assert.equal(isSameOperatingArea(passengerArea, { countryCode: 'KI', cityId: 2 }), false);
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

test('Utah test GPS points are in their configured operating areas and Tarawa remains separate', () => {
  const pointsByArea = new Map([
    ['Provo', { lat: 40.2338, lng: -111.6585 }],
    ['Orem', { lat: 40.2969, lng: -111.6946 }],
    ['Utah County', { lat: 40.2338, lng: -111.6585 }],
    ['Salt Lake City', { lat: 40.7608, lng: -111.891 }],
  ]);
  for (const [name, point] of pointsByArea) {
    const area = UTAH_TEST_OPERATING_AREAS.find((item) => item.name === name);
    assert.ok(area);
    assert.equal(isInsideOperatingArea(point.lat, point.lng, { ...area, geofencePolygon: area.geofencePolygon }), true);
  }
  const provo = UTAH_TEST_OPERATING_AREAS.find((item) => item.name === 'Provo');
  assert.ok(provo);
  assert.equal(isInsideOperatingArea(1.3291, 172.979, provo), false);
});

test('Utah passenger configuration uses United States, USD, Google Maps, and emergency 911', () => {
  assert.equal(UTAH_TEST_COUNTRY.code, 'US');
  assert.equal(UTAH_TEST_COUNTRY.name, 'United States');
  assert.equal(UTAH_TEST_COUNTRY.currencyCode, 'USD');
  assert.equal(UTAH_TEST_COUNTRY.currencySymbol, '$');
  assert.equal(UTAH_TEST_COUNTRY.emergencyNumber, '911');
  assert.equal(UTAH_TEST_COUNTRY.mapProvider, 'google');
  assert.ok(UTAH_TEST_OPERATING_AREAS.some((area) => area.name === 'Utah County'));
});

test('Utah area access requires development flags and an allowlisted test account', () => {
  const enabledEnv = {
    NODE_ENV: 'development',
    ENABLE_UTAH_TEST_AREA: 'true',
    ENABLE_DEVELOPMENT_TEST_PAYMENTS: 'true',
    STRIPE_MODE: 'test',
    DEVELOPMENT_TEST_ACCOUNT_UIDS: 'authorized-test-user',
  };
  assert.equal(isUtahTestAreaEnabled(enabledEnv), true);
  assert.equal(canUseOperatingCountry('authorized-test-user', 'US', enabledEnv), true);
  assert.equal(canUseOperatingCountry('ordinary-user', 'US', enabledEnv), false);
  const multipleAuthorizedAccounts = {
    ...enabledEnv,
    DEVELOPMENT_TEST_ACCOUNT_UIDS: 'authorized-test-user, passenger-test-user',
  };
  assert.equal(canUseOperatingCountry('authorized-test-user', 'US', multipleAuthorizedAccounts), true);
  assert.equal(canUseOperatingCountry('passenger-test-user', 'US', multipleAuthorizedAccounts), true);
  assert.equal(canUseOperatingCountry('unlisted-user', 'US', multipleAuthorizedAccounts), false);
  assert.equal(canUseOperatingCountry('ordinary-user', 'KI', enabledEnv), true);
  assert.equal(isUtahTestAreaEnabled({ ...enabledEnv, NODE_ENV: 'production' }), false);
  assert.equal(isUtahTestAreaEnabled({ ...enabledEnv, ENABLE_UTAH_TEST_AREA: 'false' }), false);
  assert.equal(
    isUtahTestAreaEnabled({ ...enabledEnv, DEVELOPMENT_TEST_ACCOUNT_UIDS: '' }),
    false
  );
});

test('Utah testing requires a separate PostgreSQL database with a test-suffixed name', () => {
  const env = {
    DATABASE_URL: 'postgresql://localhost:5432/tarawa_ride',
    DEVELOPMENT_TEST_DATABASE_URL: 'postgresql://localhost:5432/tarawa_ride_development_test',
  };
  assert.equal(getDedicatedDevelopmentTestDatabaseUrl(env), env.DEVELOPMENT_TEST_DATABASE_URL);
  assert.throws(
    () => getDedicatedDevelopmentTestDatabaseUrl({
      DATABASE_URL: env.DEVELOPMENT_TEST_DATABASE_URL,
      DEVELOPMENT_TEST_DATABASE_URL: env.DEVELOPMENT_TEST_DATABASE_URL,
    }),
    /separate from DATABASE_URL/
  );
  assert.throws(
    () => getDedicatedDevelopmentTestDatabaseUrl({
      ...env,
      DEVELOPMENT_TEST_DATABASE_URL: 'postgresql://localhost:5432/tarawa_ride',
    }),
    /must end in "_test" or "-test"/
  );
  assert.throws(
    () => getDedicatedDevelopmentTestDatabaseUrl({
      ...env,
      SQL_HOST: 'localhost',
      SQL_DB_NAME: 'tarawa_ride_development_test',
      DEVELOPMENT_TEST_DATABASE_URL: 'postgresql://localhost:5432/tarawa_ride_development_test',
    }),
    /separate from the configured SQL database/
  );
});

test('US phone validation accepts Utah test numbers without changing Kiribati rules', () => {
  assert.equal(validatePhoneForCountry('+1 801 555 0123', 'US').valid, true);
  assert.equal(validatePhoneForCountry('8015550123', 'US').valid, true);
  assert.equal(validatePhoneForCountry('+686 7301 2345', 'US').valid, false);
  assert.equal(validatePhoneForCountry('+686 7301 2345', 'KI').valid, true);
});

test('test payment mode never exposes a live Stripe publishable key', () => {
  const keys = [
    'STRIPE_MODE',
    'STRIPE_SECRET_KEY',
    'STRIPE_PUBLISHABLE_KEY',
    'STRIPE_TEST_SECRET_KEY',
    'STRIPE_TEST_PUBLISHABLE_KEY',
    'VITE_STRIPE_TEST_PUBLISHABLE_KEY',
    'VITE_STRIPE_PUBLISHABLE_KEY',
  ];
  const previous = new Map(keys.map((key) => [key, process.env[key]]));
  try {
    process.env.STRIPE_MODE = 'test';
    process.env.STRIPE_SECRET_KEY = 'sk_live_never_use_in_test';
    process.env.STRIPE_PUBLISHABLE_KEY = 'pk_live_never_expose_in_test';
    delete process.env.STRIPE_TEST_SECRET_KEY;
    delete process.env.STRIPE_TEST_PUBLISHABLE_KEY;
    delete process.env.VITE_STRIPE_TEST_PUBLISHABLE_KEY;
    delete process.env.VITE_STRIPE_PUBLISHABLE_KEY;

    const status = getPaymentProviderStatus();
    assert.equal(status.publishableKey, null);
    assert.equal(status.stripePublishableKeyPresent, false);
    assert.equal(status.stripeSecretKeyMode, 'missing');
    assert.deepEqual(status.supportedRails, []);
  } finally {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

const developmentPaymentEnv = {
  NODE_ENV: 'development',
  ENABLE_UTAH_TEST_AREA: 'true',
  ENABLE_DEVELOPMENT_TEST_PAYMENTS: 'true',
  ENABLE_DEVELOPMENT_PAYMENT_SIMULATION: 'true',
  STRIPE_MODE: 'test',
  DEVELOPMENT_TEST_ACCOUNT_UIDS: 'authorized-passenger',
  DATABASE_URL: 'postgresql://localhost:5432/tarawa_ride_test',
  DEVELOPMENT_TEST_DATABASE_URL:
    'postgresql://localhost:5432/tarawa_ride_development_test',
};

const developmentPaymentContext = {
  uid: 'authorized-passenger',
  countryCode: 'US',
  operatingAreaAuthorized: true,
  databaseName: 'tarawa_ride_development_test',
};

test('authorized Utah passenger can select development payment in the test database', () => {
  assert.equal(
    isDevelopmentPaymentSimulationAuthorized(
      developmentPaymentContext,
      developmentPaymentEnv
    ),
    true
  );
});

test('development payment rejects an account outside the allowlist', () => {
  assert.equal(
    isDevelopmentPaymentSimulationAuthorized(
      { ...developmentPaymentContext, uid: 'unlisted-passenger' },
      developmentPaymentEnv
    ),
    false
  );
});

test('development payment is rejected in production', () => {
  assert.equal(
    isDevelopmentPaymentSimulationAuthorized(developmentPaymentContext, {
      ...developmentPaymentEnv,
      NODE_ENV: 'production',
    }),
    false
  );
});

test('isolated test environment can authorize only a test-suffixed database', () => {
  assert.equal(
    isDevelopmentPaymentSimulationAuthorized(developmentPaymentContext, {
      ...developmentPaymentEnv,
      NODE_ENV: 'test',
      DATABASE_URL: 'postgresql://localhost:5432/tarawa_ride_development_test',
      DEVELOPMENT_TEST_DATABASE_URL: undefined,
    }),
    true
  );
});

test('development payment rejects a database other than the configured test database', () => {
  assert.equal(
    isDevelopmentPaymentSimulationAuthorized(
      { ...developmentPaymentContext, databaseName: 'tarawa_ride' },
      developmentPaymentEnv
    ),
    false
  );
});

test('development payment requires its explicit server-side flag', () => {
  assert.equal(
    isDevelopmentPaymentSimulationAuthorized(developmentPaymentContext, {
      ...developmentPaymentEnv,
      ENABLE_DEVELOPMENT_PAYMENT_SIMULATION: 'false',
    }),
    false
  );
});

test('development payment requires an authorized active operating area', () => {
  assert.equal(
    isDevelopmentPaymentSimulationAuthorized(
      { ...developmentPaymentContext, operatingAreaAuthorized: false },
      developmentPaymentEnv
    ),
    false
  );
});

test('development payment option visibility requires authentication and server authorization', () => {
  assert.equal(isDevelopmentTestPaymentVisible(true, true), true);
  assert.equal(isDevelopmentTestPaymentVisible(false, true), false);
  assert.equal(isDevelopmentTestPaymentVisible(true, false), false);
});

test('US cashless payment message uses USD and does not offer AUD cash', () => {
  assert.equal(
    getPaymentMethodRequiredMessage('USD', false, true, false),
    'Select Development Test Payment — No Real Money before booking a ride.'
  );
  assert.equal(
    getPaymentMethodRequiredMessage('USD', false, false, false),
    'No payment method is currently available for USD.'
  );
});

test('Kiribati cash payment message preserves the configured AUD option', () => {
  assert.equal(
    getPaymentMethodRequiredMessage('AUD', true, false, false),
    'Select Cash (AUD) before booking a ride.'
  );
});

test('simulated ride status never records financial settlement', () => {
  assert.equal(shouldRecordFinancialSettlement('simulated'), false);
  assert.equal(shouldRecordFinancialSettlement('captured'), true);
  assert.equal(shouldRecordFinancialSettlement('pending'), true);
});

const developmentRidePayment = {
  rideCode: 'TEST-123456',
  passengerUid: 'authorized-passenger',
  passengerEmail: 'tester@example.test',
  paymentMethod: 'Development Test Payment',
  isCash: false,
  developmentTestPaymentRequested: true,
  developmentAuthorization: developmentPaymentContext,
  totalUsd: 15.48,
  currencyCode: 'USD',
  exchangeRateToUsd: 1,
};

async function withPaymentEnvironment(overrides, operation) {
  const keys = [
    'NODE_ENV',
    'STRIPE_MODE',
    'STRIPE_SECRET_KEY',
    'STRIPE_TEST_SECRET_KEY',
    'DEVELOPMENT_TEST_ACCOUNT_UIDS',
    'ENABLE_DEVELOPMENT_PAYMENT_SIMULATION',
    'ENABLE_UTAH_TEST_AREA',
    'ENABLE_DEVELOPMENT_TEST_PAYMENTS',
    'DATABASE_URL',
    'DEVELOPMENT_TEST_DATABASE_URL',
  ];
  const previousEnvironment = new Map(keys.map((key) => [key, process.env[key]]));
  const previousFetch = globalThis.fetch;
  for (const key of keys) {
    if (Object.hasOwn(overrides, key)) {
      if (overrides[key] === undefined) delete process.env[key];
      else process.env[key] = overrides[key];
    } else {
      delete process.env[key];
    }
  }
  try {
    return await operation();
  } finally {
    globalThis.fetch = previousFetch;
    for (const [key, value] of previousEnvironment) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

test('authorized development ledger returns a simulated status without calling a provider', async () => {
  await withPaymentEnvironment(developmentPaymentEnv, async () => {
    let providerCalled = false;
    globalThis.fetch = async () => {
      providerCalled = true;
      throw new Error('Provider must not be called for a simulated payment.');
    };
    const result = await processRidePayment(developmentRidePayment);
    assert.equal(result.provider, 'pilot_ledger');
    assert.equal(result.status, 'simulated');
    assert.equal('accountOrCardNumber' in developmentRidePayment, false);
    assert.equal('cvv' in developmentRidePayment, false);
    assert.equal(providerCalled, false);
  });
});

test('unauthorized development ledger request is rejected', async () => {
  await withPaymentEnvironment(developmentPaymentEnv, async () => {
    await assert.rejects(
      processRidePayment({
        ...developmentRidePayment,
        developmentAuthorization: {
          ...developmentPaymentContext,
          uid: 'unlisted-passenger',
        },
      }),
      (error) => error instanceof PaymentProcessingError && error.statusCode === 403
    );
  });
});

test('missing Stripe configuration fails closed instead of returning captured ledger payment', async () => {
  await withPaymentEnvironment({ STRIPE_MODE: 'test' }, async () => {
    await assert.rejects(
      processRidePayment({ ...developmentRidePayment, developmentTestPaymentRequested: false }),
      (error) => error instanceof PaymentProcessingError && error.statusCode === 503
    );
  });
});

test('failed Stripe request never falls back to a captured ledger transaction', async () => {
  await withPaymentEnvironment(
    { STRIPE_MODE: 'test', STRIPE_TEST_SECRET_KEY: 'sk_test_mock' },
    async () => {
      globalThis.fetch = async () => ({
        ok: false,
        status: 402,
        json: async () => ({ error: { message: 'test decline' } }),
      });
      await assert.rejects(
        processRidePayment({
          ...developmentRidePayment,
          developmentTestPaymentRequested: false,
          stripePaymentMethodId: 'pm_test_mock',
        }),
        (error) => error instanceof PaymentProcessingError && error.statusCode === 502
      );
    }
  );
});

test('unconfirmed Stripe PaymentIntent is not treated as captured', async () => {
  await withPaymentEnvironment(
    { STRIPE_MODE: 'test', STRIPE_TEST_SECRET_KEY: 'sk_test_mock' },
    async () => {
      globalThis.fetch = async () => ({
        ok: true,
        status: 200,
        json: async () => ({ id: 'pi_test_mock', status: 'requires_action' }),
      });
      await assert.rejects(
        processRidePayment({
          ...developmentRidePayment,
          developmentTestPaymentRequested: false,
          stripePaymentMethodId: 'pm_test_mock',
        }),
        (error) => error instanceof PaymentProcessingError && error.statusCode === 402
      );
    }
  );
});

test('refunds do not silently succeed in pilot ledger mode', async () => {
  await withPaymentEnvironment({ STRIPE_MODE: 'test' }, async () => {
    await assert.rejects(
      processRideRefund({
        rideCode: 'TEST-123456',
        amountUsd: 15.48,
        currencyCode: 'USD',
        exchangeRateToUsd: 1,
      }),
      (error) => error instanceof PaymentProcessingError && error.statusCode === 503
    );
  });
});

test('development GPS simulation requires the backend development environment', () => {
  assert.equal(isDevelopmentLocationSimulationAllowed('development', 'true'), true);
  assert.equal(isDevelopmentLocationSimulationAllowed('production', 'true'), false);
  assert.equal(isDevelopmentLocationSimulationAllowed(undefined, 'true'), false);
  assert.equal(isDevelopmentLocationSimulationAllowed('development', 'false'), false);
});
