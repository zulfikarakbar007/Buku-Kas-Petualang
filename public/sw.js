const CACHE_NAME = 'bkp-cache-v9';
const CORE_ASSETS = [
  '/',
  '/index.html',
  '/manifest.webmanifest?v=2',
  '/icon.svg',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/pwa-maskable-512x512.png',
  '/apple-touch-icon.png',
];

const MEDIA_ASSETS = [
  '/assets/aistudio/Vespidaze_Upbeat_RPG_Battle_2ab1e861.mp3',
  '/assets/aistudio/Alex_Morgan_Fantasy_Adventure_Quest_69dc269e.mp3',
  '/assets/aistudio/kaazoom-embers-on-the-flagstone-full-version-medieval-tavern-rpg-music-616112_5d5ae9ef.mp3',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then(async (cache) => {
        await cache.addAll(CORE_ASSETS);
        // Best-effort pre-cache of built-in MP3 tracks so they play offline immediately
        await Promise.allSettled(
          MEDIA_ASSETS.map(async (url) => {
            const res = await fetch(url);
            if (res.ok && res.status === 200) {
              await cache.put(url, res);
            }
          })
        );
      })
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function respondWithRange(request, response) {
  const rangeHeader = request.headers.get('range');
  if (!rangeHeader) return response;

  const buffer = await response.arrayBuffer();
  const total = buffer.byteLength;
  const match = /bytes=(\d*)-(\d*)/.exec(rangeHeader);
  if (!match) return response;

  const start = match[1] ? Number(match[1]) : 0;
  const end = match[2] ? Math.min(Number(match[2]), total - 1) : total - 1;
  if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= total) {
    return new Response(null, {
      status: 416,
      headers: { 'Content-Range': `bytes */${total}` },
    });
  }

  return new Response(buffer.slice(start, end + 1), {
    status: 206,
    statusText: 'Partial Content',
    headers: {
      'Content-Type': response.headers.get('Content-Type') || 'audio/mpeg',
      'Content-Range': `bytes ${start}-${end}/${total}`,
      'Content-Length': String(end - start + 1),
      'Accept-Ranges': 'bytes',
    },
  });
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((res) => {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put('/index.html', clone));
          return res;
        })
        .catch(() => caches.match('/index.html'))
    );
    return;
  }

  // Always fetch fresh manifest when online so app name/icon updates apply immediately
  if (url.pathname === '/manifest.webmanifest') {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res && res.status === 200) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
          }
          return res;
        })
        .catch(() => caches.match(request).then((c) => c || caches.match('/manifest.webmanifest?v=2')))
    );
    return;
  }

  // Handle MP3 range requests cleanly from cache or network for offline looping
  if (url.pathname.endsWith('.mp3')) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        const cached = await cache.match(url.pathname);
        if (cached) {
          return respondWithRange(request, cached.clone());
        }
        try {
          const fullRes = await fetch(url.pathname);
          if (fullRes.ok && fullRes.status === 200) {
            await cache.put(url.pathname, fullRes.clone());
            return respondWithRange(request, fullRes);
          }
          return fetch(request);
        } catch {
          return new Response('', { status: 503 });
        }
      })()
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      const fetchPromise = fetch(request)
        .then((res) => {
          if (res && res.status === 200 && res.type === 'basic') {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
          }
          return res;
        })
        .catch(() => cached);
      return cached || fetchPromise;
    })
  );
});
