'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import {
    IconAlertTriangle,
    IconArrowRight,
    IconCheck,
    IconCreditCard,
    IconExternalLink,
    IconFileInvoice,
    IconPhotoPlus,
    IconShieldCheck,
    IconShoppingBag,
    IconStarFilled,
    IconTruck,
} from '@tabler/icons-react';
import type { TiendaOrderView } from '@simple/types';
import { PanelButton, PanelNotice } from '@simple/ui/panel';
import { OrderChatBox } from '@/components/orders/order-chat-box';
import { useCart } from '@/context/cart-context';
import { trackPurchaseOnce } from '@/lib/analytics';
import { formatClp, orderStatusMeta, paymentMethodLabel } from '@/lib/format';
import { tiendasFetch, uploadTiendaImage } from '@/lib/tiendas-api';

const TIMELINE_STEPS = ['Pedido creado', 'Pago confirmado', 'Preparando', 'En camino / Retiro', 'Entregado'];

export default function BuyerOrderDetailPage() {
    const params = useParams<{ orderId: string }>();
    const { groupsByStore } = useCart();
    const [order, setOrder] = useState<TiendaOrderView | null>(null);
    const [loading, setLoading] = useState(true);
    const [notice, setNotice] = useState('');

    // Transferencia
    const [transferRef, setTransferRef] = useState('');
    const [receiptUrl, setReceiptUrl] = useState('');
    const [sendingProof, setSendingProof] = useState(false);
    const [proofError, setProofError] = useState('');

    // Reseña
    const [rating, setRating] = useState(5);
    const [comment, setComment] = useState('');
    const [sendingReview, setSendingReview] = useState(false);

    // Reporte
    const [reportOpen, setReportOpen] = useState(false);
    const [reportReason, setReportReason] = useState('Demora excesiva o falta de respuesta de la tienda');
    const [reportDetails, setReportDetails] = useState('');
    const [reportSent, setReportSent] = useState(false);

    const loadOrder = useCallback(async () => {
        if (!params?.orderId) return;
        const res = await tiendasFetch<{ order: TiendaOrderView }>(`/api/tiendas/my-orders/${encodeURIComponent(params.orderId)}`);
        if (res.ok && res.data?.order) {
            const ord = res.data.order;
            setOrder(ord);
            setTransferRef(ord.transferReference ?? '');
            setReceiptUrl(ord.transferReceiptUrl ?? '');
            const createdMs = new Date(ord.createdAt).getTime();
            if (Number.isFinite(createdMs) && Date.now() - createdMs < 15 * 60 * 1000) {
                trackPurchaseOnce({
                    orderId: ord.id,
                    orderNumber: ord.orderNumber,
                    valueClp: ord.totalClp,
                    storeName: ord.storeName,
                    items: ord.items.map((it) => ({
                        id: it.productId || it.id,
                        name: it.titleSnapshot,
                        priceClp: it.unitPriceClp,
                        quantity: it.quantity,
                        storeName: ord.storeName,
                    })),
                });
            }
        }
        setLoading(false);
    }, [params?.orderId]);

    useEffect(() => {
        void loadOrder();
    }, [loadOrder]);

    const handleUploadReceipt = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const res = await uploadTiendaImage(file, 'cover');
        if (res.ok && res.data?.url) setReceiptUrl(res.data.url);
    };

    const handleSubmitProof = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!order || !transferRef.trim()) return;
        setProofError('');
        setSendingProof(true);
        const res = await tiendasFetch<{ order: TiendaOrderView }>(`/api/tiendas/my-orders/${order.id}/transfer-proof`, {
            method: 'POST',
            body: JSON.stringify({
                transferReference: transferRef.trim(),
                transferReceiptUrl: receiptUrl || null,
            }),
        });
        setSendingProof(false);
        if (res.ok && res.data?.order) {
            setOrder(res.data.order);
            setNotice('Comprobante enviado a la tienda para validación.');
        } else {
            setProofError(res.error || 'No pudimos enviar el comprobante.');
            void loadOrder();
        }
    };

    const handleConfirmDelivery = async () => {
        if (!order) return;
        const res = await tiendasFetch<{ order: TiendaOrderView }>(`/api/tiendas/my-orders/${order.id}/confirm-delivery`, {
            method: 'POST',
        });
        if (res.ok && res.data?.order) {
            setOrder(res.data.order);
            setNotice('¡Gracias por confirmar la recepción de tu pedido!');
        }
    };

    const handleSubmitReview = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!order) return;
        setSendingReview(true);
        const res = await tiendasFetch(`/api/tiendas/my-orders/${order.id}/review`, {
            method: 'POST',
            body: JSON.stringify({ rating, comment }),
        });
        setSendingReview(false);
        if (res.ok) {
            setNotice('Tu calificación verificada fue publicada.');
            void loadOrder();
        }
    };

    const handleSendReport = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!order) return;
        const res = await tiendasFetch('/api/tiendas/reports', {
            method: 'POST',
            body: JSON.stringify({
                targetType: 'order',
                storeId: order.storeId,
                orderId: order.id,
                reason: reportReason,
                details: reportDetails,
            }),
        });
        if (res.ok) setReportSent(true);
    };

    if (loading) {
        return <div className="rounded-2xl border border-(--border) bg-(--surface) p-8 text-sm text-(--fg-muted)">Cargando pedido…</div>;
    }

    if (!order) {
        return <div className="rounded-2xl border border-(--border) bg-(--surface) p-8 text-sm">Pedido no encontrado.</div>;
    }

    const meta = orderStatusMeta(order.status);
    const nextPendingStore = groupsByStore[0] ?? null;

    return (
        <div className="space-y-5">
            {notice ? <PanelNotice tone="success">{notice}</PanelNotice> : null}
            {proofError ? <PanelNotice tone="error">{proofError}</PanelNotice> : null}

            {nextPendingStore ? (
                <div className="flex flex-col justify-between gap-3 rounded-2xl border border-(--accent-border) bg-(--accent-soft) p-5 sm:flex-row sm:items-center">
                    <div className="flex items-start gap-3">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-(--button-primary-bg) text-(--accent-contrast)">
                            <IconShoppingBag size={20} />
                        </span>
                        <div className="text-xs">
                            <p className="text-sm font-bold text-(--fg)">
                                Te {groupsByStore.length === 1 ? 'queda 1 vitrina pendiente' : `quedan ${groupsByStore.length} vitrinas pendientes`} en Mi Bolsa
                            </p>
                            <p className="mt-0.5 text-(--fg-muted)">
                                Siguiente pedido: <strong>{nextPendingStore.storeName}</strong> ({formatClp(nextPendingStore.subtotalClp)}) · Tus datos de entrega ya están pre-cargados.
                            </p>
                        </div>
                    </div>
                    <Link
                        href={`/checkout/${nextPendingStore.storeId}`}
                        className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-(--button-primary-bg) px-4 text-xs font-bold text-(--accent-contrast) shadow-sm hover:opacity-95"
                    >
                        Continuar pago en 1 clic <IconArrowRight size={15} />
                    </Link>
                </div>
            ) : null}

            <div className="rounded-2xl border border-(--border) bg-(--surface) p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                        <h1 className="type-page-title">Pedido {order.orderNumber}</h1>
                        <p className="text-xs text-(--fg-muted)">
                            Tienda:{' '}
                            <Link href={`/tienda/${order.storeSlug}`} className="inline-flex items-center gap-1 font-semibold text-(--accent-ink) hover:underline">
                                {order.storeName} {order.storeIsVerified ? <IconShieldCheck size={14} /> : null}
                            </Link>
                        </p>
                    </div>
                    <span className="rounded-full bg-(--accent-subtle) px-3.5 py-1 text-xs font-semibold text-(--accent-ink)">
                        {meta.label}
                    </span>
                </div>

                {/* Línea de tiempo */}
                {meta.stepIndex >= 0 ? (
                    <div className="mt-6 grid grid-cols-5 gap-2 text-center text-2xs">
                        {TIMELINE_STEPS.map((label, idx) => {
                            const done = idx <= meta.stepIndex;
                            return (
                                <div key={label} className="flex flex-col items-center gap-1.5">
                                    <span
                                        className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${
                                            done ? 'bg-(--button-primary-bg) text-(--accent-contrast)' : 'bg-(--bg-subtle) text-(--fg-muted)'
                                        }`}
                                    >
                                        {done ? <IconCheck size={13} /> : idx + 1}
                                    </span>
                                    <span className={done ? 'font-semibold text-(--fg)' : 'text-(--fg-muted)'}>{label}</span>
                                </div>
                            );
                        })}
                    </div>
                ) : null}

                {order.paymentStatus === 'refund_required' ? (
                    <div className="mt-5">
                        <PanelNotice tone="warning">
                            Este pedido está cancelado, pero tu pago de {formatClp(order.totalClp)} fue aprobado. {order.storeName} debe devolverte el dinero.
                        </PanelNotice>
                    </div>
                ) : order.paymentStatus === 'expired' ? (
                    <div className="mt-5">
                        <PanelNotice tone="neutral">
                            Venció el plazo de pago y liberamos los productos. Si todavía los quieres, puedes volver a comprarlos.
                        </PanelNotice>
                    </div>
                ) : null}

                {/* Botón Mercado Pago si quedó pendiente */}
                {order.paymentMethod === 'mercadopago' && order.status === 'pending_payment' && order.mpCheckoutUrl ? (
                    <div className="mt-5 rounded-xl border border-(--accent-border) bg-(--accent-soft) p-4">
                        <a
                            href={order.mpCheckoutUrl}
                            className="inline-flex h-10 items-center gap-2 rounded-xl bg-(--button-primary-bg) px-5 text-xs font-semibold text-(--accent-contrast)"
                        >
                            <IconCreditCard size={16} /> Completar pago en Mercado Pago
                        </a>
                        <p className="mt-2 text-xs text-(--fg-muted)">Tienes 1 hora desde la compra para pagar. Después se liberan los productos.</p>
                    </div>
                ) : null}

                {/* Datos de transferencia bancaria + subida de comprobante */}
                {order.paymentMethod === 'bank_transfer' && order.bankTransferDetails && order.status !== 'cancelled' ? (
                    <div className="mt-5 space-y-3 rounded-xl border border-(--border) bg-(--bg-subtle) p-4 text-xs">
                        <p className="font-bold text-(--fg)">Datos de transferencia directa a {order.storeName}:</p>
                        <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                            <p>Banco: <strong>{order.bankTransferDetails.bankName}</strong></p>
                            <p>Tipo: <strong>{order.bankTransferDetails.accountType}</strong></p>
                            <p>Cuenta: <strong>{order.bankTransferDetails.accountNumber}</strong></p>
                            <p>RUT: <strong>{order.bankTransferDetails.holderTaxId}</strong></p>
                            <p className="sm:col-span-2">Titular: <strong>{order.bankTransferDetails.holderName}</strong></p>
                        </div>

                        {order.status === 'pending_payment' ? (
                            <p className="text-(--fg-muted)">Tienes 48 horas desde la compra para transferir e informarlo aquí. Después se liberan los productos.</p>
                        ) : null}
                        {['pending_payment', 'awaiting_transfer_review'].includes(order.status) ? (
                            <form onSubmit={handleSubmitProof} className="flex flex-wrap items-center gap-2 pt-2">
                                <input
                                    type="text"
                                    required
                                    value={transferRef}
                                    onChange={(e) => setTransferRef(e.target.value)}
                                    placeholder="N° comprobante o transferencia"
                                    className="h-9 flex-1 rounded-lg border border-(--border) bg-(--surface) px-3 text-xs"
                                />
                                <label className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-lg border border-(--border) bg-(--surface) px-3 text-xs font-semibold">
                                    <IconPhotoPlus size={15} /> {receiptUrl ? 'Foto cargada' : 'Subir captura'}
                                    <input type="file" accept="image/*" onChange={handleUploadReceipt} className="hidden" />
                                </label>
                                <PanelButton type="submit" variant="primary" disabled={sendingProof} className="h-9 px-4 text-xs">
                                    {sendingProof ? 'Enviando…' : 'Informar transferencia'}
                                </PanelButton>
                            </form>
                        ) : null}
                    </div>
                ) : null}

                {/* Tracking con link automático a courier chileno */}
                {order.trackingCode ? (
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-(--accent-soft) p-3.5 text-xs">
                        <span className="inline-flex items-center gap-2">
                            <IconTruck size={18} className="text-(--accent-ink)" />
                            <span>
                                Despachado vía <strong>{order.courierName || 'Courier'}</strong> · Código:{' '}
                                <strong className="font-mono">{order.trackingCode}</strong>
                            </span>
                        </span>
                        {order.trackingUrl ? (
                            <a
                                href={order.trackingUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 rounded-lg bg-(--button-primary-bg) px-3 py-1.5 font-bold text-(--accent-contrast) hover:opacity-95"
                            >
                                Seguir envío en {order.courierName || 'courier'} <IconExternalLink size={13} />
                            </a>
                        ) : null}
                    </div>
                ) : null}

                {/* Documento Tributario SII */}
                {order.billingDocument?.folio || order.billingDocument?.documentUrl ? (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-(--border) bg-(--bg-subtle) p-3.5 text-xs">
                        <span className="inline-flex items-center gap-2">
                            <IconFileInvoice size={17} className="text-(--accent-ink)" />
                            <span>
                                {order.billingDocument.type === 'factura' ? 'Factura Electrónica SII' : 'Boleta Electrónica SII'}
                                {order.billingDocument.folio ? ` · Folio #${order.billingDocument.folio}` : ''}
                            </span>
                        </span>
                        {order.billingDocument.documentUrl ? (
                            <a
                                href={order.billingDocument.documentUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 font-bold text-(--accent-ink) hover:underline"
                            >
                                Ver documento PDF <IconExternalLink size={13} />
                            </a>
                        ) : null}
                    </div>
                ) : null}

                {/* Confirmar recepción */}
                {['paid', 'preparing', 'shipped', 'ready_for_pickup'].includes(order.status) ? (
                    <div className="mt-5">
                        <PanelButton type="button" variant="primary" onClick={handleConfirmDelivery} className="h-10 px-5 text-xs">
                            <IconCheck size={15} className="mr-1" /> Confirmar que ya recibí mi pedido
                        </PanelButton>
                    </div>
                ) : null}
            </div>

            {/* Canal privado directo con la tienda */}
            <OrderChatBox
                orderId={order.id}
                viewerRole="buyer"
                counterpartName={order.storeName}
            />

            {/* Reseña verificada (solo entregados) */}
            {order.status === 'delivered' && !order.hasReview ? (
                <form onSubmit={handleSubmitReview} className="space-y-3 rounded-2xl border border-(--accent-border) bg-(--surface) p-5">
                    <h2 className="text-base font-bold">Califica tu experiencia con {order.storeName}</h2>
                    <div className="flex gap-1.5">
                        {[1, 2, 3, 4, 5].map((star) => (
                            <button
                                key={star}
                                type="button"
                                onClick={() => setRating(star)}
                                className={`rounded-lg border px-3 py-1.5 text-xs font-bold ${
                                    rating >= star ? 'border-warning-border bg-warning-subtle text-warning' : 'border-(--border)'
                                }`}
                            >
                                <IconStarFilled size={14} className="inline" /> {star}
                            </button>
                        ))}
                    </div>
                    <textarea
                        rows={2}
                        value={comment}
                        onChange={(e) => setComment(e.target.value)}
                        placeholder="¿Cómo llegó el producto y la atención de la tienda?"
                        className="w-full rounded-xl border border-(--border) bg-(--bg) p-3 text-xs"
                    />
                    <PanelButton type="submit" variant="primary" disabled={sendingReview} className="h-9 px-4 text-xs">
                        Publicar reseña verificada
                    </PanelButton>
                </form>
            ) : null}

            {/* Detalle de productos */}
            <div className="rounded-2xl border border-(--border) bg-(--surface) p-5 text-xs">
                <h2 className="mb-3 text-sm font-bold">Detalle de productos ({paymentMethodLabel(order.paymentMethod)})</h2>
                <div className="divide-y divide-(--border)">
                    {order.items.map((it) => (
                        <div key={it.id} className="flex justify-between py-2.5">
                            <span>
                                {it.quantity}× {it.titleSnapshot} {it.variantSnapshot ? `(${it.variantSnapshot})` : ''}
                            </span>
                            <span className="font-semibold">{formatClp(it.lineTotalClp)}</span>
                        </div>
                    ))}
                </div>
                <div className="mt-3 space-y-1 border-t border-(--border) pt-3">
                    <div className="flex justify-between text-(--fg-muted)">
                        <span>Envío</span>
                        <span>{order.shippingCostClp === 0 ? 'Gratis' : formatClp(order.shippingCostClp)}</span>
                    </div>
                    <div className="flex justify-between text-(--accent-ink)">
                        <span>Comisión SimpleTiendas</span>
                        <span>$0 (0%)</span>
                    </div>
                    <div className="flex justify-between text-sm font-bold">
                        <span>Total</span>
                        <span>{formatClp(order.totalClp)}</span>
                    </div>
                </div>

                <button
                    type="button"
                    onClick={() => setReportOpen((v) => !v)}
                    className="mt-4 inline-flex items-center gap-1 text-xs text-(--fg-muted) hover:text-error"
                >
                    <IconAlertTriangle size={14} /> Reportar un problema con este pedido
                </button>

                {reportOpen ? (
                    <form onSubmit={handleSendReport} className="mt-3 space-y-2 rounded-xl bg-(--bg-subtle) p-3.5">
                        {reportSent ? (
                            <p className="font-semibold text-success">Caso registrado en SimpleAdmin para revisión antifraude.</p>
                        ) : (
                            <>
                                <select aria-label="Motivo del reclamo"
                                    value={reportReason}
                                    onChange={(e) => setReportReason(e.target.value)}
                                    className="form-select h-9 w-full rounded-lg border border-(--border) bg-(--surface) px-2.5 text-xs"
                                >
                                    <option>Demora excesiva o falta de respuesta de la tienda</option>
                                    <option>Producto distinto al publicado</option>
                                    <option>Posible fraude en transferencia</option>
                                </select>
                                <textarea
                                    rows={2}
                                    value={reportDetails}
                                    onChange={(e) => setReportDetails(e.target.value)}
                                    placeholder="Cuéntanos qué ocurrió…"
                                    className="w-full rounded-lg border border-(--border) bg-(--surface) p-2 text-xs"
                                />
                                <PanelButton type="submit" variant="primary" className="h-8 px-3 text-xs">
                                    Enviar reporte
                                </PanelButton>
                            </>
                        )}
                    </form>
                ) : null}
            </div>
        </div>
    );
}
