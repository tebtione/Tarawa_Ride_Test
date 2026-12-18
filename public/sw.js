// Tarawa Ride lightweight service worker (compatible with iOS 15.8 iPhone 7 -> Latest iOS & Android)
const CACHE_NAME = 'tarawa-ride-shell-v10';
const SHELL_ASSETS = [
  '/manifest.webmanifest',
  '/apple-touch-icon.png',
  '/apple-touch-icon-120x120.png',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/favicon-32x32.png',
  '/assets/aistudio/Car_Ride_App_Icon_794b37ff.png',
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS).catch(() => undefined))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  // Guard against Safari / WebKit only-if-cached cross-origin fetch bug
  if (req.cache === 'only-if-cached' && req.mode !== 'same-origin') return;

  // Never intercept top-level page navigations so iOS Safari handles HTTP redirects
  // (e.g. Cloud Run / auth / QR deep links) natively without WebKit SW redirect errors.
  if (req.mode === 'navigate') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/ws') ||
    url.pathname.startsWith('/__')
  ) {
    return;
  }

  // Network-first for static assets, falling back safely to cache or a valid 503 Response
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.status === 200 && res.type === 'basic' && !res.redirected) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone)).catch(() => undefined);
        }
        return res;
      })
      .catch(() =>
        caches
          .match(req)
          .then((cached) => cached || new Response('', { status: 503, statusText: 'Offline' }))
      )
  );
});
