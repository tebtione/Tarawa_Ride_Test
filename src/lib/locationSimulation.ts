import { isValidDriverLocation } from './driverAvailability.ts';

export const LOCATION_SIMULATION_PRESETS = {
  bairiki: { label: 'Bairiki, South Tarawa', lat: 1.3291, lng: 172.979 },
  betio: { label: 'Betio, South Tarawa', lat: 1.3578, lng: 172.9211 },
  bikenibeu: { label: 'Bikenibeu, South Tarawa', lat: 1.3679, lng: 173.1242 },
} as const;

export type LocationSimulationPlace = keyof typeof LOCATION_SIMULATION_PRESETS | 'actual' | 'custom';

export interface LocationSimulationSettings {
  enabled: boolean;
  place: LocationSimulationPlace;
  customLat: string;
  customLng: string;
}

export const DEFAULT_LOCATION_SIMULATION_SETTINGS: LocationSimulationSettings = {
  enabled: false,
  place: 'bairiki',
  customLat: '',
  customLng: '',
};

export function resolveSimulatedLocation(
  settings: LocationSimulationSettings
): { lat: number; lng: number } | null {
  if (settings.place === 'actual') return null;
  const coordinates =
    settings.place === 'custom'
      ? settings.customLat.trim() && settings.customLng.trim()
        ? { lat: Number(settings.customLat), lng: Number(settings.customLng) }
        : null
      : LOCATION_SIMULATION_PRESETS[settings.place];
  return coordinates && isValidDriverLocation(coordinates.lat, coordinates.lng) ? coordinates : null;
}

export function isSimulatedLocationSelected(settings: LocationSimulationSettings): boolean {
  return settings.enabled && settings.place !== 'actual';
}

export function isDevelopmentLocationSimulationAllowed(
  nodeEnv: string | undefined,
  enabled: string | undefined
): boolean {
  return nodeEnv === 'development' && enabled === 'true';
}
