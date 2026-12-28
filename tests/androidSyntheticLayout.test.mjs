import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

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
