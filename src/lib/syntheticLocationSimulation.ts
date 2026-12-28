export interface SyntheticDriverCoordinates {
  lat: number;
  lng: number;
  heading: number;
}

export interface SyntheticLocationSeed {
  lat: number;
  lng: number;
}

export function resolveSyntheticHeartbeatLocation(
  hasActiveTrip: boolean,
  currentLocation: SyntheticDriverCoordinates | null,
  configuredLocation: SyntheticLocationSeed
): SyntheticDriverCoordinates {
  if (hasActiveTrip && currentLocation) return currentLocation;
  return { ...configuredLocation, heading: 0 };
}
