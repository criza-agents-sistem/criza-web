// Service worker de la página del encargado: guarda la página en el celular
// para que abra aunque no haya señal en el galpón. Los datos del ensayo y la
// cola de cargas pendientes ya viven en el celular (localStorage); acá solo
// se guarda la página, el estilo, las etiquetas y las tipografías.
// La API y la vista del equipo no pasan por acá.
const CACHE = 'criza-ensayo-v1';
const PAGINA = '/ensayo/index.html';
const ESTATICOS = [PAGINA, '/ensayo/estilo.css', '/ensayo/etiquetas.js'];
const ESPERA_RED_MS = 4000; // con señal débil, no esperar más que esto antes de usar lo guardado

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ESTATICOS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k.startsWith('criza-ensayo-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Primero la red (para tener siempre la última versión); si no hay red o tarda, lo guardado.
function redPrimero(req, clave) {
  return new Promise((resolver) => {
    let listo = false;
    const responder = (r) => { if (!listo && r) { listo = true; resolver(r); } };
    const desdeCache = () => caches.match(clave).then(responder);
    const t = setTimeout(desdeCache, ESPERA_RED_MS);
    fetch(req)
      .then((r) => {
        clearTimeout(t);
        if (r.ok) { const copia = r.clone(); caches.open(CACHE).then((c) => c.put(clave, copia)); }
        responder(r);
      })
      .catch(async () => {
        clearTimeout(t);
        const c = await caches.match(clave);
        if (!listo) { listo = true; resolver(c || Response.error()); }
      });
  });
}

// Lo guardado primero (tipografías: no cambian).
async function cachePrimero(req) {
  const c = await caches.match(req);
  if (c) return c;
  const r = await fetch(req);
  if (r.ok || r.type === 'opaque') { const copia = r.clone(); caches.open(CACHE).then((k) => k.put(req, copia)); }
  return r;
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.origin === self.location.origin) {
    if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/ensayo/equipo')) return;
    // Cualquier link de ensayo (/ensayo/<código>) usa la misma página.
    if (req.mode === 'navigate' && /^\/ensayo\/([a-z0-9]{8,32})?\/?$/.test(url.pathname)) {
      e.respondWith(redPrimero(req, PAGINA));
      return;
    }
    if (ESTATICOS.includes(url.pathname)) {
      e.respondWith(redPrimero(req, url.pathname));
    }
    return;
  }

  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith(cachePrimero(req).catch(() => Response.error()));
  }
});
