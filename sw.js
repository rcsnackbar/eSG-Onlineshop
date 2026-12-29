/* Hält den Shop im Browser bereit, damit er auch bei schlechtem Schul-WLAN schnell da ist.
   Bilder kommen aus dem Speicher, alles andere zuerst frisch aus dem Netz und erst nach 3 Sekunden aus dem Speicher.
   Wird ein Bild unter gleichem Namen ausgetauscht: STAND um 1 erhöhen. Bestellungen laufen nie hierüber. */
const STAND = "snackbar-2";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith("snackbar-") && k !== STAND) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener("fetch", e => {
  const r = e.request;
  if (r.method !== "GET" || new URL(r.url).origin !== location.origin) return;
  const ausNetz = async () => {
    const a = await fetch(r);
    if (a.ok) { const k = a.clone(); e.waitUntil(caches.open(STAND).then(c => c.put(r, k)).catch(() => {})); }   // Speicher voll ist kein Fehler
    return a;
  };
  e.respondWith((async () => {
    const alt = await caches.match(r, { cacheName: STAND });
    if (!alt) return ausNetz();
    if (r.destination === "image") return alt;
    return Promise.race([ausNetz().catch(() => alt), new Promise(ok => setTimeout(ok, 3000, alt))]);
  })());
});
