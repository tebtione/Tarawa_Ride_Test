import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const root = new URL('../', import.meta.url);
const read = (path) => readFile(new URL(path, root), 'utf8');

test('offline Android package has no network or device-location permissions', async () => {
  const manifest = await read('android-offline/app/src/main/AndroidManifest.xml');
  for (const permission of [
    'android.permission.INTERNET',
    'android.permission.ACCESS_NETWORK_STATE',
    'android.permission.ACCESS_COARSE_LOCATION',
    'android.permission.ACCESS_FINE_LOCATION',
  ]) {
    assert.doesNotMatch(manifest, new RegExp(permission.replaceAll('.', '\\.')));
  }
  assert.doesNotMatch(manifest, /android\.hardware\.location\.gps/);
});

test('offline Android config is local-only and keeps the synthetic package identity', async () => {
  const config = JSON.parse(await read('android-offline/capacitor.config.json'));
  const activity = await read('android-offline/app/src/main/java/com/tarawaride/app/offline/MainActivity.java');
  assert.equal(config.appId, 'com.tarawaride.app.offline');
  assert.equal(config.appName, 'Tarawa Ride Offline Test');
  assert.equal(config.server.url, undefined);
  assert.equal(config.server.allowNavigation, undefined);
  assert.equal(config.android.webContentsDebuggingEnabled, false);
  assert.equal(config.plugins.StatusBar.overlaysWebView, false);
  assert.match(activity, /view\.setPadding\([\s\S]*?safeInsets\.top[\s\S]*?safeInsets\.bottom/);
});

test('offline build overrides live maps and remote Capacitor server settings', async () => {
  const lines = (await read('.env.offline-synthetic'))
    .split(/\r?\n/)
    .filter((line) => line && !line.trimStart().startsWith('#'));
  const values = new Map(lines.map((line) => {
    const separator = line.indexOf('=');
    return [line.slice(0, separator).trim(), line.slice(separator + 1).trim()];
  }));
  assert.equal(values.get('VITE_TARAWA_OFFLINE_SYNTHETIC'), 'true');
  assert.equal(values.get('VITE_GOOGLE_MAPS_API_KEY'), '');
  assert.equal(values.get('CAPACITOR_SERVER_URL'), '');
});

test('synthetic location handlers select controlled coordinates before device geolocation', async () => {
  const [passenger, driver, profile, developerSettings] = await Promise.all([
    read('src/components/PassengerView.tsx'),
    read('src/components/DriverView.tsx'),
    read('src/components/DriverProfileManagement.tsx'),
    read('src/components/DeveloperTestingSettings.tsx'),
  ]);
  const passengerHandler = passenger.match(/const handleUseGps = \(\) => \{([\s\S]*?)\n  \};/)?.[1];
  assert.ok(passengerHandler);
  assert.ok(passengerHandler.indexOf('if (developmentSimulation)') < passengerHandler.indexOf('navigator.geolocation.getCurrentPosition'));

  const driverLocationEffect = driver.slice(
    driver.indexOf('// Keep location updates alive'),
    driver.indexOf('// Live Drive Route Runner')
  );
  assert.ok(driverLocationEffect.indexOf('if (developmentSimulation)') < driverLocationEffect.indexOf('navigator.geolocation.watchPosition'));

  const driverAvailability = driver.slice(
    driver.indexOf('const applyAvailability = async'),
    driver.indexOf('const handleSetOnlineOffline')
  );
  assert.ok(driverAvailability.indexOf('if (developmentSimulation)') < driverAvailability.indexOf('navigator.geolocation.getCurrentPosition'));

  const profileGps = profile.match(/const refreshGps = async \(\) => \{([\s\S]*?)\n  \};/)?.[1];
  assert.ok(profileGps);
  assert.ok(profileGps.indexOf('VITE_TARAWA_OFFLINE_SYNTHETIC') < profileGps.indexOf('navigator.geolocation.getCurrentPosition'));

  const requestGps = developerSettings.match(/const requestActualGps = \(\) => \{([\s\S]*?)\n  \};/)?.[1];
  assert.ok(requestGps);
  assert.ok(requestGps.indexOf('if (OFFLINE_SYNTHETIC) return;') < requestGps.indexOf('navigator.geolocation.getCurrentPosition'));
  assert.match(developerSettings, /\{!OFFLINE_SYNTHETIC && \(actualGpsRequired \|\| settings\.place === 'actual'\) && \(/);
});

test('offline APK build stages the separate offline project instead of syncing production Android', async () => {
  const packageJson = JSON.parse(await read('package.json'));
  assert.equal(
    packageJson.scripts['build:android-offline'],
    'vite build --mode offline-synthetic && node scripts/sync-offline-android-assets.mjs'
  );
});
