'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { IconCheck, IconFileInvoice, IconMapPin, IconPhotoPlus, IconStar, IconStarFilled, IconTruck } from '@tabler/icons-react';
import type { TiendaOrderView } from '@simple/types';
import { SimpleAction } from '@simple/ui/layout';
import { PanelEmptyState, PanelField, PanelNotice, PanelPageHeader, PanelPageLoading } from '@simple/ui/panel';
import { OrderChatBox } from '@/components/orders/order-chat-box';
import { useCart } from '@/context/cart-context';
import { trackPurchaseOnce } from '@/lib/analytics';
import { formatClp, formatDay, orderStatusMeta, paymentMethodLabel } from '@/lib/format';
import { tiendasFetch, uploadTiendaImage } from '@/lib/tiendas-api';

const REPORT_REASONS = [
    { value: 'Demora excesiva o falta de respuesta de la tienda', label: 'No llega o no responden' },
    { value: 'Producto distinto al publicado', label: 'Llegó algo distinto' },
    { value: 'Posible fraude en transferencia', label: 'Parece una estafa' },
];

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
    const [error, setError] = useState('');

    // Reseña
    const [rating, setRating] = useState(5);
    const [comment, setComment] = useState('');
    const [sendingReview, setSendingReview] = useState(false);

    // Reporte
    const [reportOpen, setReportOpen] = useState(false);
    const [reportReason, setReportReason] = useState(REPORT_REASONS[0]!.value);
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
        else setError(res.error || 'No pudimos subir la imagen.');
    };

    const handleSubmitProof = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!order || !transferRef.trim()) return;
        setError('');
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
            setNotice('Avisamos a la tienda. Te confirmará el pago.');
        } else {
            setError(res.error || 'No pudimos enviar el comprobante.');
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
            setNotice('Gracias por confirmar.');
        } else {
            setError(res.error || 'No pudimos confirmar la entrega.');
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
            setNotice('Publicamos tu opinión. Gracias.');
            void loadOrder();
        } else {
            setError(res.error || 'No pudimos publicar tu opinión.');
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
        else setError(res.error || 'No pudimos enviar tu aviso.');
    };

    if (loading) return <PanelPageLoading />;

    if (!order) {
        return <PanelEmptyState title="No encontramos este pedido" description="Revisa el enlace o búscalo en tus compras." action={<Link href="/panel/compras" className="simple-chip simple-chip--ink">Tus compras</Link>} />;
    }

    const meta = orderStatusMeta(order.status);
    const nextStore = groupsByStore[0] ?? null;
    const isShipping = order.deliveryMethod === 'shipping';
    const steps = ['Pedido', 'Pagado', 'En preparación', isShipping ? 'En camino' : 'Listo para retirar', 'Entregado'];
    const bank = order.bankTransferDetails;
    const showBank = order.paymentMethod === 'bank_transfer' && bank && ['pending_payment', 'awaiting_transfer_review'].includes(order.status);
    const document = order.billingDocument;

    return (
        <div className="simple-enter grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-3 lg:items-start">
            <div className="lg:col-span-3">
                <PanelPageHeader title={meta.label} description={<>Pedido {order.orderNumber} en <Link href={`/tienda/${order.storeSlug}`} className="underline underline-offset-4">{order.storeName}</Link>, {formatDay(order.createdAt)}</>} />
            </div>

            <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 lg:col-span-2">
                {notice ? <PanelNotice tone="success">{notice}</PanelNotice> : null}
                {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}

                {nextStore ? (
                    <Link href={`/checkout/${nextStore.storeId}`} className="simple-card simple-card--signal block p-5">
                        <span className="block text-sm">{groupsByStore.length === 1 ? 'Te queda 1 tienda por pagar' : `Te quedan ${groupsByStore.length} tiendas por pagar`}</span>
                        <span className="mt-1 block text-xl font-semibold tracking-tight">Seguir con {nextStore.storeName}</span>
                        <span className="simple-card__button mt-4">Pagar {formatClp(nextStore.subtotalClp)}</span>
                    </Link>
                ) : null}

                {meta.stepIndex >= 0 ? (
                    <ol className="simple-card grid gap-4 p-5">
                        {steps.map((label, index) => {
                            const done = index <= meta.stepIndex;
                            return (
                                <li key={label} className={`flex items-center gap-3 ${done ? '' : 'text-(--fg-muted)'}`} aria-current={index === meta.stepIndex ? 'step' : undefined}>
                                    <span className={`flex size-7 shrink-0 items-center justify-center rounded-full ${done ? 'bg-(--fg) text-(--bg)' : 'bg-(--bg-subtle)'}`} aria-hidden>{done ? <IconCheck size={16} /> : null}</span>
                                    <span className={index === meta.stepIndex ? 'text-xl font-semibold tracking-tight' : ''}>{label}</span>
                                </li>
                            );
                        })}
                    </ol>
                ) : null}

                {order.paymentStatus === 'refund_required' ? (
                    <PanelNotice tone="warning">El pedido se canceló, pero pagaste {formatClp(order.totalClp)}. {order.storeName} debe devolverte el dinero.</PanelNotice>
                ) : order.paymentStatus === 'expired' ? (
                    <PanelNotice tone="neutral">Venció el plazo para pagar. Si aún lo quieres, puedes comprarlo de nuevo.</PanelNotice>
                ) : null}

                {order.paymentMethod === 'mercadopago' && order.status === 'pending_payment' && order.mpCheckoutUrl ? (
                    <div className="grid gap-2">
                        <SimpleAction href={order.mpCheckoutUrl} LinkComponent={ExternalLink} detail={formatClp(order.totalClp)}>Pagar con Mercado Pago</SimpleAction>
                        <p className="px-2 text-sm text-(--fg-muted)">Guardamos los productos 1 hora desde la compra.</p>
                    </div>
                ) : null}

                {showBank ? (
                    <section className="simple-card grid gap-4 p-5">
                        <div>
                            <h2 className="text-xl font-semibold tracking-tight">Transfiere {formatClp(order.totalClp)}</h2>
                            {order.status === 'pending_payment' ? <p className="mt-1 text-(--fg-muted)">Tienes 48 horas desde la compra para pagar y avisar aquí.</p> : null}
                        </div>
                        <dl className="grid gap-3 sm:grid-cols-2">
                            {[['Banco', bank.bankName], ['Tipo de cuenta', bank.accountType], ['Número', bank.accountNumber], ['RUT', bank.holderTaxId], ['A nombre de', bank.holderName]].map(([label, value]) => (
                                <div key={label}><dt className="text-sm text-(--fg-muted)">{label}</dt><dd className="font-semibold select-all">{value}</dd></div>
                            ))}
                        </dl>
                        <form onSubmit={handleSubmitProof} className="grid gap-3 border-t border-(--border) pt-4 sm:grid-cols-[1fr_auto_auto] sm:items-end">
                            <PanelField label="Número de la transferencia"><input type="text" required value={transferRef} onChange={(event) => setTransferRef(event.target.value)} className="form-input" /></PanelField>
                            <label className="simple-chip simple-chip--soft cursor-pointer justify-center"><IconPhotoPlus size={18} aria-hidden /> {receiptUrl ? 'Foto lista' : 'Agregar foto'}<input type="file" accept="image/*" onChange={handleUploadReceipt} className="sr-only" /></label>
                            <button type="submit" className="simple-chip simple-chip--ink justify-center" disabled={sendingProof}>{sendingProof ? 'Enviando…' : 'Ya transferí'}</button>
                        </form>
                    </section>
                ) : null}

                {order.status === 'delivered' && !order.hasReview ? (
                    <form onSubmit={handleSubmitReview} className="simple-card grid gap-4 p-5">
                        <h2 className="text-xl font-semibold tracking-tight">¿Cómo te fue con {order.storeName}?</h2>
                        <div className="flex gap-1" role="radiogroup" aria-label="Nota">
                            {[1, 2, 3, 4, 5].map((star) => (
                                <button key={star} type="button" role="radio" aria-checked={rating === star} aria-label={`${star} de 5`} onClick={() => setRating(star)} className="flex size-12 items-center justify-center">
                                    {rating >= star ? <IconStarFilled size={30} /> : <IconStar size={30} className="text-(--fg-muted)" />}
                                </button>
                            ))}
                        </div>
                        <textarea rows={2} value={comment} onChange={(event) => setComment(event.target.value)} placeholder="Cuéntales a otros (opcional)" aria-label="Tu opinión" className="form-textarea" />
                        <button type="submit" className="simple-chip simple-chip--ink justify-self-start" disabled={sendingReview}>{sendingReview ? 'Publicando…' : 'Publicar opinión'}</button>
                    </form>
                ) : null}

                <section className="grid gap-3">
                    <h2 className="type-section-title">Mensajes</h2>
                    <div className="simple-card p-2"><OrderChatBox orderId={order.id} viewerRole="buyer" counterpartName={order.storeName} /></div>
                </section>
            </div>

            <div className="grid min-w-0 gap-4">
                <section className="simple-card grid gap-3 p-5">
                    <h2 className="text-xl font-semibold tracking-tight">Tu compra</h2>
                    <ul className="grid gap-2">
                        {order.items.map((item) => (
                            <li key={item.id} className="flex justify-between gap-3">
                                <span className="min-w-0">{item.quantity > 1 ? `${item.quantity} ` : ''}{item.titleSnapshot}{item.variantSnapshot ? <span className="block text-sm text-(--fg-muted)">{item.variantSnapshot}</span> : null}</span>
                                <span className="shrink-0">{formatClp(item.lineTotalClp)}</span>
                            </li>
                        ))}
                    </ul>
                    <dl className="grid gap-1 border-t border-(--border) pt-3">
                        {order.discountClp > 0 ? <Line label="Descuento">-{formatClp(order.discountClp)}</Line> : null}
                        <Line label="Entrega">{order.shippingCostClp === 0 ? 'Gratis' : formatClp(order.shippingCostClp)}</Line>
                        <Line label="Pago">{paymentMethodLabel(order.paymentMethod)}</Line>
                        <div className="mt-1 flex justify-between gap-3 text-xl font-semibold tracking-tight"><dt>Total</dt><dd>{formatClp(order.totalClp)}</dd></div>
                    </dl>
                </section>

                <ul className="simple-card px-5 py-2">
                    <InfoRow
                        icon={isShipping ? <IconTruck size={20} aria-hidden /> : <IconMapPin size={20} aria-hidden />}
                        title={isShipping ? (order.trackingCode ? `${order.courierName || 'Envío'} ${order.trackingCode}` : 'Envío a domicilio') : 'Retiro en la tienda'}
                        detail={isShipping
                            ? [order.shippingAddress?.addressLine1, order.shippingAddress?.communeName].filter(Boolean).join(', ')
                            : [order.pickupDetails?.addressLabel, order.pickupDetails?.communeName, order.pickupDetails?.instructions].filter(Boolean).join('. ') || 'La tienda te confirmará la dirección'}
                        link={order.trackingUrl ? { href: order.trackingUrl, label: 'Seguir' } : undefined}
                    />
                    {document?.folio || document?.documentUrl ? (
                        <InfoRow icon={<IconFileInvoice size={20} aria-hidden />} title={document.type === 'factura' ? 'Factura' : 'Boleta'} detail={document.folio ? `Número ${document.folio}` : ''} link={document.documentUrl ? { href: document.documentUrl, label: 'Ver' } : undefined} />
                    ) : null}
                </ul>

                {['paid', 'preparing', 'shipped', 'ready_for_pickup'].includes(order.status) ? <SimpleAction onClick={() => void handleConfirmDelivery()}>Ya lo recibí</SimpleAction> : null}

                {reportSent ? <PanelNotice tone="success">Gracias por avisar. Vamos a revisar tu caso.</PanelNotice> : reportOpen ? (
                    <form onSubmit={handleSendReport} className="simple-card grid gap-3 p-5">
                        <h2 className="text-xl font-semibold tracking-tight">¿Qué pasó?</h2>
                        <div className="flex flex-wrap gap-2" role="group" aria-label="Motivo">
                            {REPORT_REASONS.map(({ value, label }) => <button key={value} type="button" className="simple-chip simple-chip--soft" aria-pressed={reportReason === value} onClick={() => setReportReason(value)}>{label}</button>)}
                        </div>
                        <textarea rows={2} value={reportDetails} onChange={(event) => setReportDetails(event.target.value)} placeholder="Cuéntanos más" aria-label="Más detalles" className="form-textarea" />
                        <button type="submit" className="simple-chip simple-chip--ink justify-self-start">Enviar</button>
                    </form>
                ) : (
                    <button type="button" className="simple-link justify-self-start text-(--fg-muted)" onClick={() => setReportOpen(true)}>Tuve un problema</button>
                )}
            </div>
        </div>
    );
}

function ExternalLink(props: { href: string; className?: string; children: ReactNode }) {
    return <a {...props} />;
}

function Line({ label, children }: { label: string; children: ReactNode }) {
    return <div className="flex justify-between gap-3 text-(--fg-muted)"><dt>{label}</dt><dd>{children}</dd></div>;
}

function InfoRow({ icon, title, detail, link }: { icon: ReactNode; title: string; detail: string; link?: { href: string; label: string } }) {
    return (
        <li className="simple-row">
            <span className="simple-row__icon">{icon}</span>
            <span className="min-w-0 flex-1">
                <span className="simple-row__title simple-row__title--wrap">{title}</span>
                {detail ? <span className="simple-row__detail whitespace-normal!">{detail}</span> : null}
            </span>
            {link ? <a href={link.href} target="_blank" rel="noreferrer" className="simple-chip simple-chip--soft">{link.label}</a> : null}
        </li>
    );
}
