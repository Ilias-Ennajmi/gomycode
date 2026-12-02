// Garde la page de l'arbitre utilisable sans réseau : la page elle-même, ses scripts, polices et photos.
// Les données de course ne passent pas par ici : elles vivent dans le stockage de la page.
const CACHE = 'e8-arbitre-v1';
const STATIC = [/^\/_next\/static\//, /^\/img\//, /^\/brand\//];

self.addEventListener('install', () => self.skipWaiting());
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
