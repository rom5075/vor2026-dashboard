// Service worker дашборда VOR 2026: офлайн-копия страницы и статики.
// HTML, стили и скрипты обновляются вместе с сайтом. Для шрифтов и иконок
// используется фоновое обновление. При изменении ASSETS поднимайте VERSION.
const VERSION = 'v9';
const CACHE = 'vor2026-' + VERSION;
const ASSETS = [
  './',
  'index.html',
  'deadlines.html',
  'console.css',
  'terminal.js',
  'terminal.css',
  'motion.js',
  'motion.css',
  'playback.js',
  'playback.css',
  'release.js',
  'release.css',
  'command.js',
  'command.css',
  'operations.css',
  'weekly.js',
  'weekly.css',
  'matrix.js',
  'matrix.css',
  'dashboard.js',
  'theme.js',
  'fonts/fonts.css',
  'fonts/oswald-cyrillic.woff2',
  'fonts/oswald-latin.woff2',
  'fonts/ibm-plex-mono-cyrillic.woff2',
  'fonts/ibm-plex-mono-latin.woff2',
  'fonts/oswald-OFL.txt',
  'fonts/ibm-plex-mono-OFL.txt',
  'manifest.webmanifest',
  'favicon.svg',
  'favicon.ico',
  'favicon-32.png',
  'favicon-16.png',
  'apple-touch-icon.png',
  'icon-192.png',
  'icon-512.png',
  'icon-maskable-512.png'
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('vor2026-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;

  // Не смешиваем новый HTML со старыми версиями CSS и JS при обновлении.
  const page = req.mode === 'navigate';
  if (page || /\.(css|js)$/.test(new URL(req.url).pathname)) {
    e.respondWith(
      fetch(req).then(async r => {
        if (r && r.ok) {
          const copy = r.clone();
          await caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {});
        }
        return r;
      }).catch(async () => {
        const hit = await caches.match(req);
        if (hit) return hit;
        if (page) return caches.match('./');
        return Response.error();
      })
    );
    return;
  }

  // Статика: из кэша сразу, обновление в фоне.
  e.respondWith(
    caches.match(req).then(hit => {
      const net = fetch(req).then(r => {
        if (r && r.ok) {
          const copy = r.clone();
          caches.open(CACHE).then(c => c.put(req, copy));
        }
        return r;
      }).catch(() => hit);
      return hit || net;
    })
  );
});
