'use client';

import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useState } from 'react';
import { IconAlertCircle, IconCalendarPlus, IconMail, IconRefresh, IconVideo } from '@tabler/icons-react';
import type { TicketOrderPublicView, TicketOrderStatus } from '@simple/types';
import { Header } from '@/components/layout/header';
import { Footer } from '@/components/layout/footer';
import { OrderAddons, ReferralCard, RefundCard, ReviewCard } from '@/components/public/order-extras';
import { EventStrip, TicketPass, type PassTicket } from '@/components/public/ticket-pass';
import { fetchPublicOrder, resendPublicOrderEmail, transferPublicTicket } from '@/lib/tickets-api';
import { cancelResale, listForResale, withToken } from '@/lib/tickets-public-api';
import { formatClp, orderStatusLabel } from '@/lib/format';

const WAITING: TicketOrderStatus[] = ['awaiting_payment', 'payment_pending', 'pending'];

export default function PublicOrderPage() {
    return (
        <>
            <Header variant="site" />
            <main className="flex-1">
                <div className="mx-auto max-w-3xl space-y-5 px-4 py-10 sm:px-6">
                    <Suspense fallback={<Loading />}><OrderContent /></Suspense>
                </div>
            </main>
            <Footer />
        </>
    );
}

const Loading = () => <div className="tickets-card p-10 text-center text-sm text-(--fg-muted)">Abriendo tus entradas…</div>;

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
            <div className="tk-panel space-y-2 text-xs text-(--fg-secondary)">
                <p>{ticket.resale.status === 'reserved' ? 'Alguien la está comprando ahora' : 'Publicada en la reventa oficial'} por <strong className="text-(--fg)">{formatClp(ticket.resale.price)}</strong>. Tu código no sirve mientras esté publicada.</p>
                {ticket.resale.status === 'active' ? <button type="button" disabled={busy} className="tk-btn-ghost" onClick={() => void run(() => cancelResale(order.publicId, token, ticket.resale!.id))}>Dejar de vender</button> : null}
                {error ? <p role="alert" className="tk-error">{error}</p> : null}
            </div>
        );
    }
    if (!order.actions?.resale || ticket.status !== 'valid' || ticket.transferredTo || !ticket.price) return null;
    if (!open) return <button type="button" className="text-xs font-semibold text-(--accent-ink) underline" onClick={() => setOpen(true)}>Vender esta entrada</button>;
    return (
        <form className="tk-panel space-y-2" onSubmit={(e) => { e.preventDefault(); void run(() => listForResale(order.publicId, token, ticket.code, price)); }}>
            <label className="tk-label" htmlFor={`resale-${ticket.code}`}>Precio de venta (máximo {formatClp(ticket.price)})</label>
            <input id={`resale-${ticket.code}`} type="number" min={1} max={ticket.price} required className="tk-input tickets-nums" value={price || ''} onChange={(e) => setPrice(Math.round(Number(e.target.value) || 0))} />
            <p className="tk-hint">Cuando alguien la compre, te devolvemos el dinero al mismo medio de pago.</p>
            {error ? <p role="alert" className="tk-error">{error}</p> : null}
            <button type="submit" disabled={busy} className="tk-btn w-full">{busy ? 'Publicando…' : 'Publicar'}</button>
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
            <div className="tickets-card space-y-3 p-6 text-sm text-(--fg-secondary)">
                <h1 className="flex items-center gap-2 text-base font-semibold text-(--fg)"><IconAlertCircle size={18} />No pudimos abrir esta compra</h1>
                <p>{error}</p>
                <Link href="/mis-entradas" className="tk-btn-ghost">Recuperar mis entradas por correo</Link>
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
            <section className="tickets-card space-y-4 p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                        <p className="font-mono text-xs text-(--fg-muted)">{order.publicId}</p>
                        <h1 className="mt-1 text-2xl font-semibold text-balance text-(--fg)">{order.event.title}</h1>
                    </div>
                    <span className={active ? 'tk-chip-accent' : 'tk-chip'}>{order.event.cancelled ? 'Evento cancelado' : order.status === 'paid' && !order.total && !order.giftCardAmount ? 'Confirmada' : orderStatusLabel(order.status)}</span>
                </div>
                <EventStrip event={order.event} />
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-(--border) pt-4">
                    <p className="tickets-nums text-xs text-(--fg-muted)">
                        {order.buyerName} · {order.total || order.giftCardAmount ? formatClp(order.total) : 'Gratis'}
                        {order.giftCardAmount ? ` + ${formatClp(order.giftCardAmount)} de tarjeta de regalo` : ''}
                        {order.refundedAmount ? ` · Devuelto ${formatClp(order.refundedAmount)}` : ''}
                    </p>
                    <div className="flex flex-wrap gap-2">
                        {active ? (
                            <>
                                <a className="tk-btn-ghost" href={`/api/public/tickets/events/${encodeURIComponent(order.event.slug)}/calendar.ics`}><IconCalendarPlus size={14} />Calendario</a>
                                <button type="button" disabled={resending} className="tk-btn-ghost" onClick={() => void resend()}><IconMail size={14} />{resending ? 'Enviando…' : 'Reenviar correo'}</button>
                            </>
                        ) : waiting ? <button type="button" className="tk-btn-ghost" onClick={() => void load()}><IconRefresh size={14} />Actualizar</button> : null}
                    </div>
                </div>
                {message ? <p role="status" className="tk-ok">{message}</p> : null}
            </section>

            {waiting && order.paymentMethod === 'bank_transfer' ? (
                <section className="space-y-3 rounded-2xl border border-(--accent-border) bg-(--accent-soft) p-5 text-sm text-(--fg)">
                    <p className="font-semibold">Falta tu transferencia por {formatClp(order.total)}</p>
                    <p className="text-(--fg-secondary)">Escribe <code className="rounded bg-(--surface) px-1.5 py-0.5 font-mono font-semibold text-(--fg)">{order.publicId}</code> en el asunto. Cuando el organizador la confirme, tus códigos aparecen aquí y llegan a tu correo.</p>
                    {order.bankTransferInstructions ? <p className="whitespace-pre-wrap rounded-xl border border-(--border) bg-(--surface) p-3.5 text-(--fg-secondary)">{order.bankTransferInstructions}</p> : null}
                </section>
            ) : waiting ? (
                <section role="status" className="rounded-2xl border border-(--color-warning-border) bg-(--color-warning-bg) p-5 text-sm text-(--color-warning-text)">Estamos confirmando tu pago. Esta página se actualiza sola.</section>
            ) : order.status === 'expired' || order.status === 'failed' ? (
                <section className="tickets-card flex flex-wrap items-center justify-between gap-3 p-5 text-sm text-(--fg-secondary)">
                    <p>Esta reserva ya no está activa y no se hizo ningún cobro por ella.</p>
                    <Link className="tk-btn" href={`/evento/${encodeURIComponent(order.event.slug)}`}>Comprar de nuevo</Link>
                </section>
            ) : null}

            {active && order.event.onlineAccessUrl ? (
                <section className="tickets-card flex flex-wrap items-center justify-between gap-3 p-5">
                    <div><h2 className="flex items-center gap-2 text-base font-semibold text-(--fg)"><IconVideo size={18} />Acceso en línea</h2><p className="text-sm text-(--fg-secondary)">Entra desde aquí a la hora del evento.</p></div>
                    <a className="tk-btn" href={order.event.onlineAccessUrl} target="_blank" rel="noopener noreferrer">Entrar</a>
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
                <section className="tickets-card p-5">
                    <h2 className="mb-2 text-base font-semibold text-(--fg)">Tus adicionales</h2>
                    <ul className="divide-y divide-(--border) text-sm">
                        {order.addons.map((a) => <li key={a.id} className="tickets-nums flex justify-between gap-3 py-2"><span className="text-(--fg)">{a.quantity} × {a.name}</span><span className="text-(--fg-muted)">{a.redeemed >= a.quantity ? 'Entregado' : a.redeemed ? `Entregados ${a.redeemed}` : 'Se retira con tu QR'}</span></li>)}
                    </ul>
                </section>
            ) : null}
            {order.event.attendeeInfo && active ? <section className="tickets-card p-5"><h2 className="mb-2 text-base font-semibold text-(--fg)">Antes de venir</h2><p className="whitespace-pre-line text-sm text-(--fg-secondary)">{order.event.attendeeInfo}</p></section> : null}

            <OrderAddons order={order} token={token} />
            <ReferralCard order={order} />
            <ReviewCard order={order} token={token} reload={load} />
            <RefundCard order={order} token={token} reload={load} />
            <p className="text-center"><Link href={`/evento/${encodeURIComponent(order.event.slug)}`} className="text-xs font-medium text-(--fg-muted) underline hover:text-(--fg)">Ver la página del evento</Link></p>
        </>
    );
}
