import { calculateFareBreakdown, haversineKm } from './pricing.ts';
import {
  findSyntheticCity,
  isSyntheticLocationInArea,
  OFFLINE_SYNTHETIC_CATEGORIES,
  OFFLINE_SYNTHETIC_COUNTRIES,
  OFFLINE_SYNTHETIC_CITIES,
  resolveSyntheticGps,
} from '../data/offlineSyntheticCatalog.ts';
import {
  DriverComplianceStatus,
  DriverRecord,
  PassengerComplianceStatus,
  RideCancellationAuditRecord,
  RideRecord,
  UserProfile,
} from '../types/domain.ts';

const STORAGE_KEY = 'tarawa_offline_synthetic_workflow_v1';
const PASSENGER_UID = 'synthetic-offline-user';
const DRIVER_UID = 'synthetic-offline-driver';
const PICKUP_PIN_BASE = 4200;

interface SyntheticState {
  version: 1;
  nextRideId: number;
  rides: RideRecord[];
  cancellationEvents: RideCancellationAuditRecord[];
  driver: DriverRecord;
  passenger: UserProfile;
  documents: Array<Record<string, unknown>>;
}

export interface SyntheticStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface SyntheticApiOptions {
  storage?: SyntheticStorage;
  now?: () => Date;
}

export interface SyntheticApi {
  handle(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
  getState(): SyntheticState;
}

export type OfflineCancellationAuditStorageStatus =
  | 'available'
  | 'missing'
  | 'invalid'
  | 'duplicate'
  | 'unavailable';

export type OfflineCancellationAuditVerification =
  | 'verified'
  | 'missing'
  | 'invalid'
  | 'duplicate';

export interface OfflineCancellationAuditEvidenceRecord {
  eventId: string;
  eventType: 'ride.cancelled';
  rideId: number;
  rideCode: string;
  status: 'cancelled';
  occurredAt: string;
  actorRole: 'Synthetic passenger';
}

export interface OfflineCancellationAuditRideEvidence {
  rideId: number | null;
  rideCode: string | null;
  status: 'cancelled';
  cancelledAt: string | null;
  recordCount: number;
  validRecordCount: number;
  invalidRecordCount: number;
  duplicateRecordCount: number;
  verification: OfflineCancellationAuditVerification;
  records: OfflineCancellationAuditEvidenceRecord[];
}

export interface OfflineCancellationAuditEvidenceSnapshot {
  storageStatus: OfflineCancellationAuditStorageStatus;
  persistedEventCount: number | null;
  invalidEventCount: number | null;
  duplicateEventCount: number | null;
  invalidCancelledRideCount: number;
  cancelledRideCount: number;
  rides: OfflineCancellationAuditRideEvidence[];
}

export function createInitialSyntheticState(): SyntheticState {
  const city = findSyntheticCity('KI', 1)!;
  const location = resolveSyntheticGps(city, 'driver');
  return {
    version: 1,
    nextRideId: 1,
    rides: [],
    cancellationEvents: [],
    passenger: {
      id: 900001,
      uid: PASSENGER_UID,
      email: 'synthetic@example.test',
      fullName: 'Synthetic Test Traveler',
      phone: '+68670000000',
      role: 'passenger',
      countryCode: 'KI',
      preferredCityId: 1,
      preferredLanguage: 'en',
      preferredCurrency: 'AUD',
      referralCode: 'TR-SYNTHETIC',
      rating: 5,
      rewardPoints: 0,
      avatarUrl: '',
    },
    driver: {
      id: 900002,
      uid: DRIVER_UID,
      fullName: 'Synthetic Test Driver',
      email: 'synthetic.driver@example.test',
      phone: '+68670000001',
      countryCode: 'KI',
      cityId: city.id,
      vehicleCategorySlug: 'economy',
      vehicleMake: 'Synthetic',
      vehicleModel: 'Test Vehicle',
      vehicleYear: 2026,
      vehicleColor: 'Blue',
      passengerCapacity: 4,
      plateNumber: 'SYNTH-001',
      licenseNumber: 'SYNTH-LICENSE-01',
      verificationStatus: 'approved',
      backgroundCheckStatus: 'passed',
      isOnline: false,
      currentLat: location.lat,
      currentLng: location.lng,
      heading: 0,
      lastLocationAt: null,
      lastAvailabilityAt: null,
      rating: 5,
      totalTrips: 0,
      availableBalanceUsd: 0,
      avatarUrl: '',
      safetyRulesAcceptedAt: '2026-01-01T00:00:00.000Z',
      safetyChecklistDone: true,
    },
    documents: [],
  };
}

export function advanceSyntheticRide(
  ride: RideRecord,
  status: 'arriving' | 'in_progress' | 'completed' | 'cancelled' | 'declined',
  now: string,
  pickupPin?: string
): { ride: RideRecord } | { error: string } {
  const nextByStatus: Record<string, string[]> = {
    requested: ['cancelled', 'declined'],
    accepted: ['arriving', 'cancelled'],
    arriving: ['in_progress', 'cancelled'],
    in_progress: ['completed'],
  };
  if (!nextByStatus[ride.status]?.includes(status)) {
    return { error: `Ride cannot transition from ${ride.status} to ${status}.` };
  }
  if (status === 'in_progress' && String(pickupPin || '').trim() !== ride.pickupPin) {
    return { error: 'The synthetic pickup PIN does not match this ride.' };
  }
  return {
    ride: {
      ...ride,
      status,
      ...(status === 'in_progress' ? { pinVerifiedAt: now } : {}),
      ...(status === 'completed' ? { completedAt: now } : {}),
      ...(status === 'cancelled' ? { cancelledAt: now } : {}),
    },
  };
}

function response(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function errorResponse(error: string, status = 400): Response {
  return response({ error, syntheticOnly: true }, status);
}

function createMemoryStorage(): SyntheticStorage {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) || null,
    setItem: (key, value) => values.set(key, value),
  };
}

function validStoredState(value: unknown): value is SyntheticState {
  if (!value || typeof value !== 'object') return false;
  const state = value as Partial<SyntheticState>;
  return state.version === 1 && Array.isArray(state.rides) && Boolean(state.driver) && Boolean(state.passenger);
}

function isRideCancellationAuditRecord(value: unknown): value is RideCancellationAuditRecord {
  if (!value || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  return typeof record.eventId === 'string' &&
    record.eventType === 'ride.cancelled' &&
    Number.isInteger(record.rideId) &&
    typeof record.rideCode === 'string' &&
    record.status === 'cancelled' &&
    typeof record.occurredAt === 'string' &&
    typeof record.actorUid === 'string';
}

function normalizeState(value: unknown): SyntheticState {
  if (!validStoredState(value)) return createInitialSyntheticState();
  const initial = createInitialSyntheticState();
  const rides = value.rides.filter((ride): ride is RideRecord =>
    Boolean(ride && typeof ride === 'object' && Number.isInteger((ride as RideRecord).id))
  );
  return {
    ...initial,
    ...value,
    rides,
    cancellationEvents: Array.isArray(value.cancellationEvents)
      ? value.cancellationEvents.filter(isRideCancellationAuditRecord)
      : [],
    nextRideId: Math.max(
      Number.isInteger(value.nextRideId) ? value.nextRideId : 1,
      ...rides.map((ride) => ride.id + 1)
    ),
    driver: { ...initial.driver, ...value.driver },
    passenger: { ...initial.passenger, ...value.passenger },
    documents: Array.isArray(value.documents) ? value.documents : [],
  };
}

function isDiagnosticObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isValidDiagnosticTimestamp(value: unknown): value is string {
  return typeof value === 'string' && Number.isFinite(Date.parse(value));
}

function emptyCancellationAuditEvidence(
  storageStatus: OfflineCancellationAuditStorageStatus
): OfflineCancellationAuditEvidenceSnapshot {
  return {
    storageStatus,
    persistedEventCount: null,
    invalidEventCount: null,
    duplicateEventCount: null,
    invalidCancelledRideCount: 0,
    cancelledRideCount: 0,
    rides: [],
  };
}

export function readOfflineCancellationAuditEvidence(
  suppliedStorage?: SyntheticStorage
): OfflineCancellationAuditEvidenceSnapshot {
  let storage = suppliedStorage;
  if (!storage) {
    try {
      if (typeof window === 'undefined') {
        return emptyCancellationAuditEvidence('unavailable');
      }
      storage = window.localStorage;
    } catch {
      return emptyCancellationAuditEvidence('unavailable');
    }
  }

  let savedState: string | null;
  try {
    savedState = storage.getItem(STORAGE_KEY);
  } catch {
    return emptyCancellationAuditEvidence('unavailable');
  }
  if (savedState === null) {
    return emptyCancellationAuditEvidence('missing');
  }

  let parsedState: unknown;
  try {
    parsedState = JSON.parse(savedState);
  } catch {
    return emptyCancellationAuditEvidence('invalid');
  }
  if (
    !isDiagnosticObject(parsedState) ||
    parsedState.version !== 1 ||
    !Array.isArray(parsedState.rides)
  ) {
    return emptyCancellationAuditEvidence('invalid');
  }

  const rawCancelledRides: Record<string, unknown>[] = [];
  for (const ride of parsedState.rides) {
    if (isDiagnosticObject(ride) && ride.status === 'cancelled') {
      rawCancelledRides.push(ride);
    }
  }
  const cancelledRides = rawCancelledRides.map((ride) => {
    const rideId = Number.isSafeInteger(ride.id) && Number(ride.id) > 0
      ? Number(ride.id)
      : null;
    const expectedRideCode = rideId === null
      ? null
      : `OFF-${String(rideId).padStart(5, '0')}`;
    const rideCode = ride.rideCode === expectedRideCode ? expectedRideCode : null;
    const cancelledAt = isValidDiagnosticTimestamp(ride.cancelledAt)
      ? ride.cancelledAt
      : null;
    return {
      rideId,
      rideCode,
      cancelledAt,
      invalid: rideId === null || rideCode === null || cancelledAt === null,
    };
  });
  const invalidCancelledRideCount = cancelledRides.filter((ride) => ride.invalid).length;
  const ridesById = new Map<number, typeof cancelledRides>();
  for (const ride of cancelledRides) {
    if (ride.rideId === null) continue;
    ridesById.set(ride.rideId, [...(ridesById.get(ride.rideId) ?? []), ride]);
  }

  if (!Object.prototype.hasOwnProperty.call(parsedState, 'cancellationEvents')) {
    return {
      ...emptyCancellationAuditEvidence('missing'),
      invalidCancelledRideCount,
      cancelledRideCount: cancelledRides.length,
      rides: cancelledRides.map((ride) => ({
        rideId: ride.rideId,
        rideCode: ride.rideCode,
        status: 'cancelled',
        cancelledAt: ride.cancelledAt,
        recordCount: 0,
        validRecordCount: 0,
        invalidRecordCount: 0,
        duplicateRecordCount: 0,
        verification: ride.invalid ? 'invalid' : 'missing',
        records: [],
      })),
    };
  }
  if (!Array.isArray(parsedState.cancellationEvents)) {
    return {
      ...emptyCancellationAuditEvidence('invalid'),
      invalidCancelledRideCount,
      cancelledRideCount: cancelledRides.length,
      rides: cancelledRides.map((ride) => ({
        rideId: ride.rideId,
        rideCode: ride.rideCode,
        status: 'cancelled',
        cancelledAt: ride.cancelledAt,
        recordCount: 0,
        validRecordCount: 0,
        invalidRecordCount: 0,
        duplicateRecordCount: 0,
        verification: 'invalid',
        records: [],
      })),
    };
  }

  const rawEvents = parsedState.cancellationEvents;
  const classifiedEvents = rawEvents.map((value) => {
    const record = isDiagnosticObject(value) ? value : null;
    const rideId = record && Number.isSafeInteger(record.rideId) && Number(record.rideId) > 0
      ? Number(record.rideId)
      : null;
    const eventId = record && typeof record.eventId === 'string'
      ? record.eventId
      : null;
    const matchingRides = rideId === null ? [] : ridesById.get(rideId) ?? [];
    const ride = matchingRides.length === 1 ? matchingRides[0] : null;
    const cancellationEvent = isRideCancellationAuditRecord(value) ? value : null;
    const isValidEvent = cancellationEvent !== null &&
      ride !== null &&
      !ride.invalid &&
      cancellationEvent.eventId === `cancellation-${cancellationEvent.rideId}` &&
      cancellationEvent.eventType === 'ride.cancelled' &&
      cancellationEvent.status === 'cancelled' &&
      cancellationEvent.rideCode === ride.rideCode &&
      cancellationEvent.occurredAt === ride.cancelledAt &&
      isValidDiagnosticTimestamp(cancellationEvent.occurredAt) &&
      cancellationEvent.actorUid === PASSENGER_UID;

    return {
      rideId,
      eventId,
      valid: isValidEvent,
      evidence: isValidEvent && cancellationEvent
        ? {
            eventId: cancellationEvent.eventId,
            eventType: cancellationEvent.eventType,
            rideId: cancellationEvent.rideId,
            rideCode: cancellationEvent.rideCode,
            status: cancellationEvent.status,
            occurredAt: cancellationEvent.occurredAt,
            actorRole: 'Synthetic passenger' as const,
          }
        : null,
    };
  });
  const duplicateEventIndexes = new Set<number>();
  for (const keyOf of [
    (event: (typeof classifiedEvents)[number]) =>
      event.rideId === null ? null : `ride:${event.rideId}`,
    (event: (typeof classifiedEvents)[number]) =>
      !event.eventId ? null : `event:${event.eventId}`,
  ]) {
    const seen = new Set<string>();
    classifiedEvents.forEach((event, index) => {
      const key = keyOf(event);
      if (key === null) return;
      if (seen.has(key)) {
        duplicateEventIndexes.add(index);
      } else {
        seen.add(key);
      }
    });
  }

  const evidenceRides = cancelledRides.map((ride) => {
    const related = classifiedEvents
      .map((event, index) => ({ event, index }))
      .filter(({ event }) => event.rideId === ride.rideId);
    const validRelated = related.filter(({ event }) => event.valid);
    const invalidRecordCount = related.length - validRelated.length;
    const duplicateRecordCount = related.filter(({ index }) =>
      duplicateEventIndexes.has(index)
    ).length;
    const hasDuplicateRide = ride.rideId !== null &&
      (ridesById.get(ride.rideId)?.length ?? 0) > 1;
    const verification: OfflineCancellationAuditVerification =
      ride.invalid || hasDuplicateRide || invalidRecordCount > 0
        ? 'invalid'
        : related.length === 0
          ? 'missing'
          : duplicateRecordCount > 0
            ? 'duplicate'
            : validRelated.length === 1
              ? 'verified'
              : 'invalid';

    return {
      rideId: ride.rideId,
      rideCode: ride.rideCode,
      status: 'cancelled' as const,
      cancelledAt: ride.cancelledAt,
      recordCount: related.length,
      validRecordCount: validRelated.length,
      invalidRecordCount,
      duplicateRecordCount,
      verification,
      records: validRelated.flatMap(({ event }) => event.evidence ? [event.evidence] : []),
    };
  });
  const invalidEventCount = classifiedEvents.filter((event) => !event.valid).length;
  const duplicateEventCount = duplicateEventIndexes.size;
  const storageStatus: OfflineCancellationAuditStorageStatus =
    invalidEventCount > 0 || invalidCancelledRideCount > 0
      ? 'invalid'
      : duplicateEventCount > 0
        ? 'duplicate'
        : 'available';

  return {
    storageStatus,
    persistedEventCount: rawEvents.length,
    invalidEventCount,
    duplicateEventCount,
    invalidCancelledRideCount,
    cancelledRideCount: cancelledRides.length,
    rides: evidenceRides,
  };
}

function makeDriverCompliance(driver: DriverRecord): DriverComplianceStatus {
  return {
    hasProfile: true,
    commercialInsuranceRequired: false,
    verificationApproved: true,
    backgroundCheckPassed: true,
    uploadedDocTypes: ['drivers_license', 'vehicle_registration', 'police_clearance', 'roadworthy_inspection', 'dashcam_emergency_kit'],
    missingDocTypes: [],
    requiredDocCount: 5,
    uploadedDocCount: 5,
    safetyChecklistDone: Boolean(driver.safetyChecklistDone),
    isReadyToDrive: Boolean(driver.safetyChecklistDone),
    missingRequirements: driver.safetyChecklistDone ? [] : ['Complete the synthetic driver safety checklist.'],
  };
}

function makePassengerCompliance(countryCode: string): PassengerComplianceStatus {
  const country = OFFLINE_SYNTHETIC_COUNTRIES.find((item) => item.code === countryCode);
  return {
    hasFullName: true,
    hasVerifiedPhone: true,
    uploadedDocTypes: [],
    missingDocTypes: [],
    requiredDocCount: 0,
    uploadedDocCount: 0,
    hasLinkedCard: false,
    cashAllowed: country?.cashAllowed ?? false,
    defaultPaymentMethod: null,
    isReadyToRide: true,
    missingRequirements: [],
  };
}

function activePassengerRide(state: SyntheticState): RideRecord | undefined {
  return state.rides.find(
    (ride) => ride.passengerUid === PASSENGER_UID &&
      ['requested', 'accepted', 'arriving', 'in_progress'].includes(ride.status)
  );
}

function syntheticDriverVehicles(driver: DriverRecord) {
  return OFFLINE_SYNTHETIC_CITIES.flatMap((city) =>
    OFFLINE_SYNTHETIC_CATEGORIES.map((category, index) => ({
      driverId: driver.id + city.id * 10 + index,
      driverUid: driver.uid,
      driverName: driver.fullName,
      driverRating: driver.rating,
      totalTrips: driver.totalTrips,
      isOnline: driver.isOnline && driver.countryCode === city.countryCode && driver.cityId === city.id,
      countryCode: city.countryCode,
      cityId: city.id,
      vehicleCategorySlug: category.slug,
      vehicleMake: 'Synthetic',
      vehicleModel: `${category.slug === 'xl' ? 'XL' : category.name.replace(/^Tarawa\s*/, '')} Test Vehicle`,
      vehicleYear: driver.vehicleYear || 2026,
      plateNumber: `SYNTH-${String(city.id).padStart(3, '0')}-${index + 1}`,
      capacity: category.capacity,
      imageUrl: null,
      documentType: null,
      documentTitle: null,
      documentFileName: null,
      documentStatus: null,
      hasVehicleDocument: false,
    }))
  );
}

export function createOfflineSyntheticApi(options: SyntheticApiOptions = {}): SyntheticApi {
  let storage = options.storage;
  let hasPersistentStorage = Boolean(storage);
  if (!storage) {
    try {
      if (typeof window === 'undefined') {
        storage = createMemoryStorage();
      } else {
        storage = window.localStorage;
        hasPersistentStorage = true;
      }
    } catch {
      storage = createMemoryStorage();
    }
  }
  const now = options.now || (() => new Date());
  let state: SyntheticState;
  try {
    const saved = storage.getItem(STORAGE_KEY);
    state = saved ? normalizeState(JSON.parse(saved)) : createInitialSyntheticState();
  } catch {
    state = createInitialSyntheticState();
  }

  const persist = (requirePersistentStorage = false): boolean => {
    if (!storage) return false;
    if (requirePersistentStorage && !hasPersistentStorage) return false;
    try {
      storage.setItem(STORAGE_KEY, JSON.stringify(state));
      return true;
    } catch {
      return false;
    }
  };
  const stamp = () => now().toISOString();

  async function handle(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
    const rawUrl = input instanceof Request ? input.url : String(input);
    const url = new URL(rawUrl, 'https://offline.synthetic.invalid');
    const method = (init.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
    let body: Record<string, unknown> = {};
    try {
      if (typeof init.body === 'string') body = JSON.parse(init.body) as Record<string, unknown>;
      else if (input instanceof Request && method !== 'GET') body = await input.clone().json();
    } catch {
      return errorResponse('Synthetic request body must be valid JSON.', 400);
    }

    const path = url.pathname;
    const requestTime = stamp();

    if (path === '/api/me' && method === 'GET') {
      return response({ user: state.passenger, driverProfile: state.driver, isOwner: false, authMethod: 'email' });
    }
    if ((path === '/api/me/preferences' || path === '/api/me/profile') && ['PATCH', 'POST'].includes(method)) {
      if (typeof body.fullName === 'string') state.passenger.fullName = body.fullName.trim().slice(0, 80);
      if (typeof body.phone === 'string') state.passenger.phone = body.phone.slice(0, 32);
      if (typeof body.countryCode === 'string') {
        const country = OFFLINE_SYNTHETIC_COUNTRIES.find((item) => item.code === body.countryCode);
        if (country) {
          state.passenger.countryCode = country.code;
          state.passenger.preferredCurrency = country.currencyCode;
          if (country.code === 'US' && state.passenger.phone.startsWith('+686')) {
            state.passenger.phone = '+18015550101';
          } else if (country.code === 'KI' && state.passenger.phone.startsWith('+1')) {
            state.passenger.phone = '+68670000000';
          }
        }
      }
      if (Number.isInteger(body.preferredCityId)) state.passenger.preferredCityId = Number(body.preferredCityId);
      if (typeof body.preferredLanguage === 'string') state.passenger.preferredLanguage = body.preferredLanguage;
      if (typeof body.avatarUrl === 'string') state.passenger.avatarUrl = body.avatarUrl.slice(0, 500);
      persist();
      return response({ user: state.passenger });
    }

    if (path === '/api/passenger/operating-area' && method === 'POST') {
      const countryCode = String(body.countryCode || '');
      const city = findSyntheticCity(countryCode, Number(body.cityId));
      const country = OFFLINE_SYNTHETIC_COUNTRIES.find((item) => item.code === countryCode);
      if (!city || !country) return errorResponse('Select an available synthetic operating area.', 422);
      state.passenger.countryCode = country.code;
      state.passenger.preferredCityId = city.id;
      state.passenger.preferredCurrency = country.currencyCode;
      if (country.code === 'US' && state.passenger.phone.startsWith('+686')) state.passenger.phone = '+18015550101';
      if (country.code === 'KI' && state.passenger.phone.startsWith('+1')) state.passenger.phone = '+68670000000';
      persist();
      return response({ country, city });
    }
    if (path === '/api/development/operating-area' && method === 'POST') {
      const countryCode = String(body.countryCode || '');
      const city = findSyntheticCity(countryCode, Number(body.cityId));
      const country = OFFLINE_SYNTHETIC_COUNTRIES.find((item) => item.code === countryCode);
      if (!city || !country) return errorResponse('Select an available synthetic operating area.', 422);
      const location = resolveSyntheticGps(city, 'driver');
      state.passenger.countryCode = country.code;
      state.passenger.preferredCityId = city.id;
      state.passenger.preferredCurrency = country.currencyCode;
      state.driver = {
        ...state.driver,
        countryCode: country.code,
        cityId: city.id,
        isOnline: false,
        currentLat: location.lat,
        currentLng: location.lng,
      };
      persist();
      return response({ enabled: true, country, city, cities: OFFLINE_SYNTHETIC_CITIES.filter((item) => item.countryCode === country.code) });
    }

    if (path === '/api/passenger/readiness' && method === 'GET') {
      return response({ paymentMethods: [], compliance: makePassengerCompliance(state.passenger.countryCode) });
    }
    if (path === '/api/payments/config' && method === 'GET') {
      return response({ developmentLedgerAvailable: false, cardPaymentsAvailable: false, syntheticOnly: true });
    }
    if (path === '/api/passenger/payment-methods' && method === 'GET') return response({ paymentMethods: [] });
    if (path === '/api/passenger/rewards' && method === 'GET') {
      const completed = state.rides.filter((ride) => ride.passengerUid === PASSENGER_UID && ride.status === 'completed');
      const lifetimeEarned = completed.reduce((total, ride) => total + (ride.pointsEarned || 0), 0);
      return response({
        balance: lifetimeEarned,
        lifetimeEarned,
        tier: 'Island Bronze',
        nextTier: 'Lagoon Silver',
        pointsToNextTier: Math.max(0, 500 - lifetimeEarned),
        multiplier: 1,
        usdValue: lifetimeEarned / 100,
        transactions: [],
      });
    }
    if (path === '/api/passenger/available-drivers' && method === 'GET') {
      const driver = state.driver;
      const online = driver.isOnline &&
        driver.countryCode === state.passenger.countryCode &&
        driver.cityId === state.passenger.preferredCityId;
      return response({
        onlineDrivers: online ? [driver] : [],
        driverVehicles: syntheticDriverVehicles(driver),
      });
    }
    if (path === '/api/passenger/rides' && method === 'GET') {
      const rides = state.rides.filter((ride) => ride.passengerUid === PASSENGER_UID);
      const rideIds = new Set(rides.map((ride) => ride.id));
      return response({
        rides,
        cancellationEvents: state.cancellationEvents.filter((event) => rideIds.has(event.rideId)),
      });
    }

    if (path === '/api/driver/workspace' && method === 'GET') {
      const requestedCountry = url.searchParams.get('countryCode');
      const requestedCity = Number(url.searchParams.get('cityId'));
      if (!state.driver.isOnline && !activePassengerRide(state) && requestedCountry && findSyntheticCity(requestedCountry, requestedCity)) {
        const city = findSyntheticCity(requestedCountry, requestedCity)!;
        const location = resolveSyntheticGps(city, 'driver');
        state.driver = {
          ...state.driver,
          countryCode: requestedCountry,
          cityId: requestedCity,
          currentLat: location.lat,
          currentLng: location.lng,
        };
      }
      const driverCity = findSyntheticCity(state.driver.countryCode, state.driver.cityId);
      const myTrips = state.rides.filter((ride) => ride.driverUid === DRIVER_UID);
      const myTripIds = new Set(myTrips.map((ride) => ride.id));
      const cancellationEvents = state.cancellationEvents.filter((event) => myTripIds.has(event.rideId));
      const openRequests = state.driver.isOnline
        ? state.rides.filter((ride) => ride.status === 'requested' && ride.countryCode === state.driver.countryCode && ride.cityId === state.driver.cityId)
          .map((ride) => ({
            ...ride,
            distanceFromDriverKm: haversineKm(state.driver.currentLat, state.driver.currentLng, ride.pickupLat, ride.pickupLng),
          }))
        : [];
      persist();
      return response({
        driver: state.driver,
        openRequests,
        myTrips,
        cancellationEvents,
        myPayouts: [],
        documents: state.documents,
        compliance: makeDriverCompliance(state.driver),
        city: driverCity,
      });
    }
    if (path === '/api/driver/profile' && method === 'GET') {
      const driverCity = findSyntheticCity(state.driver.countryCode, state.driver.cityId);
      const residentialCity = findSyntheticCity(state.passenger.countryCode, Number(state.passenger.preferredCityId));
      const driverCountry = OFFLINE_SYNTHETIC_COUNTRIES.find((item) => item.code === state.driver.countryCode);
      const country = OFFLINE_SYNTHETIC_COUNTRIES.find((item) => item.code === state.passenger.countryCode);
      return response({
        driver: state.driver,
        user: {
          email: state.passenger.email,
          phone: state.passenger.phone,
          preferredLanguage: state.passenger.preferredLanguage,
          avatarUrl: state.passenger.avatarUrl,
          countryCode: state.passenger.countryCode,
        },
        residential: { countryCode: state.passenger.countryCode, city: residentialCity || null },
        country: driverCountry ? { name: driverCountry.name, code: driverCountry.code } : null,
        city: driverCity ? { id: driverCity.id, name: driverCity.name } : null,
        passengerCapacity: state.driver.passengerCapacity || 4,
        compliance: { verificationApproved: true, backgroundCheckPassed: true, missingDocTypes: [] },
        readiness: {
          profileCompleted: true,
          identityVerified: true,
          licenseVerified: true,
          vehicleApproved: true,
          requiredDocumentsApproved: true,
          safetyChecklistCompleted: Boolean(state.driver.safetyChecklistDone),
          operatingAreaAssigned: Boolean(driverCity),
          gpsPermissionGranted: false,
          gpsInsideAssignedArea: Boolean(driverCity && isSyntheticLocationInArea(state.driver.countryCode, state.driver.cityId, state.driver.currentLat, state.driver.currentLng)),
          eligibleToGoOnline: Boolean(state.driver.safetyChecklistDone && driverCity),
          missingRequirements: [],
        },
        gps: {
          permissionGranted: false,
          coordinates: driverCity ? { lat: state.driver.currentLat, lng: state.driver.currentLng } : null,
          lastUpdatedAt: state.driver.lastLocationAt || null,
          insideAssignedArea: Boolean(driverCity && isSyntheticLocationInArea(state.driver.countryCode, state.driver.cityId, state.driver.currentLat, state.driver.currentLng)),
          synthetic: true,
        },
        documents: state.documents,
        utahTestArea: { cities: OFFLINE_SYNTHETIC_CITIES.filter((city) => city.countryCode === 'US') },
      });
    }
    if (path === '/api/driver/profile' && method === 'PATCH') {
      const updates: Partial<DriverRecord> = {};
      const textFields: Array<keyof DriverRecord> = [
        'fullName', 'phone', 'vehicleCategorySlug', 'vehicleMake', 'vehicleModel',
        'vehicleColor', 'plateNumber', 'licenseNumber', 'insurancePolicy', 'avatarUrl',
      ];
      for (const field of textFields) {
        if (typeof body[field] === 'string') (updates as Record<string, unknown>)[field] = String(body[field]).slice(0, 120);
      }
      if (Number.isInteger(body.vehicleYear)) updates.vehicleYear = Number(body.vehicleYear);
      if (typeof body.preferredLanguage === 'string') state.passenger.preferredLanguage = body.preferredLanguage;
      state.driver = { ...state.driver, ...updates };
      persist();
      return response({ driver: state.driver, requiresReverification: false });
    }
    if (path === '/api/driver/register' && method === 'POST') {
      const countryCode = String(body.countryCode || state.driver.countryCode);
      const cityId = Number(body.cityId || state.driver.cityId);
      if (!findSyntheticCity(countryCode, cityId)) return errorResponse('Choose a supported synthetic service area.', 422);
      const previousDriver = state.driver;
      state.driver = {
        ...previousDriver,
        fullName: String(body.fullName || state.driver.fullName),
        phone: String(body.phone || state.driver.phone),
        countryCode,
        cityId,
        vehicleCategorySlug: String(body.vehicleCategorySlug || state.driver.vehicleCategorySlug),
        vehicleMake: String(body.vehicleMake || state.driver.vehicleMake),
        vehicleModel: String(body.vehicleModel || state.driver.vehicleModel),
        vehicleYear: Number(body.vehicleYear || state.driver.vehicleYear),
        plateNumber: String(body.plateNumber || state.driver.plateNumber),
        licenseNumber: String(body.licenseNumber || state.driver.licenseNumber),
        verificationStatus: 'approved',
        backgroundCheckStatus: 'passed',
        isOnline: false,
      };
      if (!persist()) {
        state.driver = previousDriver;
        return errorResponse('Registration was not saved to local synthetic storage. Please retry.', 503);
      }
      return response({ driver: state.driver, compliance: makeDriverCompliance(state.driver) });
    }
    if (path === '/api/driver/safety-ack' && method === 'POST') {
      const previousDriver = state.driver;
      const safetyChecklistDone = body.safetyChecklistDone === true;
      state.driver = {
        ...previousDriver,
        safetyChecklistDone,
        safetyRulesAcceptedAt: safetyChecklistDone ? requestTime : null,
      };
      if (!persist()) {
        state.driver = previousDriver;
        return errorResponse('Safety acknowledgement was not saved to local synthetic storage. Please retry.', 503);
      }
      return response({ driver: state.driver, compliance: makeDriverCompliance(state.driver) });
    }
    if (path === '/api/driver/availability' && method === 'PATCH') {
      const targetOnline = body.isOnline === true;
      const lat = Number(body.lat ?? state.driver.currentLat);
      const lng = Number(body.lng ?? state.driver.currentLng);
      if (targetOnline && (!state.driver.safetyChecklistDone || state.driver.verificationStatus !== 'approved' || state.driver.backgroundCheckStatus !== 'passed')) {
        return errorResponse('Synthetic driver is not eligible to go online.', 403);
      }
      if (targetOnline && !isSyntheticLocationInArea(state.driver.countryCode, state.driver.cityId, lat, lng)) {
        return errorResponse('Synthetic driver GPS is outside the assigned service area.', 422);
      }
      const previousDriver = state.driver;
      state.driver = {
        ...previousDriver,
        isOnline: targetOnline,
        currentLat: lat,
        currentLng: lng,
        heading: Number(body.heading ?? state.driver.heading ?? 0),
        lastLocationAt: targetOnline ? requestTime : state.driver.lastLocationAt,
        lastAvailabilityAt: requestTime,
      };
      if (!persist()) {
        state.driver = previousDriver;
        return errorResponse('Availability was not saved to local synthetic storage. Please retry.', 503);
      }
      return response({ driver: state.driver, compliance: makeDriverCompliance(state.driver) });
    }
    if (path === '/api/driver/location' && method === 'POST') {
      const lat = Number(body.lat);
      const lng = Number(body.lng);
      if (!isSyntheticLocationInArea(state.driver.countryCode, state.driver.cityId, lat, lng)) {
        return errorResponse('Synthetic driver GPS is outside the assigned service area.', 422);
      }
      const previousDriver = state.driver;
      state.driver = {
        ...previousDriver,
        currentLat: lat,
        currentLng: lng,
        heading: Number(body.heading ?? 0),
        lastLocationAt: requestTime,
      };
      if (!persist()) {
        state.driver = previousDriver;
        return errorResponse('Location was not saved to local synthetic storage. Please retry.', 503);
      }
      return response({ driver: state.driver });
    }

    if (path === '/api/rides' && method === 'POST') {
      if (activePassengerRide(state)) return errorResponse('Finish or cancel the active synthetic ride first.', 409);
      if (body.adultAccompaniedConfirmed !== true) return errorResponse('Confirm the passenger safety requirement before requesting a ride.', 403);
      const countryCode = String(body.countryCode || '');
      const cityId = Number(body.cityId);
      const city = findSyntheticCity(countryCode, cityId);
      const country = OFFLINE_SYNTHETIC_COUNTRIES.find((item) => item.code === countryCode);
      const category = OFFLINE_SYNTHETIC_CATEGORIES.find((item) => item.slug === body.vehicleCategorySlug);
      const pickupLat = Number(body.pickupLat);
      const pickupLng = Number(body.pickupLng);
      const dropoffLat = Number(body.dropoffLat);
      const dropoffLng = Number(body.dropoffLng);
      if (!city || !country || !category) return errorResponse('Choose a supported synthetic city and vehicle category.', 422);
      if (
        !isSyntheticLocationInArea(countryCode, cityId, pickupLat, pickupLng) ||
        !isSyntheticLocationInArea(countryCode, cityId, dropoffLat, dropoffLng)
      ) return errorResponse('Pickup and destination must remain inside the selected synthetic service area.', 422);
      const distanceKm = Number(body.distanceKm);
      const durationMin = Number(body.durationMin);
      if (!Number.isFinite(distanceKm) || distanceKm <= 0 || !Number.isFinite(durationMin) || durationMin <= 0) {
        return errorResponse('Ride distance and duration must be positive numbers.', 422);
      }
      const fare = calculateFareBreakdown({
        distanceKm,
        durationMin,
        rule: {
          baseFareUsd: category.baseFareUsd,
          perKmUsd: category.perKmUsd,
          perMinUsd: category.perMinUsd,
          bookingFeeUsd: category.bookingFeeUsd,
          serviceFeePct: category.serviceFeePct,
          commissionPct: category.commissionPct,
          minFareUsd: 1.95,
          surgeMultiplier: city.surgeMultiplier,
        },
        paymentMethod: 'Synthetic Test Payment',
        tipUsd: Number(body.tipUsd || 0),
      });
      const id = state.nextRideId++;
      const rideCode = `OFF-${String(id).padStart(5, '0')}`;
      const ride: RideRecord = {
        id,
        rideCode,
        passengerUid: PASSENGER_UID,
        passengerName: state.passenger.fullName,
        driverUid: null,
        driverName: null,
        countryCode,
        cityId,
        serviceType: String(body.serviceType || 'ride'),
        vehicleCategorySlug: category.slug,
        status: 'requested',
        pickupAddress: String(body.pickupAddress || `${city.name} Central`),
        pickupLat,
        pickupLng,
        dropoffAddress: String(body.dropoffAddress || 'Synthetic destination'),
        dropoffLat,
        dropoffLng,
        distanceKm: fare.distanceKm,
        durationMin: fare.durationMin,
        scheduledFor: typeof body.scheduledFor === 'string' ? body.scheduledFor : null,
        currencyCode: country.currencyCode,
        exchangeRate: country.exchangeRateToUsd,
        grossFareUsd: fare.grossFareUsd,
        bookingFeeUsd: fare.bookingFeeUsd,
        serviceFeeUsd: fare.serviceFeeUsd,
        tipUsd: Math.max(0, Number(body.tipUsd || 0)),
        promoCode: '',
        promoDiscountUsd: 0,
        pointsRedeemed: 0,
        rewardDiscountUsd: 0,
        pointsEarned: 0,
        paymentProcessingFeeUsd: fare.paymentProcessingFeeUsd,
        commissionPct: fare.commissionPct,
        commissionAmountUsd: fare.commissionAmountUsd,
        driverEarningsUsd: fare.driverEarningsUsd,
        netCompanyProfitUsd: fare.netCompanyProfitUsd,
        paymentMethod: 'Synthetic Test Payment',
        paymentStatus: 'simulated',
        shareToken: `synthetic-${rideCode.toLowerCase()}`,
        pickupPin: String(PICKUP_PIN_BASE + id).slice(-4),
        pinVerifiedAt: null,
        driverRating: null,
        reviewText: '',
        createdAt: requestTime,
        completedAt: null,
        cancelledAt: null,
        driverLat: null,
        driverLng: null,
        driverHeading: null,
        driverVehicle: null,
        driverPlate: null,
      };
      const previousRides = state.rides;
      state.rides = [ride, ...previousRides];
      if (!persist()) {
        state.rides = previousRides;
        state.nextRideId = id;
        return errorResponse('Booking was not saved to local synthetic storage. Please retry.', 503);
      }
      return response({
        ride,
        paymentReceipt: {
          transactionRef: `SIM-${rideCode}`,
          paymentMethod: 'Synthetic Test Payment',
          totalPaidUsd: 0,
          driverEarningsUsd: ride.driverEarningsUsd,
          paidAt: requestTime,
          rideCode,
          simulated: true,
        },
      }, 201);
    }

    const rideRoute = path.match(/^\/api\/(?:driver\/rides|rides)\/(\d+)(?:\/(accept|decline|status|cancel|rate|messages))?$/);
    if (rideRoute) {
      const rideId = Number(rideRoute[1]);
      const action = rideRoute[2] || '';
      const rideIndex = state.rides.findIndex((item) => item.id === rideId);
      if (rideIndex < 0) return errorResponse('Synthetic ride was not found.', 404);
      const currentRide = state.rides[rideIndex];

      if (action === 'messages' && method === 'GET') return response({ messages: [] });
      if (action === 'accept' && method === 'POST') {
        if (!state.driver.isOnline) return errorResponse('Set the synthetic driver online before accepting rides.', 409);
        if (currentRide.status !== 'requested') return errorResponse('This synthetic request is no longer available.', 409);
        if (currentRide.countryCode !== state.driver.countryCode || currentRide.cityId !== state.driver.cityId) {
          return errorResponse('This request is outside the synthetic driver service area.', 409);
        }
        const assigned: RideRecord = {
          ...currentRide,
          status: 'accepted',
          driverUid: DRIVER_UID,
          driverName: state.driver.fullName,
          driverLat: state.driver.currentLat,
          driverLng: state.driver.currentLng,
          driverHeading: state.driver.heading,
          driverVehicle: `${state.driver.vehicleMake} ${state.driver.vehicleModel}`,
          driverPlate: state.driver.plateNumber,
        };
        state.rides[rideIndex] = assigned;
        if (!persist()) {
          state.rides[rideIndex] = currentRide;
          return errorResponse('Acceptance was not saved to local synthetic storage. Please retry.', 503);
        }
        return response({ ride: assigned, driver: state.driver, settlement: null });
      }
      if (action === 'decline' && method === 'POST') {
        if (!state.driver.isOnline || currentRide.status !== 'requested') {
          return errorResponse('Only an online synthetic driver can decline a pending request.', 409);
        }
        const result = advanceSyntheticRide(currentRide, 'declined', requestTime);
        if ('error' in result) return errorResponse(result.error, 409);
        state.rides[rideIndex] = result.ride;
        if (!persist()) {
          state.rides[rideIndex] = currentRide;
          return errorResponse('Decline was not saved to local synthetic storage. Please retry.', 503);
        }
        return response({ ride: result.ride });
      }
      if (action === 'status' && method === 'POST') {
        const nextStatus = String(body.status || '') as 'arriving' | 'in_progress' | 'completed';
        if (!['arriving', 'in_progress', 'completed'].includes(nextStatus)) {
          return errorResponse('Unsupported synthetic ride status.', 422);
        }
        if (currentRide.driverUid !== DRIVER_UID) return errorResponse('This ride is not assigned to the synthetic driver.', 409);
        const result = advanceSyntheticRide(currentRide, nextStatus, requestTime, String(body.pickupPin || ''));
        if ('error' in result) return errorResponse(result.error, 409);
        state.rides[rideIndex] = result.ride;
        if (nextStatus === 'completed') {
          const previousDriver = state.driver;
          result.ride.pointsEarned = Math.max(10, Math.round(result.ride.grossFareUsd * 10));
          state.driver = {
            ...previousDriver,
            totalTrips: previousDriver.totalTrips + 1,
            isOnline: false,
            lastAvailabilityAt: requestTime,
          };
          if (!persist()) {
            state.rides[rideIndex] = currentRide;
            state.driver = previousDriver;
            return errorResponse('Completion was not saved to local synthetic storage. Please retry.', 503);
          }
        } else if (!persist()) {
          state.rides[rideIndex] = currentRide;
          return errorResponse('Ride status was not saved to local synthetic storage. Please retry.', 503);
        }
        return response({ ride: result.ride, driver: state.driver });
      }
      if (action === 'cancel' && method === 'POST') {
        if (currentRide.passengerUid !== PASSENGER_UID) return errorResponse('This ride does not belong to the synthetic passenger.', 403);
        const result = advanceSyntheticRide(currentRide, 'cancelled', requestTime);
        if ('error' in result) return errorResponse(result.error, 409);
        const eventId = `cancellation-${currentRide.id}`;
        if (state.cancellationEvents.some((event) => event.rideId === currentRide.id || event.eventId === eventId)) {
          return errorResponse('This synthetic ride already has a cancellation audit record.', 409);
        }
        const cancellationEvent: RideCancellationAuditRecord = {
          eventId,
          eventType: 'ride.cancelled',
          rideId: currentRide.id,
          rideCode: currentRide.rideCode,
          status: 'cancelled',
          occurredAt: requestTime,
          actorUid: currentRide.passengerUid,
        };
        const previousEvents = state.cancellationEvents;
        state.rides[rideIndex] = result.ride;
        state.cancellationEvents = [...previousEvents, cancellationEvent];
        if (!persist(true)) {
          state.rides[rideIndex] = currentRide;
          state.cancellationEvents = previousEvents;
          return errorResponse('Cancellation was not saved to local synthetic storage. Please retry.', 503);
        }
        return response({ ride: result.ride, cancellationEvent });
      }
      if (action === 'rate' && method === 'POST') {
        if (currentRide.status !== 'completed') return errorResponse('Only completed synthetic rides can be rated.', 409);
        const rating = Number(body.rating);
        if (!Number.isInteger(rating) || rating < 1 || rating > 5) return errorResponse('Rating must be between 1 and 5.', 422);
        const rated = { ...currentRide, driverRating: rating, reviewText: String(body.reviewText || '').slice(0, 500) };
        state.rides[rideIndex] = rated;
        persist();
        return response({ ride: rated });
      }
    }

    if (path === '/api/driver/payouts' && ['GET', 'POST'].includes(method)) {
      return method === 'GET'
        ? response({ payouts: [], availableBalanceUsd: 0, syntheticOnly: true })
        : errorResponse('Synthetic earnings are not payable and cannot be withdrawn.', 403);
    }
    if (path === '/api/driver/documents' && method === 'GET') return response({ documents: state.documents });
    if (path === '/api/driver/documents' && method === 'POST') {
      return errorResponse('Document verification is not simulated. No document was stored.', 403);
    }

    return errorResponse(`No offline synthetic handler exists for ${method} ${path}.`, 404);
  }

  return { handle, getState: () => state };
}