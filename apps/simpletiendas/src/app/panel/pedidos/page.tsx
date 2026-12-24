'use client';

import { dateKey, todayKey } from '@simple/utils';
import { useCallback, useEffect, useState } from 'react';
import { IconCheck, IconDownload, IconFileInvoice, IconMapPin, IconMessage, IconPrinter, IconTruck, IconX } from '@tabler/icons-react';
import type { TiendaOrderView } from '@simple/types';
import { PanelButton, PanelNotice, PanelPageHeader } from '@simple/ui/panel';
import { OrderChatBox } from '@/components/orders/order-chat-box';
import { openPrintableOrderDispatchLabel } from '@/lib/dispatch-label-print';
import { formatClp, orderStatusMeta, paymentMethodLabel } from '@/lib/format';
import { tiendasFetch } from '@/lib/tiendas-api';

const TABS = [
    { id: 'all', label: 'Todos' },
    { id: 'awaiting_transfer_review', label: 'Por confirmar pago' },
    { id: 'paid', label: 'Por preparar' },
    { id: 'shipped', label: 'Enviados' },
    { id: 'ready_for_pickup', label: 'Listos para retiro' },
    { id: 'delivered', label: 'Entregados' },
    { id: 'cancelled', label: 'Cancelados' },
];

export default function SellerOrdersPage() {
    const [tab, setTab] = useState('all');
    const [orders, setOrders] = useState<TiendaOrderView[]>([]);
    const [loading, setLoading] = useState(true);
    const [notice, setNotice] = useState('');
    const [trackingDrafts, setTrackingDrafts] = useState<Record<string, { courier: string; code: string }>>({});
    const [billingDrafts, setBillingDrafts] = useState<Record<string, { folio: string; url: string }>>({});
    const [openChatOrderId, setOpenChatOrderId] = useState<string | null>(null);
    const [openSiiOrderId, setOpenSiiOrderId] = useState<string | null>(null);

    const loadOrders = useCallback(async () => {
        setLoading(true);
        const res = await tiendasFetch<{ orders: TiendaOrderView[] }>(`/api/tiendas/panel/orders?status=${encodeURIComponent(tab)}`);
        if (res.ok && res.data) setOrders(res.data.orders);
        setLoading(false);
    }, [tab]);

    useEffect(() => {
        void loadOrders();
    }, [loadOrders]);

    const runOrderAction = async (
        orderId: string,
        action: 'approve_transfer' | 'mark_preparing' | 'mark_shipped' | 'mark_ready_pickup' | 'mark_delivered' | 'cancel',
        extra?: { courierName?: string; trackingCode?: string },
    ) => {
        setNotice('');
        const res = await tiendasFetch(`/api/tiendas/panel/orders/${orderId}/status`, {
            method: 'PATCH',
            body: JSON.stringify({ action, ...extra }),
        });
        if (!res.ok) {
            setNotice(res.error || 'No se pudo actualizar el pedido.');
            return;
        }
        void loadOrders();
    };

    const handleSaveSiiBilling = async (orderId: string, currentOrder: TiendaOrderView) => {
        const draft = billingDrafts[orderId] ?? {
            folio: currentOrder.billingDocument?.folio ?? '',
            url: currentOrder.billingDocument?.documentUrl ?? '',
        };
        setNotice('');
        const res = await tiendasFetch(`/api/tiendas/panel/orders/${encodeURIComponent(orderId)}/billing`, {
            method: 'PATCH',
            body: JSON.stringify({
                folio: draft.folio.trim() || null,
                documentUrl: draft.url.trim() || null,
            }),
        });
        if (!res.ok) {
            setNotice(res.error || 'No se pudo guardar el documento tributario.');
            return;
        }
        setOpenSiiOrderId(null);
        void loadOrders();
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
        <div className="space-y-5">
            <PanelPageHeader
                title="Ventas y despachos"
                description="Aprueba transferencias, genera seguimiento courier, adjunta boleta/factura SII e imprime etiquetas."
                actions={orders.length > 0 ? (
                    <PanelButton type="button" variant="secondary" size="sm" onClick={handleExportOrdersCsv}>
                        <IconDownload size={15} /> Exportar CSV
                    </PanelButton>
                ) : undefined}
            />

            <div className="flex flex-wrap gap-1.5">
                {TABS.map((t) => (
                    <button
                        key={t.id}
                        type="button"
                        onClick={() => setTab(t.id)}
                        className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                            tab === t.id
                                ? 'border-(--accent) bg-(--button-primary-bg) text-(--accent-contrast)'
                                : 'border-(--border) bg-(--surface) text-(--fg-muted) hover:text-(--fg)'
                        }`}
                    >
                        {t.label}
                    </button>
                ))}
            </div>

            {notice ? <PanelNotice tone="error">{notice}</PanelNotice> : null}

            {loading ? (
                <div className="rounded-2xl border border-(--border) bg-(--surface) p-8 text-sm text-(--fg-muted)">Cargando pedidos…</div>
            ) : orders.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-(--border) bg-(--surface) p-10 text-center text-sm text-(--fg-muted)">
                    No hay pedidos en esta bandeja.
                </div>
            ) : (
                <div className="space-y-4">
                    {orders.map((order) => {
                        const statusMeta = orderStatusMeta(order.status);
                        const draft = trackingDrafts[order.id] ?? {
                            courier: order.courierName ?? 'Bluexpress',
                            code: order.trackingCode ?? '',
                        };

                        return (
                            <div key={order.id} className="rounded-2xl border border-(--border) bg-(--surface) p-5">
                                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-(--border) pb-3">
                                    <div>
                                        <span className="text-sm font-bold">{order.orderNumber}</span>
                                        <span className="ml-2 text-xs text-(--fg-muted)">
                                            · {new Date(order.createdAt).toLocaleString('es-CL')}
                                        </span>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-2">
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setOpenSiiOrderId((prev) => (prev === order.id ? null : order.id))
                                            }
                                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-(--border) bg-(--bg) px-2.5 text-xs font-semibold text-(--fg) hover:border-(--accent) hover:text-(--accent-ink)"
                                        >
                                            <IconFileInvoice size={14} />{' '}
                                            {order.billingDocument?.folio
                                                ? `SII #${order.billingDocument.folio}`
                                                : order.billingDocument?.type === 'factura'
                                                    ? 'Emitir Factura'
                                                    : 'Boleta SII'}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => openPrintableOrderDispatchLabel(order)}
                                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-(--border) bg-(--bg) px-2.5 text-xs font-semibold text-(--fg) hover:border-(--accent) hover:text-(--accent-ink)"
                                        >
                                            <IconPrinter size={14} /> Etiqueta PDF
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setOpenChatOrderId((prev) => (prev === order.id ? null : order.id))
                                            }
                                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-(--border) bg-(--bg) px-2.5 text-xs font-semibold text-(--fg) hover:border-(--accent) hover:text-(--accent-ink)"
                                        >
                                            <IconMessage size={14} /> Mensajes
                                        </button>
                                        <span className="rounded-full bg-(--accent-subtle) px-3 py-1 text-xs font-semibold text-(--accent-ink)">
                                            {statusMeta.label}
                                        </span>
                                    </div>
                                </div>

                                <div className="mt-3 grid grid-cols-1 gap-4 text-xs sm:grid-cols-2">
                                    <div>
                                        <p className="font-semibold text-(--fg)">Comprador verificado:</p>
                                        <p className="text-(--fg-muted)">{order.buyerName} · {order.buyerEmail}</p>
                                        {order.buyerPhone ? <p className="text-(--fg-muted)">Tel/WhatsApp: {order.buyerPhone}</p> : null}
                                        <p className="mt-1 text-(--fg-muted)">Pago: {paymentMethodLabel(order.paymentMethod)}</p>
                                        {order.billingDocument?.type === 'factura' ? (
                                            <p className="mt-1 rounded-lg bg-(--accent-soft) px-2 py-1 text-2xs text-(--accent-ink)">
                                                <strong>Solicita Factura SII:</strong> RUT {order.billingDocument.taxId} · {order.billingDocument.legalName}
                                                {order.billingDocument.giro ? ` (${order.billingDocument.giro})` : ''}
                                            </p>
                                        ) : null}
                                        {order.transferReference ? (
                                            <p className="mt-1 font-semibold text-(--accent-ink)">
                                                Ref. transferencia: {order.transferReference}{' '}
                                                {order.transferReceiptUrl ? (
                                                    <a href={order.transferReceiptUrl} target="_blank" rel="noreferrer" className="underline">
                                                        (Ver comprobante)
                                                    </a>
                                                ) : null}
                                            </p>
                                        ) : null}
                                    </div>

                                    <div>
                                        <p className="font-semibold text-(--fg)">
                                            {order.deliveryMethod === 'shipping' ? 'Despacho a domicilio:' : 'Retiro presencial en tienda'}
                                        </p>
                                        {order.shippingAddress ? (
                                            <p className="text-(--fg-muted)">
                                                {order.shippingAddress.addressLine1} {order.shippingAddress.addressLine2 ?? ''},{' '}
                                                {order.shippingAddress.communeName}, {order.shippingAddress.regionName}
                                            </p>
                                        ) : null}
                                        <p className="mt-1 text-sm font-bold text-(--fg)">
                                            Total: {formatClp(order.totalClp)} <span className="text-2xs font-normal text-(--accent-ink)">(0% comisión)</span>
                                        </p>
                                    </div>
                                </div>

                                <div className="mt-3 rounded-xl bg-(--bg-subtle) p-3 text-xs">
                                    {order.items.map((it) => (
                                        <div key={it.id} className="flex justify-between py-0.5">
                                            <span>
                                                {it.quantity}× {it.titleSnapshot} {it.variantSnapshot ? `(${it.variantSnapshot})` : ''}
                                            </span>
                                            <span className="font-semibold">{formatClp(it.lineTotalClp)}</span>
                                        </div>
                                    ))}
                                </div>

                                {order.paymentStatus === 'refund_required' ? (
                                    <div className="mt-3">
                                        <PanelNotice tone="warning">
                                            Este pedido está cancelado, pero recibiste su pago. Devuelve {formatClp(order.totalClp)} desde tu cuenta de Mercado Pago y no lo despaches.
                                        </PanelNotice>
                                    </div>
                                ) : null}

                                {/* Acciones en 1 clic */}
                                {!['cancelled', 'refunded', 'delivered'].includes(order.status) ? (
                                    <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-(--border) pt-3">
                                        {order.paymentMethod === 'bank_transfer' && ['pending_payment', 'awaiting_transfer_review'].includes(order.status) ? (
                                            <PanelButton
                                                type="button"
                                                variant="primary"
                                                onClick={() => void runOrderAction(order.id, 'approve_transfer')}
                                                className="h-9 px-3.5 text-xs"
                                            >
                                                <IconCheck size={14} className="mr-1" /> Aprobar transferencia
                                            </PanelButton>
                                        ) : null}

                                        {order.deliveryMethod === 'shipping' && ['paid', 'preparing'].includes(order.status) ? (
                                            <div className="flex flex-wrap items-center gap-2">
                                                <select aria-label="Empresa de despacho"
                                                    value={draft.courier}
                                                    onChange={(e) =>
                                                        setTrackingDrafts((prev) => ({
                                                            ...prev,
                                                            [order.id]: { ...draft, courier: e.target.value },
                                                        }))
                                                    }
                                                    className="form-select h-9 rounded-lg border border-(--border) bg-(--bg) px-2.5 text-xs"
                                                >
                                                    <option>Bluexpress</option>
                                                    <option>Starken</option>
                                                    <option>Chilexpress</option>
                                                    <option>CorreosChile</option>
                                                    <option>Despacho propio</option>
                                                </select>
                                                <input
                                                    type="text"
                                                    value={draft.code}
                                                    onChange={(e) =>
                                                        setTrackingDrafts((prev) => ({
                                                            ...prev,
                                                            [order.id]: { ...draft, code: e.target.value },
                                                        }))
                                                    }
                                                    placeholder="Código de seguimiento"
                                                    className="h-9 rounded-lg border border-(--border) bg-(--bg) px-3 text-xs"
                                                />
                                                <PanelButton
                                                    type="button"
                                                    variant="primary"
                                                    onClick={() =>
                                                        void runOrderAction(order.id, 'mark_shipped', {
                                                            courierName: draft.courier,
                                                            trackingCode: draft.code,
                                                        })
                                                    }
                                                    className="h-9 px-3.5 text-xs"
                                                >
                                                    <IconTruck size={14} className="mr-1" /> Marcar enviado
                                                </PanelButton>
                                            </div>
                                        ) : null}

                                        {order.deliveryMethod === 'pickup' && ['paid', 'preparing'].includes(order.status) ? (
                                            <PanelButton
                                                type="button"
                                                variant="primary"
                                                onClick={() => void runOrderAction(order.id, 'mark_ready_pickup')}
                                                className="h-9 px-3.5 text-xs"
                                            >
                                                <IconMapPin size={14} className="mr-1" /> Listo para retiro
                                            </PanelButton>
                                        ) : null}

                                        {['shipped', 'ready_for_pickup'].includes(order.status) ? (
                                            <PanelButton
                                                type="button"
                                                variant="primary"
                                                onClick={() => void runOrderAction(order.id, 'mark_delivered')}
                                                className="h-9 px-3.5 text-xs"
                                            >
                                                <IconCheck size={14} className="mr-1" /> Marcar entregado
                                            </PanelButton>
                                        ) : null}

                                        <button
                                            type="button"
                                            onClick={() => void runOrderAction(order.id, 'cancel')}
                                            className="ml-auto inline-flex h-9 items-center gap-1 rounded-lg border border-(--border) px-3 text-xs font-medium text-error hover:bg-error-subtle"
                                        >
                                            <IconX size={14} /> Cancelar (repone stock)
                                        </button>
                                    </div>
                                ) : null}

                                {openSiiOrderId === order.id ? (
                                    <div className="mt-4 rounded-xl border border-(--accent-border) bg-(--bg-subtle) p-3.5 text-xs">
                                        <p className="mb-2 font-bold text-(--fg)">
                                            Adjuntar {order.billingDocument?.type === 'factura' ? 'Factura Electrónica' : 'Boleta Electrónica'} SII
                                        </p>
                                        <div className="flex flex-wrap items-center gap-2">
                                            <input
                                                type="text"
                                                value={
                                                    billingDrafts[order.id]?.folio
                                                    ?? order.billingDocument?.folio
                                                    ?? ''
                                                }
                                                onChange={(e) =>
                                                    setBillingDrafts((prev) => ({
                                                        ...prev,
                                                        [order.id]: {
                                                            folio: e.target.value,
                                                            url: prev[order.id]?.url ?? order.billingDocument?.documentUrl ?? '',
                                                        },
                                                    }))
                                                }
                                                placeholder="N° Folio SII (ej: 4821)"
                                                className="h-9 w-40 rounded-lg border border-(--border) bg-(--surface) px-3"
                                            />
                                            <input
                                                type="url"
                                                value={
                                                    billingDrafts[order.id]?.url
                                                    ?? order.billingDocument?.documentUrl
                                                    ?? ''
                                                }
                                                onChange={(e) =>
                                                    setBillingDrafts((prev) => ({
                                                        ...prev,
                                                        [order.id]: {
                                                            folio: prev[order.id]?.folio ?? order.billingDocument?.folio ?? '',
                                                            url: e.target.value,
                                                        },
                                                    }))
                                                }
                                                placeholder="Enlace PDF de boleta/factura (https://...)"
                                                className="h-9 min-w-52 flex-1 rounded-lg border border-(--border) bg-(--surface) px-3"
                                            />
                                            <PanelButton
                                                type="button"
                                                variant="primary"
                                                onClick={() => void handleSaveSiiBilling(order.id, order)}
                                                className="h-9 px-4 text-xs"
                                            >
                                                Guardar documento
                                            </PanelButton>
                                        </div>
                                    </div>
                                ) : null}

                                {openChatOrderId === order.id ? (
                                    <div className="mt-4">
                                        <OrderChatBox
                                            orderId={order.id}
                                            viewerRole="seller"
                                            counterpartName={order.buyerName}
                                        />
                                    </div>
                                ) : null}
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
