'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { IconArmchair, IconInbox } from '@tabler/icons-react';
import { PanelButton, PanelNotice, PanelPageFrame, SkeletonList, usePanelConfirm, useToast } from '@simple/ui/panel';
import { isOpenOrder, useLiveOrders } from '@/components/live-orders-context';
import { LiveIndicator } from '@/components/orders/live-indicator';
import { OrderCard } from '@/components/orders/order-card';
import { useNow } from '@/components/orders/use-now';
import { useResto } from '@/components/resto-context';
import { RestoPageHeader } from '@/components/ui/resto-page-header';
import { createIdempotencyKey, restoOrderingApi, type RestoApiError, type RestoOrder, type RestoResult } from '@/lib/resto-api';

type Column = 'new' | 'active' | 'done';

const COLUMNS: Array<{ id: Column; title: string; empty: string }> = [
    { id: 'new', title: 'Nuevos', empty: 'Los pedidos que lleguen desde las mesas aparecen aquí.' },
    { id: 'active', title: 'En curso', empty: 'Cuando tomes un pedido, pasa a esta columna.' },
    { id: 'done', title: 'Cerrados hoy', empty: 'Aún no cierras pedidos hoy.' },
];

function columnOf(order: RestoOrder): Column {
    if (order.status === 'received') return 'new';
    return isOpenOrder(order) ? 'active' : 'done';
}

export default function PedidosPage() {
    const { activeLocation, can } = useResto();
    const live = useLiveOrders();
    const { toast } = useToast();
    const { confirm } = usePanelConfirm();
    const now = useNow();
    const [pendingId, setPendingId] = useState<string | null>(null);
    const [mobileColumn, setMobileColumn] = useState<Column>('new');

    const grouped = useMemo(() => {
        const result: Record<Column, RestoOrder[]> = { new: [], active: [], done: [] };
        for (const order of live.orders) result[columnOf(order)].push(order);
        // Nuevos y en curso: el más antiguo primero (se atiende en orden de llegada).
        result.new.sort((a, b) => a.placedAt.localeCompare(b.placedAt));
        result.active.sort((a, b) => a.placedAt.localeCompare(b.placedAt));
        return result;
    }, [live.orders]);

    if (!activeLocation) return null;
    const locationId = activeLocation.id;
    const hasTables = activeLocation.settings.capabilities.hasTables;

    async function run(order: RestoOrder, action: () => Promise<RestoResult<RestoOrder>>, success: string) {
        if (pendingId) return;
        setPendingId(order.id);
        const result = await action();
        setPendingId(null);
        if (!result.ok) {
            const error = result.error as RestoApiError;
            toast(error.code === 'version_conflict' ? 'El pedido cambió en otro dispositivo; lo actualizamos.' : error.message, 'error');
            void live.refresh();
            return;
        }
        live.upsertOrder(result.data);
        toast(success, 'success');
    }

    async function handleClose(order: RestoOrder) {
        const accepted = await confirm({
            title: `¿Cerrar el pedido #${order.number}?`,
            message: 'Úsalo cuando ya se entregó y se cobró. El cobro dentro de SimpleResto llega en una próxima etapa.',
            confirmLabel: 'Cerrar pedido',
        });
        if (!accepted) return;
        await run(order, () => restoOrderingApi.closeOrder(locationId, order.id, order.version, createIdempotencyKey('close-order')), `Pedido #${order.number} cerrado.`);
    }

    async function handleCancel(order: RestoOrder) {
        const accepted = await confirm({
            title: `¿Anular el pedido #${order.number}?`,
            message: 'El pedido queda anulado y no se puede reabrir.',
            confirmLabel: 'Anular',
            tone: 'danger',
        });
        if (!accepted) return;
        await run(order, () => restoOrderingApi.cancelOrder(locationId, order.id, order.version, null, createIdempotencyKey('cancel-order')), `Pedido #${order.number} anulado.`);
    }

    const header = (
        <RestoPageHeader
            eyebrow={<>Pedidos · {activeLocation.name}</>}
            title="Pedidos"
            description="Lo que piden tus mesas, en el orden en que llega."
            actions={<LiveIndicator />}
        />
    );

    if (live.status === 'loading') {
        return (
            <PanelPageFrame>
                {header}
                <div className="mt-8" role="status" aria-live="polite"><span className="sr-only">Cargando pedidos…</span><SkeletonList /></div>
            </PanelPageFrame>
        );
    }

    if (live.status === 'error') {
        return (
            <PanelPageFrame>
                {header}
                <PanelNotice tone="error" className="mt-8">{live.error?.message ?? 'No pudimos cargar los pedidos.'}</PanelNotice>
                <PanelButton className="mt-4" variant="secondary" onClick={() => void live.refresh()}>Reintentar</PanelButton>
            </PanelPageFrame>
        );
    }

    const noTablesYet = live.tables.length === 0;

    return (
        <PanelPageFrame>
            {header}

            {!hasTables || noTablesYet ? (
                <div className="rp-surface rp-setup-hero mt-8 flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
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
                    <Link href={!hasTables ? '/panel/ajustes' : '/panel/mesas'} className="rp-cta shrink-0">
                        {!hasTables ? 'Ir a Ajustes' : 'Crear mesas'}
                    </Link>
                </div>
            ) : null}

            <div className="ro-tabs mt-8 flex lg:hidden" role="tablist" aria-label="Columnas de pedidos">
                {COLUMNS.map((column) => (
                    <button
                        key={column.id}
                        type="button"
                        role="tab"
                        aria-selected={mobileColumn === column.id}
                        className="ro-tab"
                        onClick={() => setMobileColumn(column.id)}
                    >
                        {column.title.replace(' hoy', '')}
                        <span className="ro-tab-count">{grouped[column.id].length}</span>
                    </button>
                ))}
            </div>

            <div className="mt-4 grid gap-5 lg:mt-8 lg:grid-cols-3">
                {COLUMNS.map((column) => (
                    <section key={column.id} className={`ro-column ${mobileColumn === column.id ? 'flex' : 'hidden lg:flex'}`} data-column={column.id} aria-label={column.title}>
                        <h2 className="hidden items-center justify-between px-1 lg:flex">
                            <span className="flex items-center gap-2 text-sm font-semibold">
                                {column.id === 'new' && grouped.new.length > 0 ? <span className="ro-pulse" aria-hidden /> : null}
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
                            <div className="grid gap-3">
                                {grouped[column.id].map((order) => (
                                    <OrderCard
                                        key={order.id}
                                        order={order}
                                        now={now}
                                        timezone={activeLocation.timezone}
                                        busy={pendingId === order.id}
                                        canCancel={can('orders:cancel')}
                                        onAccept={() => void run(order, () => restoOrderingApi.acceptOrder(locationId, order.id, order.version, createIdempotencyKey('accept-order')), `Pedido #${order.number} tomado.`)}
                                        onClose={() => void handleClose(order)}
                                        onCancel={() => void handleCancel(order)}
                                    />
                                ))}
                            </div>
                        )}
                    </section>
                ))}
            </div>
        </PanelPageFrame>
    );
}
