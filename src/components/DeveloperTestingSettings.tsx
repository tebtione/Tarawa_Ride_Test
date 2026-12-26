import React, { useEffect, useState } from 'react';
import { AlertTriangle, MapPin } from 'lucide-react';
import {
  isSimulatedLocationSelected,
  LocationSimulationSettings,
  LOCATION_SIMULATION_PRESETS,
  resolveSimulatedLocation,
} from '../lib/locationSimulation.ts';
import { CityConfig } from '../types/domain.ts';

const OFFLINE_SYNTHETIC = import.meta.env.VITE_TARAWA_OFFLINE_SYNTHETIC === 'true';

export function DeveloperTestingSettings({
  title = 'Developer Testing Settings',
  available,
  utahAreaAvailable,
  actualGpsRequired,
  activeCountryCode,
  cities,
  selectedCityId,
  areaError,
  onSelectTestArea,
  settings,
  onChange,
}: {
  title?: string;
  available: boolean;
  utahAreaAvailable: boolean;
  actualGpsRequired: boolean;
  activeCountryCode: string;
  cities: CityConfig[];
  selectedCityId: number;
  areaError: string | null;
  onSelectTestArea: (cityId: number) => void;
  settings: LocationSimulationSettings;
  onChange: (settings: LocationSimulationSettings) => void;
}) {
  const [actualCoordinates, setActualCoordinates] = useState<{ lat: number; lng: number } | null>(null);
  const [actualLocationMessage, setActualLocationMessage] = useState('');

  useEffect(() => {
    if (OFFLINE_SYNTHETIC) {
      setActualCoordinates(null);
      setActualLocationMessage('Synthetic GPS is active. Device location is disabled.');
      return;
    }
    if (
      (!available && !utahAreaAvailable) ||
      (!actualGpsRequired && settings.place !== 'actual')
    ) {
      setActualCoordinates(null);
      setActualLocationMessage('');
    }
  }, [available, utahAreaAvailable, actualGpsRequired, settings.place]);

  const requestActualGps = () => {
    if (OFFLINE_SYNTHETIC) return;
    if (!navigator.geolocation) {
      setActualCoordinates(null);
      setActualLocationMessage('Device GPS is unavailable.');
      return;
    }
    setActualLocationMessage('Reading device GPS...');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setActualCoordinates({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        });
        setActualLocationMessage('');
      },
      () => {
        setActualCoordinates(null);
        setActualLocationMessage('Device GPS permission is unavailable.');
      },
      { enableHighAccuracy: false, maximumAge: 15_000, timeout: 8_000 }
    );
  };

  if (!available && !utahAreaAvailable) return null;

  const active = available && !actualGpsRequired && isSimulatedLocationSelected(settings);
  const coordinates = active ? resolveSimulatedLocation(settings) : null;

  return (
    <details className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-3 text-slate-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-50">
      <summary className="cursor-pointer text-sm font-bold">{title}</summary>
      <div className="mt-3 space-y-3">
        {utahAreaAvailable && (
          <div className="space-y-2 rounded-lg border border-teal-300 bg-teal-50 p-3 dark:border-teal-800 dark:bg-teal-950/30">
            <label className="block text-xs font-semibold">
              Utah development operating area
              <select
                value={selectedCityId}
                onChange={(event) => {
                  const cityId = Number(event.target.value);
                  if (cityId > 0) onSelectTestArea(cityId);
                }}
                className="mt-1 min-h-10 w-full rounded-lg border border-teal-300 bg-white px-3 text-sm dark:border-teal-800 dark:bg-slate-900"
              >
                <option value={0}>Select a Utah test area</option>
                {cities.map((city) => (
                  <option key={city.id} value={city.id}>{city.name}</option>
                ))}
              </select>
            </label>
            <p className="text-xs">
              Active area: {activeCountryCode === 'US'
                ? cities.find((city) => city.id === selectedCityId)?.name || 'Utah'
                : 'Kiribati'}
            </p>
            <p className="text-xs">Use a deliberate GPS check. The server validates current coordinates against this assigned operating area.</p>
            {areaError && <p role="alert" className="text-xs font-semibold text-red-700 dark:text-red-300">{areaError}</p>}
          </div>
        )}
        {actualGpsRequired && (
          <p className="rounded-lg border border-teal-300 bg-teal-50 p-2 text-xs font-semibold text-teal-950 dark:border-teal-800 dark:bg-teal-950/30 dark:text-teal-100">
            Utah test mode always uses actual device GPS. Saved Kiribati simulation settings are ignored.
          </p>
        )}
        {available && !actualGpsRequired && (
          <>
            <label className="flex min-h-10 items-center gap-2 text-sm font-semibold">
              <input
                type="checkbox"
                checked={settings.enabled}
                disabled={settings.place === 'actual'}
                onChange={(event) => onChange({ ...settings, enabled: event.target.checked })}
                className="accent-amber-600"
              />
              Enable GPS simulation
            </label>
            <label className="block text-xs font-semibold">
              Location source
              <select
                value={settings.place}
                onChange={(event) => {
                  const place = event.target.value as LocationSimulationSettings['place'];
                  onChange({ ...settings, place, ...(place === 'actual' ? { enabled: false } : {}) });
                }}
                className="mt-1 min-h-10 w-full rounded-lg border border-amber-300 bg-white px-3 text-sm dark:border-amber-800 dark:bg-slate-900"
              >
                <option value="actual">Actual GPS location</option>
                {Object.entries(LOCATION_SIMULATION_PRESETS).map(([key, place]) => (
                  <option key={key} value={key}>{place.label}</option>
                ))}
                <option value="custom">Custom latitude and longitude</option>
              </select>
            </label>
            {settings.place === 'custom' && (
              <div className="grid grid-cols-2 gap-2">
                <label className="text-xs font-semibold">
                  Latitude
                  <input
                    type="number"
                    step="any"
                    value={settings.customLat}
                    onChange={(event) => onChange({ ...settings, customLat: event.target.value })}
                    className="mt-1 min-h-10 w-full rounded-lg border border-amber-300 bg-white px-3 text-sm dark:border-amber-800 dark:bg-slate-900"
                  />
                </label>
                <label className="text-xs font-semibold">
                  Longitude
                  <input
                    type="number"
                    step="any"
                    value={settings.customLng}
                    onChange={(event) => onChange({ ...settings, customLng: event.target.value })}
                    className="mt-1 min-h-10 w-full rounded-lg border border-amber-300 bg-white px-3 text-sm dark:border-amber-800 dark:bg-slate-900"
                  />
                </label>
              </div>
            )}
            {active && (
              <div role="alert" className="flex items-start gap-2 rounded-lg bg-amber-200/70 p-2 text-xs font-bold text-amber-950 dark:bg-amber-900/60 dark:text-amber-100">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                GPS SIMULATION ACTIVE — test coordinates are being used. Existing operating-area and account checks still apply.
              </div>
            )}
          </>
        )}
        <div className="flex items-center gap-2 text-xs">
          <MapPin className="h-4 w-4 shrink-0" />
          {actualGpsRequired
            ? actualCoordinates
              ? `Actual GPS coordinates: ${actualCoordinates.lat.toFixed(5)}, ${actualCoordinates.lng.toFixed(5)}`
              : actualLocationMessage || 'Using the device GPS location.'
            : active
            ? coordinates
              ? `Simulated coordinates: ${coordinates.lat.toFixed(5)}, ${coordinates.lng.toFixed(5)}`
              : 'Enter valid latitude and longitude coordinates.'
            : settings.place === 'actual'
              ? actualCoordinates
                ? `Actual GPS coordinates: ${actualCoordinates.lat.toFixed(5)}, ${actualCoordinates.lng.toFixed(5)}`
                : actualLocationMessage || 'Using the device GPS location.'
              : 'Simulation is disabled; the device GPS location will be used.'}
        </div>
        {!OFFLINE_SYNTHETIC && (actualGpsRequired || settings.place === 'actual') && (
          <button
            type="button"
            onClick={requestActualGps}
            className="min-h-10 rounded-lg border border-teal-300 px-3 text-xs font-semibold text-teal-900 hover:bg-teal-50 dark:border-teal-800 dark:text-teal-100 dark:hover:bg-teal-950/40"
          >
            Check Device GPS
          </button>
        )}
      </div>
    </details>
  );
}
