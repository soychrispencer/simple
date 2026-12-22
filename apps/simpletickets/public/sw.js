/* Guarda en el teléfono las entradas que ya abriste, para mostrarlas sin conexión. No guarda nada más. */
const PAGES = 'entradas-v1';
const ASSETS = 'archivos-v1';
const isTicket = (path) => /^\/(entrada|orden)\/[^/]+$/.test(path) || /^\/api\/public\/tickets\/(tickets|orders)\/[^/]+$/.test(path);

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => ![PAGES, ASSETS].includes(k)).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
));

async function networkFirst(request) {
    const cache = await caches.open(PAGES);
    try {
        const response = await fetch(request);
        // Un enlace que dejó de servir se borra; una falla del servidor no.
        if (response.ok) await cache.put(request, response.clone());
        else if (response.status < 500) await cache.delete(request);
        return response;
    } catch (error) {
        const saved = await cache.match(request);
        if (saved) return saved;
        throw error;
    }
}

async function cacheFirst(request) {
    const cache = await caches.open(ASSETS);
    const saved = await cache.match(request);
    if (saved) return saved;
    const response = await fetch(request);
    if (response.ok) {
        await cache.put(request, response.clone());
        const keys = await cache.keys();
        await Promise.all(keys.slice(0, Math.max(0, keys.length - 250)).map((k) => cache.delete(k)));
    }
    return response;
}

self.addEventListener('fetch', (event) => {
    const { request } = event;
    const url = new URL(request.url);
    if (request.method !== 'GET' || url.origin !== location.origin) return;
    if (url.pathname.startsWith('/_next/static/')) event.respondWith(cacheFirst(request));
    // Solo la página completa y sus datos; la navegación interna de la app sigue su curso normal.
    else if (isTicket(url.pathname) && (request.mode === 'navigate' || url.pathname.startsWith('/api/'))) event.respondWith(networkFirst(request));
});
