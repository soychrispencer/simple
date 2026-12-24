'use client';

import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useState } from 'react';
import { IconAlertCircle, IconCalendarPlus, IconMail, IconRefresh } from '@tabler/icons-react';
import type { TicketOrderPublicView, TicketOrderStatus } from '@simple/types';
import { TicketsPage } from '@/components/layout/tickets-page';
import { OrderAddons, ReferralCard, RefundCard, ReviewCard } from '@/components/public/order-extras';
import { EventStrip, TicketPass, type PassTicket } from '@/components/public/ticket-pass';
import { fetchPublicOrder, resendPublicOrderEmail, transferPublicTicket } from '@/lib/tickets-api';
import { cancelResale, listForResale, withToken } from '@/lib/tickets-public-api';
import { formatClp, orderStatusLabel } from '@/lib/format';

const WAITING: TicketOrderStatus[] = ['awaiting_payment', 'payment_pending', 'pending'];

export default function PublicOrderPage() {
    return (
        <TicketsPage>
            <div className="mx-auto grid w-full max-w-3xl grid-cols-[minmax(0,1fr)] gap-4 px-5 pt-3 pb-12 lg:pt-8">
                    <Suspense fallback={<Loading />}><OrderContent /></Suspense>
                </div>
        </TicketsPage>
    );
}

const Loading = () => <div className="simple-card p-6 text-center text-(--fg-muted)">Abriendo tus entradas…</div>;

function ResaleControls({ order, ticket, token, reload }: { order: TicketOrderPublicView; ticket: PassTicket; token: string | null; reload: () => Promise<void> }) {
    const [open, setOpen] = useState(false);
    const [price, setPrice] = useState(ticket.price ?? 0);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const run = async (action: () => Promise<unknown>) => {
        setBusy(true);
        setError(null);
        try {
            await action();
            setOpen(false);
            await reload();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No pudimos completar la acción.');
        } finally {
            setBusy(false);
        }
    };
    if (ticket.resale) {
        return (
            <div className="rounded-(--radius-small) bg-(--bg-subtle) p-4 space-y-2 text-sm text-(--fg-muted)">
                <p>{ticket.resale.status === 'reserved' ? 'Alguien la está comprando ahora' : 'Publicada en la reventa oficial'} por <strong className="text-(--fg)">{formatClp(ticket.resale.price)}</strong>. Tu código no sirve mientras esté publicada.</p>
                {ticket.resale.status === 'active' ? <button type="button" disabled={busy} className="simple-chip simple-chip--soft" onClick={() => void run(() => cancelResale(order.publicId, token, ticket.resale!.id))}>Dejar de vender</button> : null}
                {error ? <p role="alert" className="simple-notice simple-notice--error">{error}</p> : null}
            </div>
        );
    }
    if (!order.actions?.resale || ticket.status !== 'valid' || ticket.transferredTo || !ticket.price) return null;
    if (!open) return <button type="button" className="simple-link" onClick={() => setOpen(true)}>Vender esta entrada</button>;
    return (
        <form className="rounded-(--radius-small) bg-(--bg-subtle) p-4 space-y-2" onSubmit={(e) => { e.preventDefault(); void run(() => listForResale(order.publicId, token, ticket.code, price)); }}>
            <label className="mb-1.5 block text-sm text-(--fg-muted)" htmlFor={`resale-${ticket.code}`}>Precio de venta (máximo {formatClp(ticket.price)})</label>
            <input id={`resale-${ticket.code}`} type="number" min={1} max={ticket.price} required className="form-input tabular-nums" value={price || ''} onChange={(e) => setPrice(Math.round(Number(e.target.value) || 0))} />
            <p className="mt-1 text-sm text-(--fg-muted)">Cuando alguien la compre, te devolvemos el dinero al mismo medio de pago.</p>
            {error ? <p role="alert" className="simple-notice simple-notice--error">{error}</p> : null}
            <button type="submit" disabled={busy} className="simple-chip simple-chip--ink w-full">{busy ? 'Publicando…' : 'Publicar'}</button>
        </form>
    );
}

function OrderContent() {
    const publicId = useParams<{ publicId: string }>()?.publicId ?? '';
    const token = useSearchParams().get('token');
    const [order, setOrder] = useState<TicketOrderPublicView | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [message, setMessage] = useState<string | null>(null);
    const [resending, setResending] = useState(false);

    const load = useCallback(async () => {
        try {
            setOrder(await fetchPublicOrder(publicId, token));
            setError(null);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No pudimos abrir tu compra.');
        }
    }, [publicId, token]);
    useEffect(() => { void load(); }, [load]);
    // Al llegar desde la compra, el celular conserva el desplazamiento del formulario.
    const loaded = Boolean(order);
    useEffect(() => { if (loaded) window.scrollTo({ top: 0, behavior: 'instant' }); }, [loaded]);

    const waiting = order ? WAITING.includes(order.status) : false;
    useEffect(() => {
        if (!waiting) return;
        const timer = setInterval(() => void load(), 4000);
        return () => clearInterval(timer);
    }, [waiting, load]);

    if (!order) {
        if (!error) return <Loading />;
        return (
            <div className="simple-card space-y-3 p-6 text-(--fg-muted)">
                <h1 className="flex items-center gap-2 font-semibold"><IconAlertCircle size={18} />No pudimos abrir esta compra</h1>
                <p>{error}</p>
                <Link href="/mis-entradas" className="simple-chip simple-chip--soft">Recuperar mis entradas por correo</Link>
            </div>
        );
    }

    const active = order.status === 'paid' || order.status === 'partially_refunded';
    const base = `/api/public/tickets/orders/${encodeURIComponent(order.publicId)}/tickets`;

    async function resend() {
        setResending(true);
        try {
            const res = await resendPublicOrderEmail(order!.publicId, token);
            setMessage(res.deliveryStatus === 'sent' ? 'Te reenviamos el correo.' : 'El correo quedó en cola. Si no llega, revisa la carpeta de no deseados.');
        } catch (err) {
            setMessage(err instanceof Error ? err.message : 'No pudimos reenviar el correo.');
        } finally {
            setResending(false);
        }
    }

    return (
        <>
            <section className="simple-card space-y-4 p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                        <p className="font-mono text-sm text-(--fg-muted)">{order.publicId}</p>
                        <h1 className="type-page-title mt-1 text-balance text-(--fg)">{order.event.title}</h1>
                    </div>
                    <span className={active ? 'simple-tag simple-tag--ink' : 'simple-tag'}>{order.event.cancelled ? 'Evento cancelado' : order.status === 'paid' && !order.total && !order.giftCardAmount ? 'Confirmada' : orderStatusLabel(order.status)}</span>
                </div>
                <EventStrip event={order.event} />
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-(--border) pt-4">
                    <p className="tabular-nums text-sm text-(--fg-muted)">
                        {order.buyerName}, {order.total || order.giftCardAmount ? formatClp(order.total) : 'Gratis'}
                        {order.giftCardAmount ? ` + ${formatClp(order.giftCardAmount)} de tarjeta de regalo` : ''}
                        {order.refundedAmount ? `, devuelto ${formatClp(order.refundedAmount)}` : ''}
                    </p>
                    <div className="flex flex-wrap gap-2">
                        {active ? (
                            <>
                                <a className="simple-chip simple-chip--soft" href={`/api/public/tickets/events/${encodeURIComponent(order.event.slug)}/calendar.ics`}><IconCalendarPlus size={18} />Calendario</a>
                                <button type="button" disabled={resending} className="simple-chip simple-chip--soft" onClick={() => void resend()}><IconMail size={18} />{resending ? 'Enviando…' : 'Reenviar correo'}</button>
                            </>
                        ) : waiting ? <button type="button" className="simple-chip simple-chip--soft" onClick={() => void load()}><IconRefresh size={18} />Actualizar</button> : null}
                    </div>
                </div>
                {message ? <p role="status" className="simple-notice bg-(--bg-subtle)">{message}</p> : null}
            </section>

            {waiting && order.paymentMethod === 'bank_transfer' ? (
                <section className="simple-card simple-card--signal space-y-3 p-6">
                    <p className="text-xl font-semibold tracking-tight">Falta tu transferencia por {formatClp(order.total)}</p>
                    <p>Escribe <code className="font-mono font-semibold">{order.publicId}</code> en el asunto. Cuando el organizador la confirme, tus códigos aparecen aquí y llegan a tu correo.</p>
                    {order.bankTransferInstructions ? <p className="whitespace-pre-wrap rounded-(--radius-small) bg-white/50 p-4">{order.bankTransferInstructions}</p> : null}
                </section>
            ) : waiting ? (
                <section role="status" className="simple-card p-6">Estamos confirmando tu pago. Esta página se actualiza sola.</section>
            ) : order.status === 'expired' || order.status === 'failed' ? (
                <section className="simple-card flex flex-wrap items-center justify-between gap-3 p-6 text-(--fg-muted)">
                    <p>Esta reserva ya no está activa y no se hizo ningún cobro por ella.</p>
                    <Link className="simple-chip simple-chip--ink" href={`/evento/${encodeURIComponent(order.event.slug)}`}>Comprar de nuevo</Link>
                </section>
            ) : null}

            {active && order.event.onlineAccessUrl ? (
                <section className="simple-card flex flex-wrap items-center justify-between gap-3 p-6">
                    <div><h2 className="text-xl font-semibold tracking-tight">Acceso en línea</h2><p className="text-(--fg-muted)">Entra desde aquí a la hora del evento.</p></div>
                    <a className="simple-chip simple-chip--ink" href={order.event.onlineAccessUrl} target="_blank" rel="noopener noreferrer">Entrar</a>
                </section>
            ) : null}

            {order.tickets.map((ticket) => (
                <TicketPass key={ticket.code} ticket={ticket} event={order.event} qrReleaseAt={order.qrReleaseAt}
                    pdfUrl={`${base}/${encodeURIComponent(ticket.code)}/pdf${withToken(token)}`}
                    certificateUrl={order.actions?.certificate ? `${base}/${encodeURIComponent(ticket.code)}/certificate${withToken(token)}` : null}
                    canTransfer={Boolean(active && order.actions?.transfer)}
                    onTransfer={async (input) => {
                        const res = await transferPublicTicket(order.publicId, ticket.code, { ...input, token });
                        setMessage(`Entrada transferida. ${res.recipientEmail} recibirá su código nuevo.`);
                        await load();
                    }}>
                    <ResaleControls order={order} ticket={ticket} token={token} reload={load} />
                </TicketPass>
            ))}

            {order.addons?.length ? (
                <section className="simple-card p-6">
                    <h2 className="mb-2 text-xl font-semibold tracking-tight">Tus adicionales</h2>
                    <ul className="divide-y divide-(--border) text-sm">
                        {order.addons.map((a) => <li key={a.id} className="tabular-nums flex justify-between gap-3 py-2"><span className="text-(--fg)">{a.quantity} × {a.name}</span><span className="text-(--fg-muted)">{a.redeemed >= a.quantity ? 'Entregado' : a.redeemed ? `Entregados ${a.redeemed}` : 'Se retira con tu QR'}</span></li>)}
                    </ul>
                </section>
            ) : null}
            {order.event.attendeeInfo && active ? <section className="simple-card p-6"><h2 className="mb-2 text-xl font-semibold tracking-tight">Antes de venir</h2><p className="whitespace-pre-line text-(--fg-muted)">{order.event.attendeeInfo}</p></section> : null}

            <OrderAddons order={order} token={token} />
            <ReferralCard order={order} />
            <ReviewCard order={order} token={token} reload={load} />
            <RefundCard order={order} token={token} reload={load} />
            <p className="text-center"><Link href={`/evento/${encodeURIComponent(order.event.slug)}`} className="text-sm font-medium text-(--fg-muted) underline hover:text-(--fg)">Ver la página del evento</Link></p>
        </>
    );
}
