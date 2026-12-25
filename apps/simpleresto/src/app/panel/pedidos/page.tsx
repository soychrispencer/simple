'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { IconArmchair, IconInbox } from '@tabler/icons-react';
import { PanelButton, PanelNotice, PanelPageFrame, SkeletonList, usePanelConfirm, useToast } from '@simple/ui/panel';
import { isOpenOrder, useLiveOrders } from '@/components/live-orders-context';
import { LiveIndicator } from '@/components/orders/live-indicator';
import { CheckoutModal } from '@/components/till/checkout-modal';
import { OrderCard } from '@/components/orders/order-card';
import { dueSince, useNow } from '@/components/orders/use-now';
import { useApproval } from '@/components/approval-context';
import { useResto } from '@/components/resto-context';
import { RestoPageHeader } from '@/components/ui/resto-page-header';
import { printKitchenTicket } from '@/lib/print-ticket';
import { createIdempotencyKey, restoOrderingApi, type RestoApiError, type RestoOrder, type RestoResult } from '@/lib/resto-api';
import { settingsHref } from '@/lib/navigation';

type Column = 'new' | 'preparing' | 'ready' | 'done';

const COLUMNS: Array<{ id: Column; title: string; short: string; empty: string }> = [
    { id: 'new', title: 'Nuevos', short: 'Nuevos', empty: 'Los pedidos que lleguen aparecen aquí.' },
    { id: 'preparing', title: 'En preparación', short: 'En curso', empty: 'Cuando tomes un pedido, pasa a esta columna.' },
    { id: 'ready', title: 'Listos y entregados', short: 'Listos', empty: 'Lo que esté listo para llevar aparece aquí.' },
    { id: 'done', title: 'Cerrados hoy', short: 'Cerrados', empty: 'Aún no cierras pedidos hoy.' },
];

function columnOf(order: RestoOrder): Column {
    if (order.status === 'received') return 'new';
    if (!isOpenOrder(order)) return 'done';
    return order.status === 'preparing' ? 'preparing' : 'ready';
}

export default function PedidosPage() {
    const { activeLocation, can } = useResto();
    const { allows, approve } = useApproval();
    const live = useLiveOrders();
    const { toast } = useToast();
    const { confirm } = usePanelConfirm();
    const now = useNow();
    const [pendingId, setPendingId] = useState<string | null>(null);
    const [chargingId, setChargingId] = useState<string | null>(null);
    const [mobileColumn, setMobileColumn] = useState<Column>('new');

    const grouped = useMemo(() => {
        const result: Record<Column, RestoOrder[]> = { new: [], preparing: [], ready: [], done: [] };
        for (const order of live.orders) result[columnOf(order)].push(order);
        // Abiertos: el más antiguo primero (se atiende en orden de llegada).
        result.new.sort((a, b) => Number(a.held) - Number(b.held) || dueSince(a).localeCompare(dueSince(b)));
        result.preparing.sort((a, b) => dueSince(a).localeCompare(dueSince(b)));
        // Lo que falta llevar va antes que lo ya entregado.
        result.ready.sort((a, b) => Number(a.status === 'served') - Number(b.status === 'served') || dueSince(a).localeCompare(dueSince(b)));
        return result;
    }, [live.orders]);

    if (!activeLocation) return null;
    const locationId = activeLocation.id;
    const hasTables = activeLocation.settings.capabilities.hasTables;
    const hasDelivery = activeLocation.flags.delivery && activeLocation.settings.capabilities.hasDelivery;
    const settles = activeLocation.flags.settlement;
    const needsPayment = (order: RestoOrder) => settles && order.dueMinor > 0;

    async function run(order: RestoOrder, action: () => Promise<RestoResult<RestoOrder> | null>, success: string) {
        if (pendingId) return;
        setPendingId(order.id);
        const result = await action();
        setPendingId(null);
        if (!result) return;
        if (!result.ok) {
            const error = result.error as RestoApiError;
            toast(error.code === 'version_conflict' ? 'El pedido cambió en otro dispositivo; lo actualizamos.' : error.message, 'error');
            void live.refresh();
            return;
        }
        live.upsertOrder(result.data);
        toast(success, 'success');
    }

    type StatusAction = 'acceptOrder' | 'markOrderReady' | 'recallOrder' | 'serveOrder';
    const advance = (order: RestoOrder, action: StatusAction, success: string) =>
        void run(order, () => restoOrderingApi[action](locationId, order.id, order.version, createIdempotencyKey(action)), success);

    async function handleClose(order: RestoOrder) {
        const unpaid = needsPayment(order);
        const accepted = await confirm(unpaid ? {
            title: `¿Cerrar el pedido #${order.number} sin cobrar?`,
            message: 'No queda ningún cobro registrado por este pedido y la caja no lo suma.',
            confirmLabel: 'Cerrar sin cobrar',
            tone: 'danger',
        } : {
            title: `¿Cerrar el pedido #${order.number}?`,
            message: settles ? 'Ya está pagado. Al cerrarlo sale de la lista de abiertos.' : 'Úsalo cuando ya se entregó y se cobró.',
            confirmLabel: 'Cerrar pedido',
        });
        if (!accepted) return;
        await run(order, () => restoOrderingApi.closeOrder(locationId, order.id, order.version, unpaid, createIdempotencyKey('close-order')), `Pedido #${order.number} cerrado.`);
    }

    async function handleCancel(order: RestoOrder) {
        const accepted = await confirm({
            title: `¿Anular el pedido #${order.number}?`,
            message: 'El pedido queda anulado y no se puede reabrir.',
            confirmLabel: 'Anular',
            tone: 'danger',
        });
        if (!accepted) return;
        await run(order, () => approve('orders:cancel', `Anular el pedido #${order.number}`, (pin) => restoOrderingApi.cancelOrder(locationId, order.id, order.version, null, createIdempotencyKey('cancel-order'), pin)), `Pedido #${order.number} anulado.`);
    }

    const header = (
        <RestoPageHeader
            title="Pedidos"
            actions={<LiveIndicator />}
        />
    );

    if (live.status === 'loading') {
        return (
            <PanelPageFrame>
                {header}
                <div className="mt-4" role="status" aria-live="polite"><span className="sr-only">Cargando pedidos…</span><SkeletonList /></div>
            </PanelPageFrame>
        );
    }

    if (live.status === 'error') {
        return (
            <PanelPageFrame>
                {header}
                <PanelNotice tone="error" className="mt-4">{live.error?.message ?? 'No pudimos cargar los pedidos.'}</PanelNotice>
                <PanelButton className="mt-4" variant="secondary" onClick={() => void live.refresh()}>Reintentar</PanelButton>
            </PanelPageFrame>
        );
    }

    const noTablesYet = live.tables.length === 0;

    return (
        <PanelPageFrame>
            {header}

            {(!hasTables || noTablesYet) && !hasDelivery && !activeLocation.flags.pos ? (
                <div className="rp-surface rp-setup-hero mt-4 flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-4">
                        <span className="rp-empty-icon h-12! w-12! rounded-2xl!"><IconArmchair size={22} stroke={1.7} /></span>
                        <div>
                            <p className="font-semibold">{!hasTables ? 'Activa la atención en mesa' : 'Crea tus mesas'}</p>
                            <p className="text-sm text-fg-secondary">
                                {!hasTables
                                    ? 'Así tus clientes pueden pedir escaneando el QR de su mesa.'
                                    : 'Cada mesa tiene su QR; imprímelo y los pedidos llegan aquí.'}
                            </p>
                        </div>
                    </div>
                    <Link href={!hasTables ? settingsHref('como-opera') : '/panel/mesas'} className="rp-cta shrink-0">
                        {!hasTables ? 'Ir a Configuración' : 'Crear mesas'}
                    </Link>
                </div>
            ) : null}

            <div className="ro-tabs mt-4 flex lg:hidden" role="tablist" aria-label="Columnas de pedidos">
                {COLUMNS.map((column) => (
                    <button
                        key={column.id}
                        type="button"
                        role="tab"
                        aria-selected={mobileColumn === column.id}
                        className="ro-tab"
                        onClick={() => setMobileColumn(column.id)}
                    >
                        {column.short}
                        <span className="ro-tab-count">{grouped[column.id].length}</span>
                    </button>
                ))}
            </div>

            <div className="mt-4 grid gap-5 lg:mt-4 lg:grid-cols-3">
                {COLUMNS.map((column) => (
                    <section key={column.id} className={`ro-column ${column.id === 'done' ? 'lg:col-span-3 lg:mt-4' : ''} ${mobileColumn === column.id ? 'flex' : 'hidden lg:flex'}`} data-column={column.id} aria-label={column.title}>
                        <h2 className="hidden items-center justify-between px-1 lg:flex">
                            <span className="flex items-center gap-2 text-sm font-semibold">
                                {column.id === 'new' && live.newOrders > 0 ? <span className="ro-pulse" aria-hidden /> : null}
                                {column.title}
                            </span>
                            <span className="ro-tab-count">{grouped[column.id].length}</span>
                        </h2>
                        {grouped[column.id].length === 0 ? (
                            <div className="ro-empty">
                                <IconInbox size={22} stroke={1.5} />
                                <p>{column.empty}</p>
                            </div>
                        ) : (
                            <div className={`grid grid-cols-1 items-start gap-3 ${column.id === 'done' ? 'lg:grid-cols-3' : ''}`}>
                                {grouped[column.id].map((order) => (
                                    <OrderCard
                                        key={order.id}
                                        order={order}
                                        now={now}
                                        timezone={activeLocation.timezone}
                                        busy={pendingId === order.id}
                                        canCancel={allows('orders:cancel')}
                                        onAccept={() => advance(order, 'acceptOrder', `Pedido #${order.number} tomado.`)}
                                        onFire={() => void run(order, () => restoOrderingApi.fireOrder(locationId, order.id, createIdempotencyKey('fire-order')), `Pedido #${order.number} marchado.`)}
                                        onReady={() => advance(order, 'markOrderReady', `Pedido #${order.number} listo.`)}
                                        onRecall={() => advance(order, 'recallOrder', `Pedido #${order.number} de vuelta en preparación.`)}
                                        onServe={() => advance(order, 'serveOrder', `Pedido #${order.number} entregado.`)}
                                        onCharge={needsPayment(order) && can('payments:capture') ? () => setChargingId(order.id) : undefined}
                                        // Cerrar sin cobrar es dar la venta por perdida: solo quien administra.
                                        onClose={!needsPayment(order) || can('location:manage') ? () => void handleClose(order) : undefined}
                                        onPrint={() => void printKitchenTicket(activeLocation, order)}
                                        onCancel={() => void handleCancel(order)}
                                    />
                                ))}
                            </div>
                        )}
                    </section>
                ))}
            </div>

            <CheckoutModal
                open={chargingId !== null}
                location={activeLocation}
                orders={live.orders.filter((order) => order.id === chargingId)}
                onClose={() => setChargingId(null)}
            />
        </PanelPageFrame>
    );
}
