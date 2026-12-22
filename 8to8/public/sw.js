// Garde la page de l'arbitre utilisable sans réseau : la page elle-même, ses scripts, polices et photos.
// Les données de course ne passent pas par ici : elles vivent dans le stockage de la page.
const CACHE = 'e8-arbitre-v3';
const STATIC = [/^\/_next\/static\//, /^\/img\//, /^\/brand\//];

// Dès l'installation, on garde la page et tout ce qu'elle charge. Sans cela, une tablette connectée une
// seule fois le matin ne pourrait pas se recharger après une coupure : ses scripts ont été chargés avant
// que ce service worker ne contrôle la page, et ne seraient donc pas dans la copie.
async function precache() {
  const res = await fetch('/arbitre', { credentials: 'same-origin', cache: 'no-store' });
  if (!res.ok || res.redirected) return;
  const cache = await caches.open(CACHE);
  const html = await res.clone().text();
  await cache.put('/arbitre', res);
  const assets = new Set(html.match(/\/_next\/static\/[^"'\\\s)<>]+/g) ?? []);
  await Promise.all([...assets].map(async (url) => {
    try {
      const r = await fetch(url);
      if (!r.ok) return;
      await cache.put(url, r.clone());
      // Les feuilles de style citent les polices : on les garde aussi.
      if (url.endsWith('.css')) {
        const fonts = new Set((await r.text()).match(/\/_next\/static\/media\/[^"')\s]+/g) ?? []);
        await Promise.all([...fonts].map((f) => cache.add(f).catch(() => {})));
      }
    } catch {
      // Un fichier manquant n'empêche pas de garder les autres.
    }
  }));
}

self.addEventListener('install', (event) => {
  event.waitUntil(precache().catch(() => {}).then(() => self.skipWaiting()));
});
self.addEventListener('message', (event) => {
  if (event.data === 'precache') event.waitUntil(precache().catch(() => {}));
});
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('e8-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // La page : le réseau d'abord, la copie gardée si le réseau ne répond pas.
  if (req.mode === 'navigate' && url.pathname === '/arbitre') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          // Une redirection vers la connexion n'est pas la page : on ne la garde pas.
          if (res.ok && !res.redirected) {
            const copy = res.clone();
            event.waitUntil(caches.open(CACHE).then((c) => c.put('/arbitre', copy)));
          }
          return res;
        })
        .catch(() => caches.match('/arbitre').then((hit) => hit ?? Response.error())),
    );
    return;
  }

  // Fichiers qui ne changent jamais sous le même nom : la copie d'abord.
  if (STATIC.some((re) => re.test(url.pathname))) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ??
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              event.waitUntil(caches.open(CACHE).then((c) => c.put(req, copy)));
            }
            return res;
          }),
      ),
    );
  }
});
