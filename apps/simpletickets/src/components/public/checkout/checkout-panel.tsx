'use client';

import { useEffect, useRef, useState } from 'react';
import { IconAlertCircle, IconArrowLeft } from '@tabler/icons-react';
import { SimpleAction } from '@simple/ui/layout';
import { pollQueue } from '@/lib/tickets-public-api';
import { eventStatusLabel, formatClp } from '@/lib/format';
import { CheckoutBuyerForm } from './checkout-buyer-form';
import { SeatMapPicker } from './seat-map-picker';
import { QtyStepper, TicketTypeSelector } from './ticket-type-selector';
import { typeAvailable, type Checkout } from './use-checkout';
import { WaitlistCard } from './waitlist-card';

function QueueGate({ checkout }: { checkout: Checkout }) {
    const { event, setQueueToken } = checkout;
    const [ahead, setAhead] = useState<number | null>(null);
    useEffect(() => {
        const key = `simpletickets:queue:${event.slug}`;
        let active = true;
        let timer: ReturnType<typeof setTimeout>;
        const poll = async () => {
            let delay = 5000;
            try {
                const res = await pollQueue(event.slug, window.sessionStorage.getItem(key));
                if (!active) return;
                window.sessionStorage.setItem(key, res.token);
                if (res.status === 'admitted') return setQueueToken(res.token);
                setAhead(res.ahead);
            } catch {
                delay = 10_000;
            }
            if (active) timer = setTimeout(poll, delay);
        };
        void poll();
        return () => { active = false; clearTimeout(timer); };
    }, [event.slug, setQueueToken]);
    return (
        <div role="status" className="space-y-3 py-8 text-center">
            <p className="font-semibold">Fila virtual</p>
            <p className="tabular-nums text-[3.5rem] leading-none font-semibold tracking-tighter">{ahead == null ? '…' : ahead === 0 ? 'Sigues tú' : ahead}</p>
            <p className="text-(--fg-muted)">{ahead ? 'personas antes que tú' : 'Preparando tu turno'}</p>
            <div className="ticket-live-bar mx-auto w-40" />
            <p className="mt-1 text-sm text-(--fg-muted)">Deja esta página abierta: avanza sola y guarda tu lugar.</p>
        </div>
    );
}

function InviteGate({ checkout }: { checkout: Checkout }) {
    const [code, setCode] = useState('');
    const [busy, setBusy] = useState(false);
    const [failed, setFailed] = useState(false);
    return (
        <form className="space-y-3 py-4" onSubmit={(e) => {
            e.preventDefault();
            setBusy(true);
            void checkout.unlock(code.trim()).then((ok) => setFailed(!ok)).finally(() => setBusy(false));
        }}>
            <h2 className="text-xl font-semibold tracking-tight">Evento con invitación</h2>
            <label className="mb-1.5 block text-sm text-(--fg-muted)" htmlFor="invite">Ingresa el código que te compartió el organizador</label>
            <input id="invite" required className="form-input" value={code} onChange={(e) => { setCode(e.target.value); setFailed(false); }} />
            {failed ? <p role="alert" className="simple-notice simple-notice--error">Ese código no abre este evento.</p> : null}
            <button type="submit" disabled={busy || !code.trim()} className="simple-chip simple-chip--ink w-full">{busy ? 'Revisando…' : 'Entrar'}</button>
        </form>
    );
}

function Summary({ checkout }: { checkout: Checkout }) {
    const { quote, resale, ticketCount, total, quoting } = checkout;
    const line = (label: string, value: string, accent = false) => (
        <div className={`flex justify-between gap-3 ${accent ? '' : 'text-(--fg-secondary)'}`}><span>{label}</span><span className="tabular-nums shrink-0">{value}</span></div>
    );
    return (
        <div className={`space-y-2 border-t border-(--border) pt-4 transition-opacity ${quoting ? 'opacity-60' : ''}`} aria-live="polite">
            {line(`Entradas (${ticketCount})`, formatClp(resale?.price ?? quote?.ticketsAmount ?? 0))}
            {quote?.addonsAmount ? line('Adicionales', formatClp(quote.addonsAmount)) : null}
            {quote?.donationAmount ? line('Aporte', formatClp(quote.donationAmount)) : null}
            {quote?.discountAmount ? line(quote.discountLabel ?? 'Descuento', `-${formatClp(quote.discountAmount)}`, true) : null}
            {quote?.giftCardAmount ? line('Tarjeta de regalo', `-${formatClp(quote.giftCardAmount)}`, true) : null}
            {line('Cargo por servicio', '$0', true)}
            <div className="flex justify-between border-t border-(--border) pt-2.5 text-xl font-semibold tracking-tight">
                <span>Total</span><span className="tabular-nums">{total === 0 && ticketCount > 0 ? 'Gratis' : formatClp(total)}</span>
            </div>
        </div>
    );
}

export function CheckoutPanel({ checkout }: { checkout: Checkout }) {
    const { event, settings, step, types, quote, error } = checkout;
    const heading = useRef<HTMLHeadingElement>(null);
    const previousStep = useRef(step);
    useEffect(() => {
        if (previousStep.current === step) return;
        previousStep.current = step;
        heading.current?.focus();
        heading.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, [step]);

    const soldOut = event.status === 'sold_out' || types.some((t) => typeAvailable(t) === 0);
    const ended = new Date(event.endsAt) <= new Date();
    const isOpen = !ended && event.status === 'published' || (!ended && event.status === 'sold_out' && Boolean(event.resale?.length));
    const locked = event.hasInviteCode && types.length === 0;
    const waiting = settings.queueEnabled && !checkout.queueToken;

    if (locked) return <InviteGate checkout={checkout} />;
    if (!isOpen) {
        return (
            <div className="space-y-3">
                <h2 className="text-xl font-semibold tracking-tight">{ended ? 'Este evento ya terminó' : event.status === 'sold_out' ? 'Entradas agotadas' : `Evento ${eventStatusLabel(event.status).toLowerCase()}`}</h2>
                <p className="text-(--fg-muted)">En este momento no hay entradas a la venta.</p>
                {event.status === 'sold_out' && !ended ? <WaitlistCard eventSlug={event.slug} types={types} /> : null}
            </div>
        );
    }
    if (waiting) return <QueueGate checkout={checkout} />;

    return (
        <div>
            <div className="flex min-h-11 items-center justify-between gap-3">
                <h2 ref={heading} tabIndex={-1} className="text-2xl font-semibold tracking-tight outline-none">{step === 'select' ? 'Entradas' : 'Tus datos'}</h2>
                {step === 'details' ? <button type="button" className="simple-chip simple-chip--soft" onClick={() => checkout.setStep('select')}><IconArrowLeft size={18} aria-hidden />Volver</button> : <span className="text-sm text-(--fg-muted)">Sin cargo por servicio</span>}
            </div>

            {step === 'select' ? (
                <div className="mt-4 space-y-4">
                    {event.status === 'published' ? <TicketTypeSelector checkout={checkout} /> : null}
                    {event.status === 'published' && event.seatMap?.seats.length ? <SeatMapPicker checkout={checkout} /> : null}

                    {event.resale?.length ? (
                        <fieldset className="rounded-(--radius-small) bg-(--bg-subtle) p-4 space-y-2">
                            <legend className="sr-only">Reventa oficial</legend>
                            <p className="font-semibold">Reventa oficial</p>
                            <p className="mt-1 text-sm text-(--fg-muted)">De otra persona que ya no puede ir, nunca más cara. Recibes un código nuevo a tu nombre.</p>
                            {event.resale.map((r) => (
                                <button key={r.id} type="button" className="simple-chip simple-chip--soft w-full justify-between" aria-pressed={checkout.resaleId === r.id} onClick={() => checkout.setResaleId(checkout.resaleId === r.id ? null : r.id)}>
                                    <span>{r.ticketTypeName}{r.seatLabel ? `, ${r.seatLabel}` : ''}</span><span className="tabular-nums">{formatClp(r.price)}</span>
                                </button>
                            ))}
                        </fieldset>
                    ) : null}

                    {checkout.addons.length && !checkout.resale && checkout.ticketCount > 0 ? (
                        <div className="space-y-2">
                            <p className="font-semibold">Agrega a tu compra</p>
                            {checkout.addons.map((a) => {
                                const qty = checkout.addonQty[a.id] ?? 0;
                                return (
                                    <div key={a.id} className="rounded-(--radius-small) bg-(--bg-subtle) p-4 flex items-center justify-between gap-3">
                                        <div className="min-w-0">
                                            <p className="font-semibold">{a.name}</p>
                                            {a.description ? <p className="text-sm text-(--fg-muted)">{a.description}</p> : null}
                                            <p className="tabular-nums mt-0.5 font-semibold">{a.available === 0 ? 'Agotado' : a.price ? formatClp(a.price) : 'Gratis'}</p>
                                        </div>
                                        <QtyStepper label={a.name} value={qty} canAdd={qty < Math.min(a.available ?? a.maxPerOrder, a.maxPerOrder)} onChange={(d) => checkout.setAddonQty((prev) => ({ ...prev, [a.id]: Math.max(0, qty + d) }))} />
                                    </div>
                                );
                            })}
                        </div>
                    ) : null}

                    {event.status === 'published' && !checkout.resale ? (
                        <form onSubmit={(e) => { e.preventDefault(); void checkout.applyCoupon(); }}>
                            <label className="mb-1.5 block text-sm text-(--fg-muted)" htmlFor="coupon">Código de descuento o acceso</label>
                            <div className="flex gap-2">
                                <input id="coupon" className="form-input uppercase" value={checkout.couponCode} onChange={(e) => checkout.setCouponCode(e.target.value)} />
                                <button type="submit" className="simple-chip simple-chip--soft" disabled={!checkout.couponCode.trim() && !checkout.appliedCoupon}>Aplicar</button>
                            </div>
                            {checkout.appliedCoupon && quote?.couponError ? <p className="mt-1 text-sm text-(--fg-muted) text-(--color-error-text)">{quote.couponError}</p> : null}
                            {quote?.referralError ? <p className="mt-1 text-sm text-(--fg-muted) text-(--color-error-text)">{quote.referralError}</p> : null}
                        </form>
                    ) : null}

                    <Summary checkout={checkout} />
                    {error ? <p role="alert" className="simple-notice simple-notice--error"><IconAlertCircle size={16} className="shrink-0" />{error}</p> : null}
                    <SimpleAction disabled={!checkout.ready} onClick={checkout.continueToDetails}>Continuar</SimpleAction>
                    {soldOut ? <WaitlistCard eventSlug={event.slug} types={types} /> : null}
                </div>
            ) : (
                <>
                    <CheckoutBuyerForm checkout={checkout} />
                    <div className="mt-4"><Summary checkout={checkout} /></div>
                </>
            )}
        </div>
    );
}
