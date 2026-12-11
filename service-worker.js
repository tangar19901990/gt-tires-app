const CACHE_NAME = 'gt-tires-v4';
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
    caches.open(CACHE_NAME).then((cache) =>
      // Один відсутній файл не має скасовувати встановлення
      Promise.all(URLS_TO_CACHE.map((u) => cache.add(u).catch(() => {})))
    )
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
  const req = event.request;
  const url = new URL(req.url);

  // Кешуємо лише GET до власного сайту. API Supabase, CDN, POST — напряму в мережу,
  // щоб дані клієнтів і замовлень не осідали в Cache Storage після виходу з акаунта.
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;

  // Мережа першою (дані свіжі), кеш — запасний варіант офлайн
  event.respondWith(
    fetch(req)
      .then((response) => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return response;
      })
      .catch(() => caches.match(req, { ignoreSearch: true })) // ?v=NN не заважає знайти файл офлайн
  );
});
