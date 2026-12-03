// Service worker: la app abre al instante y sin conexión.
// El armazón se sirve primero desde caché; la API y Open-Meteo siempre van por red.
// tools/build-dist.mjs (Tarea 12) sustituye VERSION (hash del contenido) y ARCHIVOS (todo el
// armazón: html, css, js, core, fuentes e iconos) al publicar; cada despliegue cambia este archivo,
// el navegador instala el SW nuevo y main.js ofrece «Nueva versión» (Tarea 7).
const VERSION = '7eae039df32e';
const ARCHIVOS = ["./","./core/00-util.js","./core/15-seeds.js","./core/50-shopping.js","./css/ajustes.css","./css/app.css","./css/base.css","./css/compra.css","./css/tokens.css","./fonts/hanken-grotesk-latin-400-normal.woff2","./fonts/hanken-grotesk-latin-500-normal.woff2","./fonts/vollkorn-latin-600-normal.woff2","./icons/favicon.svg","./icons/icon-180.png","./icons/icon-192.png","./icons/icon-512.png","./icons/icon-maskable-512.png","./index.html","./js/api.js","./js/config.js","./js/db.js","./js/lib/acceso.js","./js/lib/carga.js","./js/lib/compra.js","./js/lib/dates.js","./js/lib/format.js","./js/lib/parada.js","./js/lib/replica.js","./js/lib/ritmo.js","./js/main.js","./js/router.js","./js/screens/acceso.js","./js/screens/ajustes.js","./js/screens/compra-catalogo.js","./js/screens/compra-historial.js","./js/screens/compra-hojas.js","./js/screens/compra-lista.js","./js/screens/compra-preparar.js","./js/screens/compra.js","./js/screens/hoy.js","./js/store.js","./js/ui/controls.js","./js/ui/franja.js","./js/ui/icon-data.js","./js/ui/icons.js","./js/ui/sheet.js","./js/ui/shell.js","./js/ui/states.js","./js/vendor/standalone.module.js","./manifest.webmanifest"];
const CACHE = `nh-${VERSION}`;

self.addEventListener('install', (e) => {
  // cache: 'reload' salta la caché HTTP (GitHub Pages sirve con max-age=600): sin eso, un despliegue
  // hecho minutos después de otro precachearía archivos de la versión anterior bajo la versión nueva.
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARCHIVOS.map((u) => new Request(u, { cache: 'reload' })))));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const claves = await caches.keys();
    await Promise.all(claves.filter((k) => k.startsWith('nh-') && k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (e) => {
  if (e.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin || /\/api(\/|$)/.test(url.pathname)) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const guardada = await cache.match(e.request, { ignoreSearch: true });
    if (guardada) return guardada;
    const respuesta = await fetch(e.request);
    // Solo respuestas completas (200): una 206 haría fallar cache.put.
    if (respuesta.status === 200) e.waitUntil(cache.put(e.request, respuesta.clone()).catch(() => {}));
    return respuesta;
  })());
});
