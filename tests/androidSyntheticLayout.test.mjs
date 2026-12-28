import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { navigateTopLevelMenu } from '../src/lib/topLevelNavigation.ts';

const sourceUrl = (path) => new URL(path, import.meta.url);

async function readSource(path) {
  return readFile(sourceUrl(path), 'utf8');
}

test('Android synthetic content applies system-bar insets to the WebView viewport', async () => {
  const [app, css, activity, capacitor] = await Promise.all([
    readSource('../src/App.tsx'),
    readSource('../src/index.css'),
    readSource('../android-offline/app/src/main/java/com/tarawaride/app/offline/MainActivity.java'),
    readFile(sourceUrl('../android-offline/capacitor.config.json'), 'utf8').then(JSON.parse),
  ]);

  assert.match(app, /role="status"[\s\S]*?className="safe-area-top/);
  assert.match(app, /OFFLINE_SYNTHETIC \? 'safe-area-sticky' : 'safe-area-top top-0'/);
  assert.match(css, /--app-safe-area-top:\s*max\(env\(safe-area-inset-top, 0px\), var\(--android-status-inset-top, 0px\)\)/);
  assert.match(css, /scroll-padding-block-start:\s*calc\(var\(--app-safe-area-top\) \+ 5\.5rem\)/);
  assert.match(css, /--app-safe-area-bottom:\s*max\(env\(safe-area-inset-bottom, 0px\), var\(--android-safe-area-inset-bottom, 0px\)\)/);
  assert.match(css, /scroll-padding-block-end:\s*calc\(var\(--app-safe-area-bottom\) \+ 1rem\)/);
  assert.match(css, /padding-top:\s*var\(--app-safe-area-top\)/);
  assert.match(css, /top:\s*var\(--app-safe-area-top\)/);
  assert.match(activity, /WindowCompat\.setDecorFitsSystemWindows\(getWindow\(\), false\)/);
  assert.match(activity, /WindowInsetsCompat\.Type\.systemBars\(\)\s*\|\s*WindowInsetsCompat\.Type\.displayCutout\(\)/);
  assert.match(activity, /view\.setPadding\([\s\S]*?initialPaddingTop \+ safeInsets\.top[\s\S]*?initialPaddingBottom \+ safeInsets\.bottom/);
  assert.match(activity, /return windowInsets\.inset\([\s\S]*?safeInsets\.top[\s\S]*?safeInsets\.bottom/);
  assert.doesNotMatch(activity, /evaluateJavascript|android-status-inset-top/);
  assert.equal(capacitor.plugins.StatusBar.overlaysWebView, false);
  assert.equal(capacitor.plugins.StatusBar.style, 'LIGHT');
});

test('focused controls are kept clear of the sticky header and visual keyboard viewport', async () => {
  const app = await readSource('../src/App.tsx');
  const css = await readSource('../src/index.css');
  assert.match(app, /document\.addEventListener\('focusin', handleFocusIn\)/);
  assert.match(app, /visualViewport\?\.addEventListener\('resize', handleViewportResize\)/);
  assert.match(app, /target\.scrollIntoView\(\{ behavior: 'smooth', block: 'nearest', inline: 'nearest' \}\)/);
  assert.match(css, /scroll-padding-block-start/);
  assert.match(css, /scroll-padding-block-end/);
});

test('narrow synthetic controls and vehicle labels can shrink and wrap', async () => {
  const [app, passenger] = await Promise.all([
    readSource('../src/App.tsx'),
    readSource('../src/components/PassengerView.tsx'),
  ]);

  assert.match(app, /max-\[400px\]:hidden/);
  assert.match(app, /aria-label="Tarawa Ride home"/);
  assert.match(app, /hidden lg:inline/);
  assert.match(passenger, /min-w-0 flex-1 text-sm font-semibold leading-snug[^\"]*whitespace-normal break-words/);
  assert.match(passenger, /text-xs text-slate-600 whitespace-normal break-words leading-snug/);
  assert.match(passenger, /text-\[11px\] text-emerald-700 font-medium whitespace-normal break-words leading-snug/);
});

test('pickup input stacks the GPS action on narrow layouts and retains its accessible value', async () => {
  const passenger = await readSource('../src/components/PassengerView.tsx');
  const sectionStart = passenger.indexOf('{/* Pickup & Destination Inputs */}');
  const pickupStart = passenger.indexOf('<div className="flex flex-col gap-2 xl:flex-row">', sectionStart);
  const destinationStart = passenger.indexOf('<div className="flex gap-2">', pickupStart);
  assert.ok(sectionStart >= 0);
  assert.ok(pickupStart > sectionStart);
  assert.ok(destinationStart > pickupStart);

  const pickupRow = passenger.slice(pickupStart, destinationStart);
  assert.match(pickupRow, /className="relative min-w-0 xl:flex-1"/);
  assert.match(pickupRow, /value=\{pickupQuery\}/);
  assert.match(pickupRow, /setPickupQuery\(e\.target\.value\)/);
  assert.match(pickupRow, /aria-label=\{t\(language, 'pickupPlaceholder'\)\}/);
  assert.match(pickupRow, /className="h-11 w-full xl:w-auto[^"]*justify-center[^"]*xl:shrink-0"/);
  assert.match(pickupRow, /OFFLINE_SYNTHETIC \? 'Use Synthetic GPS'/);

  const destinationEnd = passenger.indexOf('{/* Destination Confirmation Status Pill */}', destinationStart);
  assert.ok(destinationEnd > destinationStart);
  const destinationRow = passenger.slice(destinationStart, destinationEnd);
  assert.match(destinationRow, /value=\{dropoffQuery\}/);
  assert.match(destinationRow, /Pin on Map/);
});

test('top-level navigation resets scroll only when changing menus', () => {
  const actions = [];
  let activeMenu = 'home';
  const setMenu = (menu) => {
    activeMenu = menu;
    actions.push(`menu:${menu}`);
  };
  const scrollToTop = () => actions.push('scroll:top');

  navigateTopLevelMenu(activeMenu, 'activity', setMenu, scrollToTop);
  assert.deepEqual(actions, ['scroll:top', 'menu:activity']);

  actions.length = 0;
  navigateTopLevelMenu(activeMenu, 'activity', setMenu, scrollToTop);
  assert.deepEqual(actions, ['menu:activity']);
});

test('all top-level routes use the scroll-reset navigation handler', async () => {
  const app = await readSource('../src/App.tsx');
  assert.match(
    app,
    /navigateTopLevelMenu\(activeMenu, menu, setActiveMenu, \(\) => window\.scrollTo\(0, 0\)\)/
  );
  assert.match(app, /handleNavigateMenu\('activity'\)/);
  assert.match(app, /handleNavigateMenu\('home'\)/);
  assert.match(app, /onClick=\{\(\) => handleNavigateMenu\(key\)\}/);
  assert.doesNotMatch(app, /setActiveMenu\(['"](?:home|activity|account)['"]\)/);
});

test('cancellation confirmation is a visible live status and Activity uses its audit time', async () => {
  const [passenger, activity, driver] = await Promise.all([
    readSource('../src/components/PassengerView.tsx'),
    readSource('../src/components/ActivityView.tsx'),
    readSource('../src/components/DriverView.tsx'),
  ]);
  assert.match(passenger, /role="status"[\s\S]*?aria-live="polite"[\s\S]*?aria-atomic="true"/);
  assert.match(
    passenger,
    /cancellationNoticeRef\.current\?\.scrollIntoView\(\{ behavior: 'auto', block: 'start' \}\)/
  );
  assert.match(passenger, /role="alert"[\s\S]*?aria-live="assertive"[\s\S]*?cancellationError/);
  assert.match(activity, /setCancellationEvents\(Array\.isArray\(data\.cancellationEvents\)/);
  assert.match(activity, /r\.cancelledAt/);
  assert.match(activity, /eventId/);
  assert.match(
    driver,
    /const activeTrip = myTrips\.find\(\(r\) => \['accepted', 'arriving', 'in_progress'\]\.includes\(r\.status\)\) \|\| null/
  );
  assert.match(driver, /return \(\) => window\.clearInterval\(heartbeat\)/);
  assert.match(driver, /return \(\) => clearInterval\(timer\)/);
});
