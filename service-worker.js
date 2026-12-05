const CACHE_NAME = 'gt-tires-v3';
const URLS_TO_CACHE = [
  './gt-tires-v4-supabase-ready.html',
  './styles.css',
  './app.js',
  './print.js',
  './top-secret-panel.js',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(URLS_TO_CACHE))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((names) =>
      Promise.all(names.filter((n) => n !== CACHE_NAME).map((n) => caches.delete(n)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  // Мережа першою (щоб Supabase-дані завжди були свіжі), кеш — запасний варіант офлайн
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        const copy = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        return response;
      })
      .catch(() => caches.match(event.request, { ignoreSearch: true })) // ?v=NN у URL не заважає знайти файл офлайн
  );
});
