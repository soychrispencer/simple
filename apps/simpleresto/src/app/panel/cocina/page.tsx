'use client';

import { useEffect, useMemo, useState } from 'react';
import { IconBell, IconBellOff, IconChefHat, IconListNumbers, IconMaximize, IconMinimize } from '@tabler/icons-react';
import { PanelButton, PanelEmptyState, PanelNotice, PanelPageFrame, SkeletonList, useToast } from '@simple/ui/panel';
import { KitchenTicket } from '@/components/kitchen/kitchen-ticket';
import { useKitchenAlert } from '@/components/kitchen/use-kitchen-alert';
import { useImmersive, useKeepAwake } from '@/components/kitchen/use-screen-mode';
import { useLiveOrders } from '@/components/live-orders-context';
import { LiveIndicator } from '@/components/orders/live-indicator';
import { courseLabel, isNextCourse, isOnTheWay, orderPlace } from '@/components/orders/order-place';
import { dueSince, useNow } from '@/components/orders/use-now';
import { useResto } from '@/components/resto-context';
import { RestoPageHeader } from '@/components/ui/resto-page-header';
import { kitchenCard, kitchenTotals, MAIN_STATION, type KitchenCard, type KitchenItem, type KitchenStage as KitchenStatus } from '@/lib/kitchen';
import { printKitchenTicket } from '@/lib/print-ticket';
import { createIdempotencyKey, restoApi, restoCatalogApi, restoOrderingApi, type RestoLocation, type RestoOrder, type RestoResult, type RestoStation } from '@/lib/resto-api';

const STATION_KEY = 'simpleresto:kitchen-station';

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
    if (location.settings.capabilities.hasKitchen) return <KitchenBoard key={location.id} location={location} canOperate={can('orders:write')} />;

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
            <RestoPageHeader title="Cocina" />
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

/** Estación que muestra esta pantalla; se recuerda en el dispositivo. null = todas. */
function useStation(locationId: string) {
    const [stations, setStations] = useState<RestoStation[]>([]);
    const [chosen, setChosen] = useState<string | null>(null);
    useEffect(() => {
        let cancelled = false;
        void restoCatalogApi.get(locationId).then((result) => {
            if (cancelled || !result.ok) return;
            setStations(result.data.stations);
            try {
                setChosen(window.localStorage.getItem(`${STATION_KEY}:${locationId}`));
            } catch {
                // sin preferencia guardada: muestra todo
            }
        });
        return () => { cancelled = true; };
    }, [locationId]);
    const choose = (id: string | null) => {
        setChosen(id);
        try {
            if (id) window.localStorage.setItem(`${STATION_KEY}:${locationId}`, id);
            else window.localStorage.removeItem(`${STATION_KEY}:${locationId}`);
        } catch {
            // solo dura mientras la pantalla esté abierta
        }
    };
    const options = stations.length ? [{ id: MAIN_STATION, name: 'Cocina' }, ...stations] : [];
    return { options, station: options.find((option) => option.id === chosen) ?? null, choose };
}

function KitchenBoard({ location, canOperate }: { location: RestoLocation; canOperate: boolean }) {
    const { id: locationId, timezone } = location;
    const { options, station, choose } = useStation(locationId);
    const stationId = station?.id ?? null;
    const [summary, setSummary] = useState(false);
    const live = useLiveOrders();
    const { toast } = useToast();
    const now = useNow(10_000);
    const { immersive, toggle: toggleImmersive } = useImmersive();
    const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
    const [mobileColumn, setMobileColumn] = useState<KitchenStatus>('received');
    useKeepAwake();

    const columns = useMemo(() => {
        const cards = live.orders.filter((order) => !order.held && ['received', 'preparing', 'ready'].includes(order.status) && !isOnTheWay(order))
            .sort((a, b) => dueSince(a).localeCompare(dueSince(b)))
            .flatMap((order) => kitchenCard(order, stationId) ?? []);
        const byStage = (stage: KitchenStatus) => cards.filter((card) => card.stage === stage);
        return { received: byStage('received'), preparing: byStage('preparing'), ready: byStage('ready') };
    }, [live.orders, stationId]);
    const held = live.orders.filter((order) => order.held);
    const totals = kitchenTotals([...columns.received, ...columns.preparing]);
    const pendingIds = useMemo(() => columns.received.map((card) => card.order.id), [columns.received]);
    const sound = useKitchenAlert(pendingIds);

    // Sin confirmaciones ni bloqueo global: en cocina se tocan varios pedidos seguidos.
    async function run(order: RestoOrder, action: () => Promise<RestoResult<RestoOrder>>) {
        if (pending.has(order.id)) return;
        setPending((current) => new Set(current).add(order.id));
        const result = await action();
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
    const prep = (card: KitchenCard, step: 'start' | 'ready' | 'undo', item?: KitchenItem) =>
        void run(card.order, () => restoOrderingApi.updatePrep(locationId, card.order.id, { station: stationId, itemIds: item ? [item.id] : null, step }, createIdempotencyKey('prep')));

    return (
        <PanelPageFrame>
            <div className="rk-screen" data-immersive={immersive}>
                <header className="panel-title-row flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <h1 className="rp-title">Cocina</h1>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <LiveIndicator />
                        <button type="button" className="rk-tool" onClick={() => setSummary(!summary)} aria-pressed={summary}>
                            <IconListNumbers size={18} stroke={1.8} aria-hidden /> <span className="sr-only sm:not-sr-only">Resumen</span>
                        </button>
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

                {options.length ? (
                    <div className="rk-stations mt-4" role="group" aria-label="Estación">
                        <button type="button" className="rt-chip" aria-pressed={!station} onClick={() => choose(null)}>Todo</button>
                        {options.map((option) => <button key={option.id} type="button" className="rt-chip" aria-pressed={stationId === option.id} onClick={() => choose(option.id)}>{option.name}</button>)}
                    </div>
                ) : null}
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
                        {summary ? (
                            <section className="rk-summary mt-5" aria-label="Total por preparar">
                                {totals.length === 0 ? <p className="text-base text-fg-secondary">Nada por preparar.</p> : totals.map((line) => (
                                    <p key={line.key}><strong>{line.quantity}</strong><span>{line.name}{line.options ? <small>{line.options}</small> : null}</span></p>
                                ))}
                            </section>
                        ) : null}
                        {held.length ? (
                            <section className="rk-held mt-5" aria-label="Tiempos en espera">
                                {held.map((order) => (
                                    <div key={order.id} data-next={isNextCourse(order, live.orders)}>
                                        <p><strong>{orderPlace(order)}</strong> {courseLabel(order.course)}<span>{order.items.map((item) => `${item.quantity}× ${item.name}`).join(', ')}</span></p>
                                        {canOperate ? <button type="button" className="rk-tool" disabled={pending.has(order.id)} onClick={() => void run(order, () => restoOrderingApi.fireOrder(locationId, order.id, createIdempotencyKey('fire-order')))}>Marchar</button> : null}
                                    </div>
                                ))}
                            </section>
                        ) : null}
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
                                    {columns[column.status].length === 0 ? <p className="ro-empty">{column.empty}</p> : columns[column.status].map((card) => (
                                        <KitchenTicket
                                            key={card.order.id}
                                            card={card}
                                            now={now}
                                            timezone={timezone}
                                            busy={pending.has(card.order.id)}
                                            canOperate={canOperate}
                                            onStart={() => prep(card, 'start')}
                                            onReady={() => prep(card, 'ready')}
                                            onRecall={() => prep(card, 'undo')}
                                            onItem={(item) => prep(card, item.state === 'done' ? 'undo' : 'ready', item)}
                                            onPrint={() => void printKitchenTicket(location, card.order, station ? { name: station.name, items: card.items } : undefined)}
                                            onServe={card.order.delivery ? undefined : () => void run(card.order, () => restoOrderingApi.serveOrder(locationId, card.order.id, card.order.version, createIdempotencyKey('serve-order')))}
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
