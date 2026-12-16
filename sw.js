// Offline app shell. Bump CACHE when any file changes so phones pick up the new version.
const CACHE = 'blip-v53';
const FILES = [
  './', './index.html', './styles.css', './manifest.webmanifest',
  './privacy.html', './js/app.js', './js/motion.js', './js/schema.js', './js/sync.js', './js/store.js', './js/seed.js', './js/format.js', './js/components.js', './js/txsheet.js', './js/views.js',
  './js/insights.js', './js/voice.js', './js/rates.js', './js/quick.js', './js/pack.js', './script/Code.gs',
  './vendor/htm-preact.js', './icons/icon.svg', './icons/icon-180.png', './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png',
];

// The pictures that categories and accounts can use are listed in js/pack.js. They are kept offline
// too, asked for with 'no-cache': the server answers "unchanged" for a picture the browser already
// has, so a new version of the app does not download them all again. One that fails is skipped;
// the app then shows that row without an icon.
const PICTURES = '/icons/pack/';
const pictures = () => fetch(new Request('./js/pack.js', { cache: 'reload' })).then((r) => r.text()).then((text) => {
  const m = /PICS = (\{[^;]*\});/.exec(text), p = m ? JSON.parse(m[1]) : {};
  return [...(p.categories || []), ...(p.accounts || [])].map((n) => `./icons/pack/${n}.webp`);
}).catch(() => []);

self.addEventListener('install', (e) => {
  // 'reload' goes past the browser's own short-term copy, so a new version is never built from stale files.
  e.waitUntil(caches.open(CACHE).then(async (c) => {
    await c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })));
    await Promise.all((await pictures()).map((f) => c.add(new Request(f, { cache: 'no-cache' })).catch(() => {})));
  }).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

// Own files: answer from this version's cache at once, refresh it in the background.
// Fonts: network, falling back to the cached copy. Everything else, the Sheet's
// script above all, goes straight to the network untouched.
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  const own = url.origin === self.location.origin;
  if (!own && !FONT_HOSTS.includes(url.hostname)) return;
  e.respondWith(caches.open(CACHE).then(async (cache) => {
    const hit = await cache.match(e.request, { ignoreSearch: own });
    // A picture does not change within a version: answer from the cache and ask the network nothing.
    if (own && hit && url.pathname.includes(PICTURES)) return hit;
    const fresh = fetch(own ? new Request(e.request.url, { cache: 'no-cache' }) : e.request).then((res) => { if (res.ok || res.type === 'opaque') cache.put(e.request, res.clone()); return res; }).catch(() => hit);
    return own && hit ? hit : fresh;
  }));
});
