// Empanel PWA Service Worker
// Offline-first caching with build-injected asset manifest & graceful network fallbacks

const CACHE_NAME = 'empanel-pwa-v1';
const PRECACHE_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/icon.svg',
  '/icon-192.png',
  '/icon-512.png',
  '/apple-touch-icon.png',
];

// Install: precache full application shell (including Vite hashed JS/CSS injected at build time)
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.all(
        PRECACHE_ASSETS.map((assetUrl) =>
          cache.add(new Request(assetUrl, { cache: 'reload' })).catch((err) => {
            console.warn('[SW] Precache skipped for asset:', assetUrl, err);
          })
        )
      );
    }).then(() => self.skipWaiting())
  );
});

// Activate: cleanup stale caches and immediately claim open clients
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames
          .filter((name) => name !== CACHE_NAME)
          .map((name) => caches.delete(name))
      );
    }).then(() => self.clients.claim())
  );
});

// Allow client page to warm any runtime-discovered scripts/stylesheets immediately after registration
self.addEventListener('message', (event) => {
  const data = event.data;
  if (data && data.type === 'WARM_RUNTIME_ASSETS' && Array.isArray(data.urls)) {
    event.waitUntil(
      caches.open(CACHE_NAME).then((cache) =>
        Promise.all(
          data.urls.map((u) =>
            caches.match(u).then((existing) => {
              if (existing) return;
              return cache.add(u).catch(() => {});
            })
          )
        )
      )
    );
  }
});

// Fetch: network-first for navigation, cache-first with background revalidation for hashed/static assets
self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);

  // 1. Skip non-GET requests, LAN IP helper, and WebSocket signaling relays
  if (
    req.method !== 'GET' ||
    url.pathname.startsWith('/api/') ||
    req.headers.get('Upgrade') === 'websocket'
  ) {
    return;
  }

  // 2. Skip Vite dev server internal HMR endpoints
  if (
    url.pathname.includes('@vite') ||
    url.pathname.includes('@fs') ||
    url.pathname.includes('hot-update') ||
    url.pathname.startsWith('/src/') ||
    url.pathname.startsWith('/node_modules/')
  ) {
    return;
  }

  // 3. Navigation requests (HTML page loads): Network-first with guaranteed cached shell fallback
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((response) => {
          if (response && response.status === 200) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('/index.html', copy));
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(req);
          if (cached) return cached;
          const indexFallback = await caches.match('/index.html');
          if (indexFallback) return indexFallback;
          const rootFallback = await caches.match('/');
          if (rootFallback) return rootFallback;
          return new Response('Offline — please reload once connected to cache courtroom workspace.', {
            status: 503,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' },
          });
        })
    );
    return;
  }

  // 4. Static assets (hashed JS/CSS, icons, manifest): Cache-first with background refresh
  event.respondWith(
    caches.match(req).then((cachedResponse) => {
      const fetchPromise = fetch(req)
        .then((networkResponse) => {
          if (networkResponse && (networkResponse.status === 200 || networkResponse.type === 'opaque')) {
            const responseToCache = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(req, responseToCache);
            });
          }
          return networkResponse;
        })
        .catch(() => {
          if (cachedResponse) {
            return cachedResponse;
          }
          return new Response(null, { status: 504, statusText: 'Offline Fallback' });
        });

      return cachedResponse || fetchPromise;
    })
  );
});
