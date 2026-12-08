// Service worker : rend l'app disponible hors ligne et instantanée au lancement.
// Stratégie « cache d'abord, rafraîchi en arrière-plan » : on sert la copie locale tout de suite,
// puis on récupère la version en ligne pour le prochain lancement. Aucune donnée personnelle
// ne passe par ici : seuls les fichiers de l'app (HTML, CSS, JS, icônes) sont mis en cache.

const CACHE = 'fourmi-app-v1';
const CORE = ['./', 'index.html', 'css/app.css', 'js/app.js', 'manifest.webmanifest', 'icons/icon.svg'];

const keyOf = (url) => {
  const u = new URL(url, self.location.href);
  // Une seule entrée pour « / » et « /index.html », sans paramètres ni ancre.
  const path = u.pathname.endsWith('/') ? u.pathname + 'index.html' : u.pathname;
  return u.origin + path;
};

async function store(url) {
  try {
    const res = await fetch(url, { cache: 'no-cache' });
    if (res.ok) await (await caches.open(CACHE)).put(keyOf(url), res.clone());
    return res;
  } catch {
    return null;
  }
}

self.addEventListener('install', (e) => {
  e.waitUntil(Promise.all(CORE.map((u) => store(new URL(u, self.location.href).href))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (e) => {
  if (e.data && e.data.type === 'precache' && Array.isArray(e.data.urls)) {
    e.waitUntil(
      (async () => {
        const cache = await caches.open(CACHE);
        for (const url of e.data.urls) {
          if (!url.startsWith(self.location.origin)) continue;
          if (!(await cache.match(keyOf(url)))) await store(url);
        }
      })()
    );
  }
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.includes('/ics/')) return; // fichiers calendrier : toujours depuis le réseau

  e.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const cached = await cache.match(keyOf(req.url));
      const fresh = store(req.url);
      if (cached) {
        e.waitUntil(fresh);
        return cached;
      }
      const res = await fresh;
      if (res) return res;
      if (req.mode === 'navigate') {
        const shell = await cache.match(keyOf('./'));
        if (shell) return shell;
      }
      return new Response('Hors ligne', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    })()
  );
});
