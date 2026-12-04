const CACHE = 'deskdeck-v125';
const SHELL = [
  '/', '/index.html', '/manifest.webmanifest?v=2', '/css/style.css?v=103', '/css/button-themes.css?v=1', '/css/pairing.css?v=1', '/js/app.js?v=123', '/js/pages.js', '/js/layout.js', '/js/shortcut-icons.js?v=5', '/js/volume-control.js?v=2', '/js/media-accent.js', '/js/pairing.js?v=5',
  '/js/pwa.js', '/js/spotify.js?v=2', '/js/weather.js?v=2', '/js/history.js', '/js/codex-limits.js', '/spotify-logo.png',
  '/brand/favicon.svg', '/brand/icon-192.png', '/brand/icon-512.png', '/brand/icon-maskable-512.png',
  '/app-spotify.svg', '/app-discord.svg', '/app-youtube.svg', '/app-twitch.svg', '/app-crunchyroll.svg',
  '/app-netflix.svg', '/app-soundcloud.svg', '/app-disney-plus.svg', '/app-hbo-max.svg', '/app-settings.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Rede primeiro (sempre pega a versão nova); se o servidor estiver fora, usa o cache
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  if (new URL(e.request.url).origin !== self.location.origin) return;
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
        return res;
      })
      .catch(() => caches.match(e.request))
  );
});
