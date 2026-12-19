import { isInsideOperatingArea, OperatingArea } from './operatingArea.ts';

export const DRIVER_LOCATION_TIMEOUT_MS = 90_000;

export function isStaleAvailabilityUpdate(
  incomingAt: string | null | undefined,
  currentAt: string | null | undefined
): boolean {
  if (!currentAt) return false;
  const currentTimestamp = Date.parse(currentAt);
  if (!Number.isFinite(currentTimestamp)) return false;
  if (!incomingAt) return true;
  const incomingTimestamp = Date.parse(incomingAt);
  return !Number.isFinite(incomingTimestamp) || incomingTimestamp < currentTimestamp;
}

export interface DriverAvailabilityEligibility {
  isOnline: boolean;
  verificationStatus: string;
  backgroundCheckStatus: string;
  lastLocationAt: Date | null | undefined;
}

export function isSameOperatingArea(
  first: { countryCode: string; cityId: number },
  second: { countryCode: string; cityId: number }
): boolean {
  return first.countryCode === second.countryCode && first.cityId === second.cityId;
}

export function isLocationFresh(
  lastLocationAt: Date | null | undefined,
  now = Date.now()
): boolean {
  if (!lastLocationAt || !Number.isFinite(lastLocationAt.getTime())) return false;
  const ageMs = now - lastLocationAt.getTime();
  return ageMs >= 0 && ageMs < DRIVER_LOCATION_TIMEOUT_MS;
}

export function canDriverGoOnline(
  verificationStatus: string,
  backgroundCheckStatus: string,
  complianceReady: boolean
): boolean {
  return (
    verificationStatus === 'approved' &&
    backgroundCheckStatus === 'passed' &&
    complianceReady
  );
}

export function canDriverGoOnlineInArea(
  driver: Pick<DriverAvailabilityEligibility, 'verificationStatus' | 'backgroundCheckStatus'>,
  complianceReady: boolean,
  area: OperatingArea | null | undefined,
  location: { lat: unknown; lng: unknown }
): boolean {
  const { lat, lng } = location;
  return Boolean(
    canDriverGoOnline(driver.verificationStatus, driver.backgroundCheckStatus, complianceReady) &&
      area &&
      typeof lat === 'number' &&
      typeof lng === 'number' &&
      isValidDriverLocation(lat, lng) &&
      isInsideOperatingArea(lat, lng, area)
  );
}

export function canDriverReceiveNewRides(
  driver: DriverAvailabilityEligibility,
  complianceReady: boolean,
  hasActiveRide: boolean,
  now = Date.now()
): boolean {
  return (
    driver.isOnline &&
    canDriverGoOnline(
      driver.verificationStatus,
      driver.backgroundCheckStatus,
      complianceReady
    ) &&
    !hasActiveRide &&
    isLocationFresh(driver.lastLocationAt, now)
  );
}

export function isValidDriverLocation(lat: unknown, lng: unknown): boolean {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}
