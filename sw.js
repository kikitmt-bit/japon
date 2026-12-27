/* Sert l'appli depuis la copie rangée sur l'appareil par coffre.js : elle s'ouvre donc aussi sans internet.
   Ce qui n'y est pas (la porte, le coffre, la première visite) vient du réseau. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url), ici = self.registration.scope; if (e.request.method !== 'GET' || !u.href.startsWith(ici) || u.href.startsWith(ici + 'coffre/')) return;
  const f = ici + (u.href.split(/[?#]/)[0].slice(ici.length) || 'index.html');
  e.respondWith((async () => {
    const a = await (await caches.open('retour-japon-etat')).match(ici + 'actifs');
    if (a) for (const n of (await a.json()).caches) { const r = await (await caches.open(n)).match(f); if (r) return r }
    return fetch(e.request);
  })());
});
