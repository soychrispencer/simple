'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { IconCheck, IconExternalLink, IconInbox } from '@tabler/icons-react';
import { formatMoney, type CurrencyCode } from '@simple/utils';
import { PanelButton, PanelNotice, PanelPageFrame, SkeletonList, usePanelConfirm, useToast } from '@simple/ui/panel';
import { DeliveryCard } from '@/components/delivery/delivery-card';
import { PickupSection, UberConnectionSection } from '@/components/delivery/delivery-settings';
import { isOpenOrder, useLiveOrders } from '@/components/live-orders-context';
import { LiveIndicator } from '@/components/orders/live-indicator';
import { ACTIVE_DELIVERY, needsCourier } from '@/components/orders/order-place';
import { useNow } from '@/components/orders/use-now';
import { useResto } from '@/components/resto-context';
import { CheckoutModal } from '@/components/till/checkout-modal';
import { RestoPageHeader } from '@/components/ui/resto-page-header';
import { createIdempotencyKey, restoApi, restoDeliveryApi, type RestoDelivery, type RestoDeliveryConnection, type RestoLocation, type RestoOrder } from '@/lib/resto-api';

/** Sin los avisos de Uber, el estado se consulta desde aquí. */
const SYNC_MS = 20_000;

type Dispatch = RestoOrder & { delivery: RestoDelivery };
type Tab = 'orders' | 'settings';

export default function DeliveryPage() {
    const { activeLocation, can, upsertLocation } = useResto();
    const live = useLiveOrders();
    const { toast } = useToast();
    const { confirm } = usePanelConfirm();
    const now = useNow();
    const [connection, setConnection] = useState<RestoDeliveryConnection | null>(null);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [tab, setTab] = useState<Tab | null>(null);
    const [pendingId, setPendingId] = useState<string | null>(null);
    const [chargingId, setChargingId] = useState<string | null>(null);

    const locationId = activeLocation?.id ?? null;
    const load = useCallback(async () => {
        if (!locationId) return;
        const result = await restoDeliveryApi.connection(locationId);
        if (result.ok) {
            setConnection(result.data);
            setLoadError(null);
        } else setLoadError(result.error.message);
    }, [locationId]);
    useEffect(() => void load(), [load]);

    const groups = useMemo(() => {
        const all = live.orders.filter((order): order is Dispatch => order.delivery !== null && order.status !== 'cancelled');
        const byAge = (a: Dispatch, b: Dispatch) => a.placedAt.localeCompare(b.placedAt);
        return {
            waiting: all.filter((order) => isOpenOrder(order) && order.status !== 'served' && needsCourier(order.delivery)).sort(byAge),
            active: all.filter((order) => ACTIVE_DELIVERY.includes(order.delivery.status)).sort(byAge),
            delivered: all.filter((order) => order.delivery.status === 'delivered').slice(0, 12),
        };
    }, [live.orders]);

    // Los que Uber tiene en curso. La lista se guarda aparte para no reiniciar el reloj con cada cambio.
    const activeIds = useRef<string[]>([]);
    useEffect(() => {
        activeIds.current = groups.active.map((order) => order.id);
    });
    const { upsertOrder } = live;
    const polls = connection?.connected === true && !connection.webhookReady;
    useEffect(() => {
        if (!locationId || !polls) return;
        let cancelled = false;
        let running = false;
        const sync = async () => {
            if (running || document.hidden) return;
            running = true;
            for (const id of activeIds.current) {
                const result = await restoDeliveryApi.sync(locationId, id);
                if (cancelled) return;
                if (result.ok) upsertOrder(result.data);
            }
            running = false;
        };
        const timer = window.setInterval(() => void sync(), SYNC_MS);
        return () => {
            cancelled = true;
            window.clearInterval(timer);
        };
    }, [locationId, polls, upsertOrder]);

    if (!activeLocation) return null;
    const location = activeLocation;
    const canManage = can('location:manage');
    const money = (amountMinor: number) => formatMoney({ amountMinor, currency: location.currency as CurrencyCode });
    const enabled = location.settings.capabilities.hasDelivery;
    const steps = connection ? [
        { label: 'Conecta tu cuenta de Uber Direct', done: connection.connected },
        { label: 'Completa el punto de retiro', done: location.settings.deliveryPickup !== null },
        { label: 'Publica tu menú', done: location.settings.publicMenu, href: '/panel/ajustes#menu-publico' },
        { label: 'Empieza a recibir pedidos', done: enabled },
    ] : [];
    const missing = steps.filter((step) => !step.done).length;
    const canEnable = missing === 1 && !enabled;
    const current: Tab = tab ?? (missing > 0 && canManage && live.status === 'ready' && groups.waiting.length + groups.active.length === 0 ? 'settings' : 'orders');

    async function setEnabled(next: boolean) {
        const result = await restoApi.setCapability(location.id, { expectedVersion: location.version, capability: 'hasDelivery', enabled: next }, createIdempotencyKey('toggle-delivery'));
        if (!result.ok) {
            const fresh = result.error.details?.location as RestoLocation | undefined;
            if (fresh?.id) upsertLocation(fresh);
            toast(result.error.message, 'error');
            return;
        }
        upsertLocation(result.data);
        toast(next ? 'Tu menú ya recibe pedidos a domicilio.' : 'Dejaste de recibir pedidos a domicilio.', 'success');
    }

    async function requestCourier(order: Dispatch) {
        if (pendingId) return;
        const allowUnpaid = location.flags.settlement && !order.paidAt;
        if (allowUnpaid) {
            const accepted = await confirm({
                title: `¿Despachar el pedido #${order.number} sin cobrar?`,
                message: 'El repartidor de Uber no recibe pagos. Si el cliente no te paga después, asumes el pedido y el despacho.',
                confirmLabel: 'Despachar sin cobrar',
                tone: 'danger',
            });
            if (!accepted) return;
        }
        await sendRequest(order, { allowUnpaid });
    }

    async function sendRequest(order: Dispatch, input: { allowUnpaid: boolean; acceptFeeMinor?: number }): Promise<void> {
        setPendingId(order.id);
        const result = await restoDeliveryApi.requestCourier(location.id, order.id, input);
        setPendingId(null);
        if (result.ok) {
            live.upsertOrder(result.data);
            toast(`Uber Direct está buscando repartidor para el pedido #${order.number}.`, 'success');
            return;
        }
        const details = result.error.details as { reason?: string; feeMinor?: number; chargedMinor?: number } | undefined;
        if (details?.reason === 'fee_increased' && details.feeMinor !== undefined) {
            const accepted = await confirm({
                title: 'El despacho subió de precio',
                message: `Uber ahora cobra ${money(details.feeMinor)} y al cliente le cobraste ${money(details.chargedMinor ?? 0)}. La diferencia la pagas tú.`,
                confirmLabel: `Pedir por ${money(details.feeMinor)}`,
            });
            if (accepted) await sendRequest(order, { ...input, acceptFeeMinor: details.feeMinor });
            return;
        }
        toast(result.error.message, 'error');
        void live.refresh();
    }

    async function cancelCourier(order: Dispatch) {
        const accepted = await confirm({
            title: `¿Cancelar el reparto del pedido #${order.number}?`,
            message: 'Uber puede cobrarte la cancelación si el repartidor ya va en camino. El pedido sigue abierto y puedes pedir otro.',
            confirmLabel: 'Cancelar reparto',
            tone: 'danger',
        });
        if (!accepted) return;
        setPendingId(order.id);
        const result = await restoDeliveryApi.cancelCourier(location.id, order.id);
        setPendingId(null);
        if (result.ok) live.upsertOrder(result.data);
        else toast(result.error.message, 'error');
    }

    const header = (
        <RestoPageHeader
            eyebrow={<>Delivery · {location.name}</>}
            title="Delivery"
            description="Pedidos a domicilio desde tu menú público, con repartidores de Uber Direct."
            actions={(
                <>
                    <LiveIndicator />
                    {enabled && missing === 0 ? (
                        <a href={`/${location.slug}`} target="_blank" rel="noopener noreferrer" className="rp-ghost-link h-10!"><IconExternalLink size={16} stroke={1.8} /> Ver mi menú</a>
                    ) : null}
                </>
            )}
        />
    );

    if (loadError && !connection) {
        return (
            <PanelPageFrame>
                {header}
                <PanelNotice tone="error" className="mt-8">{loadError}</PanelNotice>
                <PanelButton className="mt-4" variant="secondary" onClick={() => void load()}>Reintentar</PanelButton>
            </PanelPageFrame>
        );
    }
    if (!connection || live.status === 'loading') {
        return (
            <PanelPageFrame>
                {header}
                <div className="mt-8" role="status" aria-live="polite"><span className="sr-only">Cargando delivery…</span><SkeletonList /></div>
            </PanelPageFrame>
        );
    }

    const columns: Array<{ id: string; title: string; empty: string; items: Dispatch[] }> = [
        { id: 'waiting', title: 'Por despachar', empty: missing > 0 ? 'Termina la configuración para recibir pedidos.' : 'Los pedidos a domicilio aparecen aquí.', items: groups.waiting },
        { id: 'active', title: 'En reparto', empty: 'Aquí sigues a cada repartidor hasta la entrega.', items: groups.active },
    ];

    return (
        <PanelPageFrame>
            {header}

            {canManage ? (
                <div className="ro-segment mt-8" role="tablist" aria-label="Secciones de delivery">
                    <button type="button" role="tab" aria-selected={current === 'orders'} onClick={() => setTab('orders')}>Despachos</button>
                    <button type="button" role="tab" aria-selected={current === 'settings'} onClick={() => setTab('settings')}>Configuración</button>
                </div>
            ) : null}

            {current === 'orders' || !canManage ? (
                <>
                    <div className="mt-6 grid grid-cols-1 items-start gap-8 lg:grid-cols-2">
                        {columns.map((column) => (
                            <section key={column.id} aria-label={column.title}>
                                <h2 className="mb-3 flex items-center justify-between gap-3 font-display text-lg font-semibold tracking-tight">{column.title}<span className="ro-tab-count">{column.items.length}</span></h2>
                                {column.items.length === 0 ? (
                                    <div className="ro-empty"><IconInbox size={22} stroke={1.5} /><p>{column.empty}</p></div>
                                ) : (
                                    <div className="grid gap-3">
                                        {column.items.map((order) => {
                                            const unpaid = location.flags.settlement && !order.paidAt;
                                            return (
                                                <DeliveryCard
                                                    key={order.id}
                                                    order={order}
                                                    delivery={order.delivery}
                                                    now={now}
                                                    timezone={location.timezone}
                                                    busy={pendingId === order.id}
                                                    onRequest={can('orders:write') && (!unpaid || canManage) ? () => void requestCourier(order) : undefined}
                                                    onCharge={unpaid && can('payments:capture') ? () => setChargingId(order.id) : undefined}
                                                    onCancel={can('orders:cancel') ? () => void cancelCourier(order) : undefined}
                                                />
                                            );
                                        })}
                                    </div>
                                )}
                            </section>
                        ))}
                    </div>
                    {groups.delivered.length > 0 ? (
                        <section className="mt-10" aria-label="Entregados">
                            <h2 className="mb-3 font-display text-lg font-semibold tracking-tight">Entregados</h2>
                            <div className="grid items-start gap-3 lg:grid-cols-2">
                                {groups.delivered.map((order) => (
                                    <DeliveryCard key={order.id} order={order} delivery={order.delivery} now={now} timezone={location.timezone} busy={false} />
                                ))}
                            </div>
                        </section>
                    ) : null}
                </>
            ) : (
                <div className="rp-settings mt-2">
                    <div className="rp-surface rp-setup-hero mt-6 grid gap-6 p-6 sm:p-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] md:items-center">
                        <div>
                            <h2 className="font-display text-2xl font-semibold tracking-tight">{missing === 0 ? 'Estás recibiendo pedidos' : 'Reparte sin tener flota'}</h2>
                            <p className="mt-2 max-w-sm text-sm text-fg-secondary">
                                {missing === 0
                                    ? 'Tus clientes piden desde tu menú y ven el costo del despacho antes de confirmar.'
                                    : 'El cliente ve el costo antes de pedir. Tú preparas, pides el repartidor con un toque y ambos lo siguen en el mapa.'}
                            </p>
                            {enabled ? (
                                <PanelButton variant="secondary" className="mt-5 h-11 px-5" onClick={() => void setEnabled(false)}>Dejar de recibir pedidos</PanelButton>
                            ) : (
                                <PanelButton variant="primary" className="mt-5 h-11 px-5" disabled={!canEnable} onClick={() => void setEnabled(true)}>Recibir pedidos</PanelButton>
                            )}
                        </div>
                        <ol className="rp-steps">
                            {steps.map((step, index) => {
                                const content = (
                                    <>
                                        <span className="rp-step-marker" data-state={step.done ? 'done' : undefined}>{step.done ? <IconCheck size={15} stroke={2.6} aria-label="Listo" /> : index + 1}</span>
                                        <span className="text-sm font-medium" data-done={step.done}>{step.label}</span>
                                    </>
                                );
                                return <li key={step.label}>{step.href && !step.done ? <Link href={step.href} className="rp-step underline underline-offset-4">{content}</Link> : <div className="rp-step">{content}</div>}</li>;
                            })}
                        </ol>
                    </div>
                    <UberConnectionSection location={location} connection={connection} onChange={setConnection} />
                    <PickupSection location={location} onUpdated={upsertLocation} />
                </div>
            )}

            <CheckoutModal open={chargingId !== null} location={location} orders={live.orders.filter((order) => order.id === chargingId)} initialMethod="other" onClose={() => setChargingId(null)} />
        </PanelPageFrame>
    );
}
