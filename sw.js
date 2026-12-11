const CACHE_NAME = 'ehon-travel-v63';
const SUPABASE_IMG_CACHE = 'ehon-supabase-img-v2';

const CORE_ASSETS = [
  './',
  './index.html',
  './food.html',
  './trip.html',
  './expenses.html',
  './japanese.html',
];

const STATIC_CDN_HOSTS = [
  'cdn.tailwindcss.com',
  'cdn.jsdelivr.net',
  'fonts.googleapis.com',
  'fonts.gstatic.com',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(CORE_ASSETS))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key !== CACHE_NAME && key !== SUPABASE_IMG_CACHE).map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Cache Supabase Storage images (Cache-First, CORS-verified 200 image/* only; never cache 400/opaque)
  if (url.hostname.endsWith('supabase.co')) {
    if (url.pathname.includes('/storage/v1/object/')) {
      const cacheKey = new Request(url.origin + url.pathname);
      event.respondWith(
        caches.open(SUPABASE_IMG_CACHE).then((cache) =>
          cache.match(cacheKey).then((cached) => {
            if (cached) return cached;
            return fetch(new Request(req.url, { mode: 'cors', credentials: 'omit' })).then((res) => {
              const ct = (res.headers.get('content-type') || '').toLowerCase();
              if (res && res.ok && ct.startsWith('image/')) {
                cache.put(cacheKey, res.clone()).catch(() => {});
              }
              return res;
            }).catch(() => fetch(req));
          })
        )
      );
    }
    return;
  }

  // Same-origin HTML navigation: Network-First (always fresh online, fallback to cache offline)
  if (url.origin === self.location.origin && (req.mode === 'navigate' || url.pathname.endsWith('.html') || url.pathname.endsWith('/'))) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(url.pathname, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(url.pathname, { ignoreSearch: true }).then((cached) => cached || caches.match('./japanese.html')))
    );
    return;
  }

  // Static assets (local assets & font/CSS/JS CDNs): Cache-First with background refresh
  if (url.origin === self.location.origin || STATIC_CDN_HOSTS.includes(url.hostname)) {
    event.respondWith(
      caches.match(req).then((cached) => {
        const networkFetch = fetch(req).then((res) => {
          if (res && (res.ok || res.type === 'opaque')) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
          }
          return res;
        }).catch(() => cached);

        return cached || networkFetch;
      })
    );
  }
});
