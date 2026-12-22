'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { IconCloudOff, IconCloudUp } from '@tabler/icons-react';
import { useAuth } from '@simple/auth';
import { formatMoney, type CurrencyCode } from '@simple/utils';
import { PanelButton, PanelNotice, PanelScrollModal, usePanelConfirm, useToast } from '@simple/ui/panel';
import { useOptionalLiveOrders } from '@/components/live-orders-context';
import { clockLabel } from '@/components/orders/use-now';
import { useResto } from '@/components/resto-context';
import { restoApi, restoCatalogApi, restoTillApi } from '@/lib/resto-api';
import { useOffline } from '@/lib/use-offline';
import { discardSale, syncSales, useQueuedSales, type QueuedSale } from '@/lib/offline-queue';

const RETRY_MS = 15_000;
/** Lo que se necesita para seguir atendiendo; se deja listo apenas se abre el panel. */
const WORK_PAGES = ['/panel', '/panel/vender', '/panel/pedidos', '/panel/mesas', '/panel/cocina', '/panel/caja'];

/** Avisa que no hay internet, guarda el panel para usarlo así y envía las ventas pendientes. */
export function OfflineBar() {
    const { state, activeLocation, reload } = useResto();
    const live = useOptionalLiveOrders();
    const offline = useOffline();
    const { refreshSession } = useAuth();
    const { toast } = useToast();
    const { confirm } = usePanelConfirm();
    const userId = state.status === 'ready' ? state.context.user.id : null;
    const queued = useQueuedSales();
    const sales = queued.filter((sale) => sale.userId === userId);
    const others = queued.length - sales.length;
    const review = sales.filter((sale) => sale.error).length;
    const waiting = sales.length - review;
    const [open, setOpen] = useState(false);
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        // En desarrollo los archivos cambian a cada momento y prepararlos obliga a compilar todo.
        if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
        void navigator.serviceWorker.register('/sw.js', { scope: '/' })
            .then(() => navigator.serviceWorker.ready)
            .then((registration) => registration.active?.postMessage({ type: 'prepare', paths: WORK_PAGES }))
            .catch(() => undefined);
    }, []);

    // Deja una copia reciente de lo que se necesita para vender, aunque hoy no se haya abierto esa pantalla.
    const locationId = activeLocation?.id ?? null;
    const { catalog, settlement } = activeLocation?.flags ?? {};
    useEffect(() => {
        if (process.env.NODE_ENV !== 'production' || !locationId || !('serviceWorker' in navigator)) return;
        const save = () => void Promise.all([
            refreshSession(),
            restoApi.context(),
            catalog ? restoCatalogApi.get(locationId) : null,
            settlement ? restoTillApi.till(locationId) : null,
        ]);
        if (navigator.serviceWorker.controller) return save();
        // En la primera visita lo ya cargado no pasó por el service worker.
        navigator.serviceWorker.addEventListener('controllerchange', save, { once: true });
        return () => navigator.serviceWorker.removeEventListener('controllerchange', save);
    }, [catalog, locationId, refreshSession, settlement]);

    const refresh = live?.refresh;
    const send = useCallback(async (retryId?: string) => {
        if (!userId) return;
        const done = await syncSales(userId, retryId);
        if (done === 0) return;
        toast(done === 1 ? 'Se registró 1 venta pendiente.' : `Se registraron ${done} ventas pendientes.`, 'success');
        void refresh?.();
    }, [refresh, toast, userId]);

    // Al volver internet se envía de inmediato; si no resulta, se insiste.
    useEffect(() => {
        if (waiting === 0) return;
        void send();
        const timer = window.setInterval(() => void send(), RETRY_MS);
        const now = () => void send();
        window.addEventListener('online', now);
        return () => {
            window.clearInterval(timer);
            window.removeEventListener('online', now);
        };
    }, [offline, send, waiting]);

    const wasOffline = useRef(false);
    useEffect(() => {
        if (wasOffline.current && !offline) void reload();
        wasOffline.current = offline;
    }, [offline, reload]);

    if (!activeLocation || (!offline && queued.length === 0)) return null;
    const count = `${sales.length} ${sales.length === 1 ? 'venta' : 'ventas'}`;
    const label = review > 0 ? `${review} ${review === 1 ? 'venta necesita' : 'ventas necesitan'} revisión`
        : offline ? (sales.length > 0 ? `Sin internet · ${count} por enviar` : 'Sin internet · puedes seguir vendiendo en efectivo')
            : sales.length > 0 ? `Enviando ${count}…` : `Hay ${others} ${others === 1 ? 'venta' : 'ventas'} por enviar de otra persona`;

    async function retry(sale: QueuedSale) {
        setBusy(true);
        await send(sale.id);
        setBusy(false);
    }
    async function discard(sale: QueuedSale) {
        const ok = await confirm({
            title: `¿Descartar ${sale.title}?`,
            message: sale.sent ? `El pedido #${sale.sent.number} ya está registrado; solo se olvida este cobro. Regístralo en Caja si corresponde.` : 'No quedará registro de esta venta y no se puede deshacer.',
            confirmLabel: 'Descartar',
            tone: 'danger',
        });
        if (ok) discardSale(sale.id);
    }

    return (
        <>
            <div className="rf-bar" data-tone={review > 0 ? 'danger' : offline ? 'offline' : 'sync'} role="status">
                {offline ? <IconCloudOff size={18} stroke={1.8} aria-hidden /> : <IconCloudUp size={18} stroke={1.8} aria-hidden />}
                <span className="min-w-0 flex-1">{label}</span>
                {sales.length > 0 ? <button type="button" onClick={() => setOpen(true)}>Ver</button> : null}
            </div>
            <PanelScrollModal open={open && sales.length > 0} onClose={() => setOpen(false)} title="Ventas por enviar" size="md">
                <p className="text-sm text-fg-secondary">Están solo en este equipo. No borres los datos del navegador hasta que se envíen.</p>
                <ul className="mt-4 divide-y divide-border">
                    {sales.map((sale) => (
                        <li key={sale.id} className="grid gap-3 py-4">
                            <div className="flex items-start gap-4">
                                <div className="min-w-0 flex-1">
                                    <p className="text-sm font-semibold">{sale.title}{sale.sent ? ` · Pedido #${sale.sent.number}` : ''}</p>
                                    <p className="text-[13px] text-fg-muted">{clockLabel(sale.createdAt, activeLocation.timezone)}{sale.payment ? ' · Efectivo' : ' · Sin cobrar'}</p>
                                    <p className="mt-1 text-[13px] text-fg-secondary">{sale.lines.join(', ')}</p>
                                </div>
                                <span className="text-sm font-semibold tabular-nums">{formatMoney({ amountMinor: sale.totalMinor, currency: activeLocation.currency as CurrencyCode })}</span>
                            </div>
                            {sale.error ? <PanelNotice tone="error">{sale.error}</PanelNotice> : null}
                            {sale.error ? (
                                <div className="flex gap-2">
                                    <PanelButton variant="secondary" className="h-10" loading={busy} onClick={() => void retry(sale)}>Reintentar</PanelButton>
                                    <PanelButton variant="secondary" className="h-10" disabled={busy} onClick={() => void discard(sale)}>Descartar</PanelButton>
                                </div>
                            ) : null}
                        </li>
                    ))}
                </ul>
            </PanelScrollModal>
        </>
    );
}
