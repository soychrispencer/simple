// SimpleResto — avisos de pedidos nuevos en el teléfono del equipo.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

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
