// Offline support for the trip page.
// - The page itself (encrypted): network first, so an update shows when online; the saved copy when offline.
// - Map library, fonts, map style and tiles: saved the first time they load, then served from the phone.
// This file holds no trip data. It is published next to index.html by publish.sh.
const VERSION = 'oz-v1';
const PAGE_CACHE = `${VERSION}-page`;
const ASSET_CACHE = `${VERSION}-assets`;
const TILE_CACHE = `${VERSION}-tiles`;
const MAX_TILES = 4000; // about 100–200 MB at most; oldest dropped first

const ASSET_HOSTS = ['unpkg.com', 'fonts.googleapis.com', 'fonts.gstatic.com'];
const TILE_HOST = 'tiles.openfreemap.org';

self.addEventListener('install', event => {
  event.waitUntil(caches.open(PAGE_CACHE).then(c => c.add('./')).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keep = [PAGE_CACHE, ASSET_CACHE, TILE_CACHE];
    for (const name of await caches.keys()) if (!keep.includes(name)) await caches.delete(name);
    await self.clients.claim();
  })());
});

async function networkFirst(request) {
  const cache = await caches.open(PAGE_CACHE);
  try {
    const response = await fetch(request);
    if (response.ok) await cache.put('./', response.clone());
    return response;
  } catch (err) {
    const saved = await cache.match('./');
    if (saved) return saved;
    throw err;
  }
}

async function trimCache(cache, max) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - max; i++) await cache.delete(keys[i]);
}

async function cacheFirst(request, cacheName, max) {
  const cache = await caches.open(cacheName);
  const saved = await cache.match(request);
  if (saved) return saved;
  const response = await fetch(request);
  // Opaque (no-cors) responses have status 0; keep them too so the map works offline.
  if (response.ok || response.type === 'opaque') {
    await cache.put(request, response.clone());
    if (max) trimCache(cache, max).catch(() => {});
  }
  return response;
}

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (request.mode === 'navigate' && url.origin === self.location.origin) {
    event.respondWith(networkFirst(request));
  } else if (url.hostname === TILE_HOST) {
    event.respondWith(cacheFirst(request, TILE_CACHE, MAX_TILES));
  } else if (ASSET_HOSTS.includes(url.hostname)) {
    event.respondWith(cacheFirst(request, ASSET_CACHE));
  }
});
