'use client';

import { useMemo, useState } from 'react';
import { IconBell, IconBellOff, IconChefHat, IconMaximize, IconMinimize } from '@tabler/icons-react';
import { PanelButton, PanelEmptyState, PanelNotice, PanelPageFrame, SkeletonList, useToast } from '@simple/ui/panel';
import { KitchenTicket } from '@/components/kitchen/kitchen-ticket';
import { useKitchenAlert } from '@/components/kitchen/use-kitchen-alert';
import { useImmersive, useKeepAwake } from '@/components/kitchen/use-screen-mode';
import { useLiveOrders } from '@/components/live-orders-context';
import { LiveIndicator } from '@/components/orders/live-indicator';
import { isOnTheWay } from '@/components/orders/order-place';
import { dueSince, useNow } from '@/components/orders/use-now';
import { useResto } from '@/components/resto-context';
import { RestoPageHeader } from '@/components/ui/resto-page-header';
import { createIdempotencyKey, restoApi, restoOrderingApi, type RestoOrder } from '@/lib/resto-api';

type KitchenStatus = 'received' | 'preparing' | 'ready';
type KitchenAction = 'acceptOrder' | 'markOrderReady' | 'recallOrder' | 'serveOrder';

const COLUMNS: Array<{ status: KitchenStatus; title: string; short: string; empty: string }> = [
    { status: 'received', title: 'Por preparar', short: 'Nuevos', empty: 'Sin pedidos en espera.' },
    { status: 'preparing', title: 'Preparando', short: 'Preparando', empty: 'Nada en preparación.' },
    { status: 'ready', title: 'Listos', short: 'Listos', empty: 'Nada por retirar.' },
];

export default function CocinaPage() {
    const { activeLocation, can, upsertLocation } = useResto();
    const { toast } = useToast();
    const [enabling, setEnabling] = useState(false);

    if (!activeLocation) return null;
    const location = activeLocation;
    if (location.settings.capabilities.hasKitchen) return <KitchenBoard timezone={location.timezone} locationId={location.id} locationName={location.name} canOperate={can('orders:write')} />;

    async function enableKitchen() {
        if (enabling) return;
        setEnabling(true);
        const result = await restoApi.setCapability(location.id, { expectedVersion: location.version, capability: 'hasKitchen', enabled: true }, createIdempotencyKey('enable-kitchen'));
        setEnabling(false);
        if (!result.ok) {
            toast(result.error.message, 'error');
            return;
        }
        upsertLocation(result.data);
    }

    return (
        <PanelPageFrame>
            <RestoPageHeader eyebrow={<>Cocina · {location.name}</>} title="Cocina" description="Los pedidos en una pantalla grande, en el orden en que llegan." />
            <div className="rp-surface mt-8 overflow-hidden">
                <div className="rp-empty-hero">
                    <PanelEmptyState
                        illustration={<span className="rp-empty-icon"><IconChefHat size={28} stroke={1.6} /></span>}
                        title="Tu cocina, sin papelitos"
                        description="Deja una tablet en la cocina: avisa con sonido cada pedido nuevo y la mesa ve cuándo está listo."
                        action={can('location:manage') ? (
                            <PanelButton variant="primary" className="h-11 px-5" loading={enabling} onClick={() => void enableKitchen()}>Activar pantalla de cocina</PanelButton>
                        ) : undefined}
                    />
                </div>
            </div>
        </PanelPageFrame>
    );
}

function KitchenBoard({ timezone, locationId, locationName, canOperate }: { timezone: string; locationId: string; locationName: string; canOperate: boolean }) {
    const live = useLiveOrders();
    const { toast } = useToast();
    const now = useNow(10_000);
    const { immersive, toggle: toggleImmersive } = useImmersive();
    const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
    const [mobileColumn, setMobileColumn] = useState<KitchenStatus>('received');
    useKeepAwake();

    const columns = useMemo(() => {
        const byStatus = (status: KitchenStatus) => live.orders.filter((order) => order.status === status && !isOnTheWay(order))
            .sort((a, b) => dueSince(a).localeCompare(dueSince(b)));
        return { received: byStatus('received'), preparing: byStatus('preparing'), ready: byStatus('ready') };
    }, [live.orders]);
    const pendingIds = useMemo(() => columns.received.map((order) => order.id), [columns.received]);
    const sound = useKitchenAlert(pendingIds);

    // Sin confirmaciones ni bloqueo global: en cocina se tocan varios pedidos seguidos.
    async function run(order: RestoOrder, action: KitchenAction) {
        if (pending.has(order.id)) return;
        setPending((current) => new Set(current).add(order.id));
        const result = await restoOrderingApi[action](locationId, order.id, order.version, createIdempotencyKey(action));
        setPending((current) => {
            const next = new Set(current);
            next.delete(order.id);
            return next;
        });
        if (result.ok) {
            live.upsertOrder(result.data);
            return;
        }
        toast(result.error.code === 'version_conflict' ? `El pedido #${order.number} cambió en otro dispositivo; lo actualizamos.` : result.error.message, 'error');
        void live.refresh();
    }

    return (
        <PanelPageFrame>
            <div className="rk-screen" data-immersive={immersive}>
                <header className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <p className="rp-eyebrow mb-1">{locationName}</p>
                        <h1 className="rp-title">Cocina</h1>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <LiveIndicator />
                        <button type="button" className="rk-tool" onClick={sound.toggle} aria-pressed={sound.enabled}>
                            {sound.enabled ? <IconBell size={18} stroke={1.8} aria-hidden /> : <IconBellOff size={18} stroke={1.8} aria-hidden />}
                            <span className="sr-only sm:not-sr-only">{sound.enabled ? 'Sonido activado' : 'Sin sonido'}</span>
                        </button>
                        <button type="button" className="rk-tool" onClick={toggleImmersive} aria-pressed={immersive}>
                            {immersive ? <IconMinimize size={18} stroke={1.8} aria-hidden /> : <IconMaximize size={18} stroke={1.8} aria-hidden />}
                            <span className="sr-only sm:not-sr-only">{immersive ? 'Salir de pantalla completa' : 'Pantalla completa'}</span>
                        </button>
                    </div>
                </header>

                {sound.blocked ? (
                    <p className="rk-sound-hint mt-4" role="status"><IconBell size={18} stroke={1.8} aria-hidden /> Toca la pantalla una vez para que suenen los pedidos nuevos.</p>
                ) : null}
                {live.status === 'error' ? (
                    <div className="mt-6">
                        <PanelNotice tone="error">{live.error?.message ?? 'No pudimos cargar los pedidos.'}</PanelNotice>
                        <PanelButton className="mt-4" variant="secondary" onClick={() => void live.refresh()}>Reintentar</PanelButton>
                    </div>
                ) : live.status === 'loading' ? (
                    <div className="mt-6" role="status"><span className="sr-only">Cargando pedidos…</span><SkeletonList /></div>
                ) : (
                    <>
                        <div className="ro-tabs mt-5 flex md:hidden" role="tablist" aria-label="Etapas">
                            {COLUMNS.map((column) => (
                                <button key={column.status} type="button" role="tab" className="ro-tab" aria-selected={mobileColumn === column.status} onClick={() => setMobileColumn(column.status)}>
                                    {column.short}
                                    <span className="ro-tab-count">{columns[column.status].length}</span>
                                </button>
                            ))}
                        </div>
                        <div className="rk-board mt-5">
                            {COLUMNS.map((column) => (
                                <section key={column.status} aria-label={column.title} className={`rk-column ${mobileColumn === column.status ? 'flex' : 'hidden md:flex'}`}>
                                    <h2 className="hidden items-center justify-between px-1 text-lg font-semibold md:flex">
                                        <span className="flex items-center gap-2.5">
                                            {column.status === 'received' && columns.received.length > 0 ? <span className="ro-pulse" aria-hidden /> : null}
                                            {column.title}
                                        </span>
                                        <span className="ro-tab-count">{columns[column.status].length}</span>
                                    </h2>
                                    {columns[column.status].length === 0 ? <p className="ro-empty">{column.empty}</p> : columns[column.status].map((order) => (
                                        <KitchenTicket
                                            key={order.id}
                                            order={order}
                                            now={now}
                                            timezone={timezone}
                                            busy={pending.has(order.id)}
                                            canOperate={canOperate}
                                            onStart={() => void run(order, 'acceptOrder')}
                                            onReady={() => void run(order, 'markOrderReady')}
                                            onRecall={() => void run(order, 'recallOrder')}
                                            onServe={order.delivery ? undefined : () => void run(order, 'serveOrder')}
                                        />
                                    ))}
                                </section>
                            ))}
                        </div>
                    </>
                )}
            </div>
        </PanelPageFrame>
    );
}
