// SimpleResto — avisos de pedidos y panel disponible sin internet.
const STATIC = 'resto-static-v1';
const PAGES = 'resto-pages-v1';
/** Últimas respuestas del panel: datos del negocio. Se borran al cambiar de sesión. */
const DATA = 'resto-data-v1';
const TIMEOUT_MS = 8000;
const LOCAL = ['localhost', '127.0.0.1'].includes(self.location.hostname);
const DATA_PATHS = [
    /^\/api\/auth\/me$/,
    /^\/api\/resto\/v1\/context$/,
    /^\/api\/resto\/v1\/locations\/[^/]+\/(catalog|tables|orders|calls|till)$/,
];

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
    const { request } = event;
    const url = new URL(request.url);
    if (request.method !== 'GET') {
        // Entrar o salir de la cuenta: lo guardado era de otra sesión.
        if (/^\/api\/auth\/(login|logout)$/.test(url.pathname)) event.waitUntil(caches.delete(DATA));
        return;
    }
    if (DATA_PATHS.some((path) => path.test(url.pathname))) event.respondWith(readData(request, url));
    else if (url.origin !== self.location.origin) return;
    else if (url.pathname.startsWith('/_next/static/')) event.respondWith(readStatic(request));
    else if (request.mode === 'navigate' && url.pathname.startsWith('/panel')) event.respondWith(readPage(request, url));
});

/** La red manda; si no responde a tiempo y hay copia, sirve la copia. */
async function networkFirst(request, cached) {
    if (!cached) return { response: await fetch(request), stale: false };
    // Un error sin JSON lo da un intermediario: el servidor no está disponible.
    const network = fetch(request).then((response) => (response.status >= 500 && !response.headers.get('Content-Type')?.includes('json') ? null : response));
    const slow = new Promise((resolve) => { setTimeout(() => resolve(null), TIMEOUT_MS); });
    const response = await Promise.race([network.catch(() => null), slow]);
    return response ? { response, stale: false } : { response: cached, stale: true };
}

async function readData(request, url) {
    const cache = await caches.open(DATA);
    const { response, stale } = await networkFirst(request, await cache.match(url.pathname));
    if (stale) {
        const headers = new Headers(response.headers);
        headers.set('X-Resto-Offline', '1');
        return new Response(response.body, { status: response.status, headers });
    }
    if (response.ok) await cache.put(url.pathname, response.clone()).catch(() => {});
    else if (response.status === 401) await caches.delete(DATA);
    return response;
}

async function readStatic(request) {
    const cache = await caches.open(STATIC);
    const cached = await cache.match(request.url);
    // El nombre de cada archivo cambia con su contenido; en desarrollo, no siempre.
    if (cached && !LOCAL) return cached;
    const { response } = await networkFirst(request, cached);
    if (response.ok && response !== cached) await cache.put(request.url, response.clone()).catch(() => {});
    return response;
}

async function readPage(request, url) {
    const cache = await caches.open(PAGES);
    const cached = await cache.match(url.pathname);
    try {
        const { response, stale } = await networkFirst(request, cached);
        if (!stale && response.ok && !response.redirected) await cache.put(url.pathname, response.clone()).catch(() => {});
        return response;
    } catch {
        return new Response(`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Sin internet</title><style>body{margin:0;min-height:100vh;display:grid;place-content:center;gap:12px;padding:24px;text-align:center;font:16px/1.5 system-ui;color:#18181b;background:#fafafa}h1{margin:0;font-size:24px}p{margin:0;color:#52525b}a{justify-self:center;margin-top:8px;padding:12px 24px;border-radius:14px;background:#FAB42F;color:#18181b;font-weight:600;text-decoration:none}@media(prefers-color-scheme:dark){body{color:#fafafa;background:#0b0b0c}p{color:#a1a1aa}}</style></head><body><h1>Sin internet</h1><p>Esta página necesita conexión. La venta sigue disponible.</p><a href="/panel/vender">Ir a vender</a></body></html>`, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
    }
}

/** Deja listas las pantallas de trabajo, con todo lo que necesitan para abrir. */
async function prepare(paths) {
    const pages = await caches.open(PAGES);
    const files = await caches.open(STATIC);
    const wanted = new Set();
    for (const path of paths) {
        const response = await fetch(path, { credentials: 'include' });
        if (!response.ok || response.redirected) return;
        const html = await response.clone().text();
        await pages.put(path, response);
        for (const [match] of html.matchAll(/static\/(?:chunks|css|media)\/[^"'\\\s)?]+/g)) wanted.add(new URL(`/_next/${match}`, self.location.origin).href);
    }
    const save = async (href) => {
        const found = await files.match(href);
        if (found && !LOCAL) return found;
        const response = await fetch(href);
        if (response.ok) await files.put(href, response.clone());
        return response;
    };
    for (const href of [...wanted]) {
        const response = await save(href);
        if (!href.endsWith('.css') || !response.ok) continue;
        // Las fuentes solo se nombran dentro de las hojas de estilo.
        for (const [, asset] of (await response.clone().text()).matchAll(/url\(["']?([^"')]+\.woff2)/g)) {
            const font = new URL(asset, href).href;
            wanted.add(font);
            await save(font);
        }
    }
    // Con una versión nueva de la app, los archivos anteriores ya no sirven.
    const signature = [...wanted].sort().join();
    const mark = new URL('/__resto-version', self.location.origin).href;
    const previous = await (await pages.match(mark))?.text();
    if (previous && previous !== signature) {
        for (const { url } of await files.keys()) if (!wanted.has(url)) await files.delete(url);
    }
    await pages.put(mark, new Response(signature));
}

self.addEventListener('message', (event) => {
    if (event.data?.type === 'prepare') event.waitUntil(prepare(event.data.paths).catch(() => {}));
});

self.addEventListener('push', (event) => {
    let notice = { title: 'SimpleResto', body: 'Hay novedades en tu local.', url: '/panel/pedidos', tag: 'simpleresto' };
    try {
        notice = { ...notice, ...event.data.json() };
    } catch {
        // Un aviso sin datos legibles igual se muestra.
    }
    event.waitUntil(self.registration.showNotification(notice.title, {
        body: notice.body,
        tag: notice.tag,
        renotify: true,
        icon: '/icon',
        badge: '/icon',
        vibrate: [200, 100, 200],
        data: { url: notice.url },
    }));
});

self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    const url = new URL(event.notification.data?.url ?? '/panel', self.location.origin).href;
    event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
        const open = windows.find((client) => client.url.includes('/panel'));
        return open ? open.navigate(url).then((client) => (client ?? open).focus()) : self.clients.openWindow(url);
    }));
});
