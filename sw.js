/* 離線快取：第一次開過之後，沒有網路也能用。
 * 每次部署前執行 node tools/stamp-sw.mjs 更新 VERSION，手機才會偵測到新版本。 */
const VERSION = '266496b006ec';
const CACHE = 'cubelab-' + VERSION;
const APP_FILES = [
  './',
  'index.html',
  'cube-core.js',
  'cube-input.js',
  'cube-teach.js',
  'manifest.webmanifest',
  'icons/icon.svg',
  'icons/icon-180.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/maskable-512.png'
];
const CDN = 'https://cdn.jsdelivr.net/npm/three@0.170.0/';
const CDN_FILES = [
  CDN + 'build/three.module.js',
  CDN + 'examples/jsm/controls/OrbitControls.js',
  CDN + 'examples/jsm/geometries/RoundedBoxGeometry.js',
  CDN + 'examples/jsm/environments/RoomEnvironment.js'
];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    /* cache: 'reload' 跳過瀏覽器的 HTTP 快取，確保存進去的是這一版的檔案 */
    await cache.addAll(APP_FILES.map(u => new Request(u, { cache: 'reload' })));
    /* three.js 檔名有版本號，內容不會變：之前的快取有就沿用 */
    for (const u of CDN_FILES) {
      const old = await caches.match(u);
      if (old) await cache.put(u, old);
      else { try { const r = await fetch(u, { mode: 'cors' }); if (r.ok) await cache.put(u, r); } catch (err) { } }
    }
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('cubelab-') && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

/* 頁面按「重新整理」時才換成新版 */
self.addEventListener('message', e => { if (e.data === 'skipWaiting') self.skipWaiting(); });

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const sameOrigin = url.origin === self.location.origin;
  if (!sameOrigin && !req.url.startsWith(CDN)) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (req.mode === 'navigate') {
      const hit = await cache.match('index.html');
      if (hit) return hit;
    }
    const hit = await cache.match(req, { ignoreSearch: sameOrigin });
    if (hit) return hit;
    try {
      const res = await fetch(req);
      if (res.ok && (sameOrigin || res.type === 'cors')) cache.put(req, res.clone());
      return res;
    } catch (err) {
      if (req.mode === 'navigate') { const idx = await cache.match('index.html'); if (idx) return idx; }
      throw err;
    }
  })());
});
