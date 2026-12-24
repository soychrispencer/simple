'use client';

import { useEffect, useState } from 'react';
import { IconGift, IconReceiptRefund, IconStar, IconStarFilled, IconUsersPlus } from '@tabler/icons-react';
import type { TicketEventView, TicketOrderPublicView } from '@simple/types';
import { fetchPublicEventBySlug, submitTicketCheckout } from '@/lib/tickets-api';
import { requestRefund, sendReview } from '@/lib/tickets-public-api';
import { formatClp } from '@/lib/format';
import { ShareButton } from './community-buttons';
import { trackPixel, EventPixels } from './event-pixels';
import { QtyStepper } from './checkout/ticket-type-selector';

type Props = { order: TicketOrderPublicView; token: string | null; reload: () => Promise<void> };
const errorText = (err: unknown) => (err instanceof Error ? err.message : 'No pudimos completar la acción.');

export function ReferralCard({ order }: { order: TicketOrderPublicView }) {
    const r = order.referral;
    if (!r) return null;
    const done = r.friends >= r.goal;
    return (
        <section className="tickets-card space-y-3 p-5">
            <h2 className="flex items-center gap-2 text-base font-semibold text-(--fg)"><IconUsersPlus size={18} />Invita a tus amigos</h2>
            <p className="text-sm text-(--fg-secondary)">
                {r.friendPercent > 0 ? `Quienes compren con tu enlace reciben ${r.friendPercent}% de descuento. ` : ''}
                {r.reward ? (done ? `Lo lograste: ${r.reward}. Muestra esta página al organizador.` : `Al sumar ${r.goal} ganas: ${r.reward}.`) : ''}
            </p>
            {r.reward ? <div><progress value={Math.min(r.friends, r.goal)} max={r.goal} className="h-2 w-full accent-(--accent)" /><p className="tk-hint tickets-nums">{r.friends} de {r.goal} amigos</p></div> : null}
            <ShareButton title={`Acompáñame a ${order.event.title}`} url={r.url} label="Compartir mi enlace" />
        </section>
    );
}

export function RefundCard({ order, token, reload }: Props) {
    const [open, setOpen] = useState(false);
    const [reason, setReason] = useState('');
    const active = order.tickets.filter((t) => (t.status ?? 'valid') === 'valid' && !t.transferredTo && !t.resale);
    const [codes, setCodes] = useState<string[]>([]);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const request = order.refundRequest;
    if (request) {
        const text = { pending: 'Tu solicitud de devolución está en revisión.', processing: 'Tu devolución se está procesando.', approved: 'Tu devolución fue aprobada.', rejected: 'El organizador no aprobó la devolución.' }[request.status];
        return <section className="tickets-card p-5 text-sm text-(--fg-secondary)"><p className="font-semibold text-(--fg)">{text}</p>{request.note ? <p className="mt-1">{request.note}</p> : null}</section>;
    }
    if (!order.actions?.refundRequest) return null;
    async function send(e: React.FormEvent) {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
            await requestRefund(order.publicId, token, { reason: reason.trim(), ticketCodes: codes.length ? codes : undefined });
            await reload();
        } catch (err) {
            setError(errorText(err));
        } finally {
            setBusy(false);
        }
    }
    return (
        <section className="tickets-card space-y-3 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-(--fg)"><IconReceiptRefund size={18} />¿No puedes ir?</h2>
                {!open ? <button type="button" className="tk-btn-ghost" onClick={() => setOpen(true)}>Pedir devolución</button> : null}
            </div>
            {open ? (
                <form onSubmit={send} className="space-y-3">
                    {active.length > 1 ? (
                        <fieldset className="space-y-1.5">
                            <legend className="tk-label">Qué entradas (si no marcas ninguna, son todas)</legend>
                            {active.map((t) => (
                                <label key={t.code} className="tk-check"><input type="checkbox" checked={codes.includes(t.code)} onChange={(e) => setCodes(e.target.checked ? [...codes, t.code] : codes.filter((c) => c !== t.code))} />{t.ticketTypeName} · {t.attendeeName}</label>
                            ))}
                        </fieldset>
                    ) : null}
                    <div><label className="tk-label" htmlFor="refund-reason">Motivo</label><textarea id="refund-reason" required minLength={3} rows={2} className="tk-area" value={reason} onChange={(e) => setReason(e.target.value)} /></div>
                    {error ? <p role="alert" className="tk-error">{error}</p> : null}
                    <button type="submit" disabled={busy} className="tk-btn">{busy ? 'Enviando…' : 'Enviar solicitud'}</button>
                </form>
            ) : null}
        </section>
    );
}

export function ReviewCard({ order, token, reload }: Props) {
    const [rating, setRating] = useState(0);
    const [comment, setComment] = useState('');
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    if (order.review) return <section className="tickets-card p-5 text-sm text-(--fg-secondary)">Tu opinión: <strong className="text-(--fg)">{order.review.rating} de 5</strong>{order.review.comment ? ` · ${order.review.comment}` : ''}</section>;
    if (!order.actions?.review) return null;
    return (
        <form className="tickets-card space-y-3 p-5" onSubmit={(e) => {
            e.preventDefault();
            setBusy(true);
            sendReview(order.publicId, token, { rating, comment: comment.trim() }).then(reload).catch((err) => setError(errorText(err))).finally(() => setBusy(false));
        }}>
            <h2 className="text-base font-semibold text-(--fg)">¿Cómo estuvo?</h2>
            <div role="radiogroup" aria-label="Calificación" className="flex gap-1">
                {[1, 2, 3, 4, 5].map((n) => (
                    <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} de 5`} onClick={() => setRating(n)} className="flex h-11 w-11 items-center justify-center text-(--accent-ink)">{n <= rating ? <IconStarFilled size={26} /> : <IconStar size={26} />}</button>
                ))}
            </div>
            <textarea rows={2} maxLength={1500} aria-label="Comentario" placeholder="Cuéntales a otras personas (opcional)" className="tk-area" value={comment} onChange={(e) => setComment(e.target.value)} />
            {error ? <p role="alert" className="tk-error">{error}</p> : null}
            <button type="submit" disabled={!rating || busy} className="tk-btn">Publicar opinión</button>
        </form>
    );
}

/** Comprar adicionales para una orden ya pagada, y registrar la compra en la medición del organizador. */
export function OrderAddons({ order, token }: Omit<Props, 'reload'>) {
    const [event, setEvent] = useState<TicketEventView | null>(null);
    const [qty, setQty] = useState<Record<string, number>>({});
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const paid = order.status === 'paid' || order.status === 'partially_refunded';

    useEffect(() => {
        if (paid && !order.event.ended) void fetchPublicEventBySlug(order.event.slug).then(setEvent).catch(() => {});
    }, [paid, order.event.ended, order.event.slug]);

    const owned = new Set(order.tickets.map((t) => t.ticketTypeName));
    const addons = (event?.addons ?? []).filter((a) => a.available !== 0
        && (a.ticketTypeIds.length === 0 || event!.ticketTypes.some((t) => a.ticketTypeIds.includes(t.id) && owned.has(t.name))));
    const items = addons.filter((a) => (qty[a.id] ?? 0) > 0).map((a) => ({ addonId: a.id, quantity: qty[a.id]! }));
    const total = addons.reduce((sum, a) => sum + a.price * (qty[a.id] ?? 0), 0);

    async function buy() {
        setBusy(true);
        setError(null);
        try {
            const res = await submitTicketCheckout(order.event.slug, {
                buyerName: order.buyerName, buyerEmail: order.buyerEmail ?? '', acceptTerms: true, idempotencyKey: crypto.randomUUID(),
                items: [], addons: items, expectedTotal: total, parentOrder: { publicId: order.publicId, token: token ?? '' },
                ...(event?.organizer?.mpConnected === false ? { paymentMethod: 'bank_transfer' as const } : {}),
            });
            window.location.href = res.checkoutUrl ?? `/orden/${encodeURIComponent(res.order.publicId)}?token=${encodeURIComponent(res.order.accessToken)}`;
        } catch (err) {
            setError(errorText(err));
            setBusy(false);
        }
    }

    const pixels = event ? (
        <EventPixels metaPixelId={event.organizer?.metaPixelId} gaMeasurementId={event.organizer?.gaMeasurementId} onReady={() => {
            const key = `simpletickets:compra:${order.publicId}`;
            if (window.localStorage.getItem(key) || !order.paidAt || Date.now() - Date.parse(order.paidAt) > 3_600_000) return;
            window.localStorage.setItem(key, '1');
            trackPixel('Purchase', { value: order.total, currency: order.currency, id: order.publicId });
        }} />
    ) : null;
    if (!addons.length || !token) return pixels;
    return (
        <section className="tickets-card space-y-3 p-5">
            {pixels}
            <h2 className="flex items-center gap-2 text-base font-semibold text-(--fg)"><IconGift size={18} />Suma algo a tu entrada</h2>
            {addons.map((a) => (
                <div key={a.id} className="flex items-center justify-between gap-3">
                    <div className="min-w-0"><p className="text-sm font-medium text-(--fg)">{a.name}</p><p className="tickets-nums text-xs text-(--fg-muted)">{a.price ? formatClp(a.price) : 'Gratis'}{a.description ? ` · ${a.description}` : ''}</p></div>
                    <QtyStepper label={a.name} value={qty[a.id] ?? 0} canAdd={(qty[a.id] ?? 0) < Math.min(a.maxPerOrder, a.available ?? a.maxPerOrder)} onChange={(d) => setQty((prev) => ({ ...prev, [a.id]: Math.max(0, (prev[a.id] ?? 0) + d) }))} />
                </div>
            ))}
            {error ? <p role="alert" className="tk-error">{error}</p> : null}
            {items.length ? <button type="button" disabled={busy} className="tk-btn" onClick={() => void buy()}>{busy ? 'Preparando…' : total ? `Pagar ${formatClp(total)}` : 'Agregar'}</button> : null}
        </section>
    );
}
