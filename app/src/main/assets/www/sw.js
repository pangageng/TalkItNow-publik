/* Penyimpan luring: halaman dan ikon disimpan di ponsel.
   Saat ada internet, versi terbaru diambil dulu; saat tidak ada, versi tersimpan yang dipakai. */
const CACHE = "talkitnow-v113";
const FILES = ["./", "./index.html", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png", "./icon-maskable-512.png", "./layanan-awal.json"];
self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  /* hanya berkas situs sendiri yang disimpan; gambar peta, data gempa, dll. tidak ikut memenuhi HP */
  if (e.request.method !== "GET" || e.request.url.includes("/unduh/") || e.request.url.includes("/kamus/") || e.request.url.includes("/dana.json") || new URL(e.request.url).origin !== self.location.origin) return;
  e.respondWith(
    fetch(e.request).then(res => {
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put(e.request, copy));
      return res;
    }).catch(() => caches.match(e.request, {ignoreSearch: true}).then(r => r || caches.match("./index.html")))
  );
});
