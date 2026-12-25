'use client';

import { useState, type ReactNode } from 'react';
import { IconFileInvoice, IconMessage, IconPrinter } from '@tabler/icons-react';
import type { TiendaOrderView } from '@simple/types';
import { PanelField, PanelNotice } from '@simple/ui/panel';
import { OrderChatBox } from '@/components/orders/order-chat-box';
import { openPrintableOrderDispatchLabel } from '@/lib/dispatch-label-print';
import { formatClp, formatDay, orderStatusMeta, paymentMethodLabel } from '@/lib/format';

export type OrderAction = 'approve_transfer' | 'mark_preparing' | 'mark_shipped' | 'mark_ready_pickup' | 'mark_delivered' | 'cancel';

const COURIERS = ['Bluexpress', 'Starken', 'Chilexpress', 'CorreosChile', 'Despacho propio'];

type SellerOrderCardProps = {
    order: TiendaOrderView;
    onAction: (action: OrderAction, extra?: { courierName?: string; trackingCode?: string }) => Promise<void>;
    onCancel: () => Promise<void>;
    onSaveDocument: (folio: string, documentUrl: string) => Promise<boolean>;
};

/** Una venta: qué se compró, a dónde va y el único paso que sigue. */
export function SellerOrderCard({ order, onAction, onCancel, onSaveDocument }: SellerOrderCardProps) {
    const [panel, setPanel] = useState<'document' | 'chat' | null>(null);
    const [courier, setCourier] = useState(order.courierName ?? COURIERS[0]!);
    const [tracking, setTracking] = useState(order.trackingCode ?? '');
    const [folio, setFolio] = useState(order.billingDocument?.folio ?? '');
    const [documentUrl, setDocumentUrl] = useState(order.billingDocument?.documentUrl ?? '');
    const [busy, setBusy] = useState(false);

    const { shippingAddress: address, billingDocument: document } = order;
    const isInvoice = document?.type === 'factura';
    const isShipping = order.deliveryMethod === 'shipping';
    const closed = ['cancelled', 'refunded', 'delivered'].includes(order.status);
    const toPrepare = ['paid', 'preparing'].includes(order.status);
    const toApprove = order.paymentMethod === 'bank_transfer' && ['pending_payment', 'awaiting_transfer_review'].includes(order.status);

    const run = async (action: () => Promise<unknown>) => {
        setBusy(true);
        await action();
        setBusy(false);
    };
    const toggle = (next: 'document' | 'chat') => setPanel((current) => (current === next ? null : next));

    return (
        <article className="simple-card grid grid-cols-[minmax(0,1fr)] gap-4 p-5" aria-busy={busy}>
            <header className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                    <h2 className="truncate text-xl font-semibold tracking-tight">{order.buyerName}</h2>
                    <p className="text-sm text-(--fg-muted)">{order.orderNumber}, {formatDay(order.createdAt)}</p>
                </div>
                <span className="shrink-0 rounded-full bg-(--bg-subtle) px-3 py-1.5 text-sm font-semibold">{orderStatusMeta(order.status).label}</span>
            </header>

            <ul className="grid gap-1.5">
                {order.items.map((item) => (
                    <li key={item.id} className="flex justify-between gap-3">
                        <span className="min-w-0">{item.quantity > 1 ? <b className="font-semibold">{item.quantity} </b> : null}{item.titleSnapshot}{item.variantSnapshot ? <span className="text-(--fg-muted)">, {item.variantSnapshot}</span> : null}</span>
                        <span className="shrink-0">{formatClp(item.lineTotalClp)}</span>
                    </li>
                ))}
                <li className="mt-1 flex items-baseline justify-between gap-3 border-t border-(--border) pt-3">
                    <span className="text-(--fg-muted)">{paymentMethodLabel(order.paymentMethod)}{order.shippingCostClp > 0 ? `, con ${formatClp(order.shippingCostClp)} de envío` : ''}</span>
                    <span className="text-xl font-semibold tracking-tight">{formatClp(order.totalClp)}</span>
                </li>
            </ul>

            <dl className="grid gap-3 sm:grid-cols-2">
                <Detail label={isShipping ? 'Enviar a' : 'Entrega'}>
                    {isShipping && address ? [address.addressLine1, address.addressLine2, address.communeName].filter(Boolean).join(', ') : 'Lo retira en tu tienda'}
                </Detail>
                <Detail label="Contacto">
                    {order.buyerPhone ? <a href={`tel:${order.buyerPhone.replace(/\s/g, '')}`} className="block">{order.buyerPhone}</a> : null}
                    <a href={`mailto:${order.buyerEmail}`} className="block truncate">{order.buyerEmail}</a>
                </Detail>
                {order.buyerNotes ? <Detail label="Te escribió">{order.buyerNotes}</Detail> : null}
                {isInvoice ? <Detail label="Pide factura">{[document?.legalName, document?.taxId, document?.giro].filter(Boolean).join(', ')}</Detail> : null}
                {order.transferReference ? (
                    <Detail label="Transferencia">
                        {order.transferReference}
                        {order.transferReceiptUrl ? <a href={order.transferReceiptUrl} target="_blank" rel="noreferrer" className="ml-2 underline underline-offset-4">Ver comprobante</a> : null}
                    </Detail>
                ) : null}
            </dl>

            {order.paymentStatus === 'refund_required' ? (
                <PanelNotice tone="warning">Está cancelada, pero recibiste el pago. Devuelve {formatClp(order.totalClp)} desde tu Mercado Pago y no la despaches.</PanelNotice>
            ) : null}

            {!closed && isShipping && toPrepare ? (
                <div className="grid gap-3 rounded-[1.25rem] bg-(--bg-subtle) p-4 sm:grid-cols-2">
                    <PanelField label="Empresa de envío">
                        <select value={courier} onChange={(event) => setCourier(event.target.value)} className="form-select bg-(--surface)!">
                            {COURIERS.map((name) => <option key={name}>{name}</option>)}
                        </select>
                    </PanelField>
                    <PanelField label="Código de seguimiento"><input type="text" value={tracking} onChange={(event) => setTracking(event.target.value)} className="form-input bg-(--surface)!" /></PanelField>
                </div>
            ) : null}

            <div className="flex flex-wrap items-center gap-2">
                {toApprove ? <NextStep busy={busy} onClick={() => run(() => onAction('approve_transfer'))}>Confirmar el pago</NextStep> : null}
                {toPrepare && isShipping ? <NextStep busy={busy} onClick={() => run(() => onAction('mark_shipped', { courierName: courier, trackingCode: tracking }))}>Marcar como enviada</NextStep> : null}
                {toPrepare && !isShipping ? <NextStep busy={busy} onClick={() => run(() => onAction('mark_ready_pickup'))}>Lista para retirar</NextStep> : null}
                {['shipped', 'ready_for_pickup'].includes(order.status) ? <NextStep busy={busy} onClick={() => run(() => onAction('mark_delivered'))}>Marcar como entregada</NextStep> : null}
                {order.status === 'paid' ? <button type="button" className="simple-chip simple-chip--soft" disabled={busy} onClick={() => void run(() => onAction('mark_preparing'))}>En preparación</button> : null}
                <span className="flex flex-wrap gap-2 sm:ml-auto">
                    <button type="button" className="simple-chip simple-chip--soft" aria-pressed={panel === 'chat'} onClick={() => toggle('chat')}><IconMessage size={18} aria-hidden /> Mensajes</button>
                    <button type="button" className="simple-chip simple-chip--soft" aria-pressed={panel === 'document'} onClick={() => toggle('document')}><IconFileInvoice size={18} aria-hidden /> {isInvoice ? 'Factura' : 'Boleta'}</button>
                    <button type="button" className="simple-chip simple-chip--soft" aria-label="Imprimir etiqueta" onClick={() => openPrintableOrderDispatchLabel(order)}><IconPrinter size={18} aria-hidden /> Etiqueta</button>
                </span>
            </div>

            {panel === 'document' ? (
                <form
                    className="grid gap-3 rounded-[1.25rem] bg-(--bg-subtle) p-4 sm:grid-cols-[10rem_1fr_auto] sm:items-end"
                    onSubmit={(event) => {
                        event.preventDefault();
                        void run(async () => { if (await onSaveDocument(folio, documentUrl)) setPanel(null); });
                    }}
                >
                    <PanelField label={isInvoice ? 'Número de factura' : 'Número de boleta'}><input type="text" value={folio} onChange={(event) => setFolio(event.target.value)} className="form-input bg-(--surface)!" /></PanelField>
                    <PanelField label="Enlace al PDF"><input type="url" value={documentUrl} onChange={(event) => setDocumentUrl(event.target.value)} placeholder="https://" className="form-input bg-(--surface)!" /></PanelField>
                    <button type="submit" className="simple-chip simple-chip--ink justify-center" disabled={busy}>Guardar</button>
                </form>
            ) : null}
            {panel === 'chat' ? <OrderChatBox orderId={order.id} viewerRole="seller" counterpartName={order.buyerName} /> : null}

            {closed ? null : <button type="button" className="simple-link justify-self-start text-(--fg-muted)" disabled={busy} onClick={() => void run(onCancel)}>Cancelar pedido</button>}
        </article>
    );
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
    return <div className="min-w-0"><dt className="text-sm text-(--fg-muted)">{label}</dt><dd>{children}</dd></div>;
}

function NextStep({ busy, onClick, children }: { busy: boolean; onClick: () => Promise<void>; children: ReactNode }) {
    return <button type="button" className="simple-chip simple-chip--ink w-full justify-center sm:w-auto" disabled={busy} onClick={() => void onClick()}>{children}</button>;
}
