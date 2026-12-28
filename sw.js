// Cache names include the registration scope so other GitHub Pages projects
// on the same origin cannot have their caches deleted by this application.
const PREFIX = 'star-sprout:' + self.registration.scope + ':';
const CACHE_NAME = PREFIX + 'v5.4.0';
const APP_SHELL = [
  './index.html', './styles.css', './app.js', './manifest.json',
  './assets/icon.svg', './assets/favicon.ico', './assets/favicon-32.png', './assets/sprout-180.png',
  './assets/sprout-192.png', './assets/sprout-512.png',
  './assets/sprout-maskable-192.png', './assets/sprout-maskable-512.png',
  './assets/subject-chinese.svg', './assets/subject-math.svg',
  './assets/subject-science.svg', './data/content.json', './data/voice-assets.json'
];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(APP_SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith(PREFIX) && key !== CACHE_NAME).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope) || url.origin !== self.location.origin) return;
  if (request.mode === 'navigate' || url.pathname.endsWith('/data/content.json')) {
    event.respondWith(networkFirst(request));
  } else {
    event.respondWith(cacheFirst(request));
  }
});
async function networkFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const response = await fetch(request);
    if (response.ok) await cache.put(request, response.clone());
    return response;
  } catch (_) {
    return (await cache.match(request)) || (request.mode === 'navigate' && await cache.match('./index.html')) || Response.error();
  }
}
async function cacheFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (response.ok) await cache.put(request, response.clone());
    return response;
  } catch (_) { return Response.error(); }
}
