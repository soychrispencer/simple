'use client';

import { useCallback, useEffect, useState } from 'react';
import { IconDownload } from '@tabler/icons-react';
import type { TiendaOrderView } from '@simple/types';
import { SimpleLoading } from '@simple/ui/layout';
import { PanelEmptyState, PanelNotice, PanelPageHeader, usePanelConfirm } from '@simple/ui/panel';
import { dateKey, todayKey } from '@simple/utils';
import { SellerOrderCard, type OrderAction } from '@/components/orders/seller-order-card';
import { tiendasFetch } from '@/lib/tiendas-api';

const TABS = [
    { id: 'all', label: 'Todas' },
    { id: 'awaiting_transfer_review', label: 'Revisar pago' },
    { id: 'paid', label: 'Por preparar' },
    { id: 'shipped', label: 'Enviadas' },
    { id: 'ready_for_pickup', label: 'Por retirar' },
    { id: 'delivered', label: 'Entregadas' },
    { id: 'cancelled', label: 'Canceladas' },
];

export default function SellerOrdersPage() {
    const [tab, setTab] = useState('all');
    const [orders, setOrders] = useState<TiendaOrderView[]>([]);
    const [loading, setLoading] = useState(true);
    const [notice, setNotice] = useState('');
    const { confirm } = usePanelConfirm();

    const loadOrders = useCallback(async () => {
        setLoading(true);
        const res = await tiendasFetch<{ orders: TiendaOrderView[] }>(`/api/tiendas/panel/orders?status=${encodeURIComponent(tab)}`);
        if (res.ok && res.data) setOrders(res.data.orders);
        setLoading(false);
    }, [tab]);

    useEffect(() => {
        void loadOrders();
    }, [loadOrders]);

    const runOrderAction = async (orderId: string, action: OrderAction, extra?: { courierName?: string; trackingCode?: string }) => {
        setNotice('');
        const res = await tiendasFetch(`/api/tiendas/panel/orders/${orderId}/status`, {
            method: 'PATCH',
            body: JSON.stringify({ action, ...extra }),
        });
        if (!res.ok) {
            setNotice(res.error || 'No pudimos actualizar el pedido.');
            return;
        }
        void loadOrders();
    };

    const saveDocument = async (orderId: string, folio: string, documentUrl: string) => {
        setNotice('');
        const res = await tiendasFetch(`/api/tiendas/panel/orders/${encodeURIComponent(orderId)}/billing`, {
            method: 'PATCH',
            body: JSON.stringify({
                folio: folio.trim() || null,
                documentUrl: documentUrl.trim() || null,
            }),
        });
        if (!res.ok) {
            setNotice(res.error || 'No pudimos guardar el documento.');
            return false;
        }
        void loadOrders();
        return true;
    };

    const cancelOrder = async (order: TiendaOrderView) => {
        const confirmed = await confirm({
            title: `¿Cancelar el pedido ${order.orderNumber}?`,
            message: 'Los productos vuelven a tu stock. Si ya te pagaron, tendrás que devolver el dinero.',
            confirmLabel: 'Cancelar pedido',
            cancelLabel: 'Volver',
            tone: 'danger',
        });
        if (confirmed) await runOrderAction(order.id, 'cancel');
    };

    const handleExportOrdersCsv = () => {
        const escCell = (v: string | number | null | undefined) => {
            const s = String(v ?? '');
            return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
        };
        const header = ['orden', 'fecha', 'comprador', 'email', 'estado', 'pago', 'entrega', 'total_clp', 'documento_sii', 'folio_sii'].join(',');
        const lines = orders.map((o) =>
            [
                escCell(o.orderNumber),
                escCell(dateKey(new Date(o.createdAt))),
                escCell(o.buyerName),
                escCell(o.buyerEmail),
                escCell(o.status),
                escCell(o.paymentMethod),
                escCell(o.deliveryMethod),
                o.totalClp,
                escCell(o.billingDocument?.type ?? 'boleta'),
                escCell(o.billingDocument?.folio ?? ''),
            ].join(','),
        );
        const blob = new Blob([`\uFEFF${[header, ...lines].join('\n')}`], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `ventas-simpletiendas-${todayKey()}.csv`;
        a.click();
        URL.revokeObjectURL(url);
    };

    return (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
            <PanelPageHeader
                title="Ventas"
                actions={orders.length > 0 ? (
                    <button type="button" className="simple-round" onClick={handleExportOrdersCsv} aria-label="Descargar planilla"><IconDownload size={20} /></button>
                ) : undefined}
            />

            <div className="simple-scroll-row" role="group" aria-label="Estado">
                {TABS.map((item) => (
                    <button key={item.id} type="button" className="simple-chip" aria-pressed={tab === item.id} onClick={() => setTab(item.id)}>{item.label}</button>
                ))}
            </div>

            {notice ? <PanelNotice tone="error">{notice}</PanelNotice> : null}

            {loading && orders.length === 0 ? <SimpleLoading /> : orders.length === 0 ? (
                <PanelEmptyState title={tab === 'all' ? 'Aún no tienes ventas' : 'Nada por aquí'} description={tab === 'all' ? 'Comparte tu tienda para recibir la primera.' : 'No hay ventas en este estado.'} />
            ) : (
                <ul className="grid gap-4">
                    {orders.map((order) => (
                        <li key={order.id}>
                            <SellerOrderCard order={order} onAction={(action, extra) => runOrderAction(order.id, action, extra)} onCancel={() => cancelOrder(order)} onSaveDocument={(folio, url) => saveDocument(order.id, folio, url)} />
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}
