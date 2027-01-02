const CACHE_NAME = 'batcomputer-v31';
const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/styles.css',
  '/manifest.json',
  '/icon.svg',
  '/oracle-icon.png',
  '/js/app.js',
  '/js/utils.js',
  '/js/api.js',
  '/js/holo3d.js',
  '/js/anatomy.js',
  '/js/rain.js',
  '/js/seed.js',
  '/js/quotes.js',
  '/js/parser.js',
  '/js/insights-engine.js',
  '/js/rituals.js',
  '/js/finance.js',
  '/js/shortcuts.js',
  '/js/audio-mixer.js',
  '/js/tone.js',
  '/js/calendar-ics.js',
  '/js/workout.js',
  '/js/nutrition.js',
  '/js/sos-cockpit.js',
  '/js/rpg-vault.js',
  '/js/deen.js',
  '/js/protocols.js',
  '/js/journal.js',
  '/js/info-tabs.js',
  '/js/interactions.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS).catch(() => {})).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.pathname.startsWith('/api/')) {
    event.respondWith(fetch(request));
    return;
  }
  event.respondWith(
    fetch(request).then((res) => {
      if (res && res.ok && url.origin === self.location.origin) {
        const clone = res.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
      }
      return res;
    }).catch(() => caches.match(request))
  );
});
