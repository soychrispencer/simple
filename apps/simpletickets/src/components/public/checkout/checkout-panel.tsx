'use client';

import { useEffect, useRef, useState } from 'react';
import { IconAlertCircle, IconArrowLeft, IconArrowRight, IconGift, IconLock, IconRefresh } from '@tabler/icons-react';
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
            <p className="tickets-eyebrow">Fila virtual</p>
            <p className="tickets-nums text-4xl font-bold text-(--fg)">{ahead == null ? '…' : ahead === 0 ? 'Sigues tú' : ahead}</p>
            <p className="text-sm text-(--fg-secondary)">{ahead ? 'personas antes que tú' : 'Preparando tu turno'}</p>
            <div className="tickets-live-bar mx-auto w-40" />
            <p className="tk-hint">Deja esta página abierta: avanza sola y guarda tu lugar.</p>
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
            <div className="flex items-center gap-2 text-sm font-semibold text-(--fg)"><IconLock size={16} />Evento solo con invitación</div>
            <label className="tk-label" htmlFor="invite">Ingresa el código que te compartió el organizador</label>
            <input id="invite" required className="tk-input" value={code} onChange={(e) => { setCode(e.target.value); setFailed(false); }} />
            {failed ? <p role="alert" className="tk-error">Ese código no abre este evento.</p> : null}
            <button type="submit" disabled={busy || !code.trim()} className="tk-btn w-full">{busy ? 'Revisando…' : 'Entrar'}</button>
        </form>
    );
}

function Summary({ checkout }: { checkout: Checkout }) {
    const { quote, resale, ticketCount, total, quoting } = checkout;
    const line = (label: string, value: string, accent = false) => (
        <div className={`flex justify-between gap-3 ${accent ? 'text-(--accent-ink)' : 'text-(--fg-secondary)'}`}><span>{label}</span><span className="tickets-nums shrink-0">{value}</span></div>
    );
    return (
        <div className={`space-y-2 border-t border-(--border) pt-4 text-sm transition-opacity ${quoting ? 'opacity-60' : ''}`} aria-live="polite">
            {line(`Entradas (${ticketCount})`, formatClp(resale?.price ?? quote?.ticketsAmount ?? 0))}
            {quote?.addonsAmount ? line('Adicionales', formatClp(quote.addonsAmount)) : null}
            {quote?.donationAmount ? line('Aporte', formatClp(quote.donationAmount)) : null}
            {quote?.discountAmount ? line(quote.discountLabel ?? 'Descuento', `-${formatClp(quote.discountAmount)}`, true) : null}
            {quote?.giftCardAmount ? line('Tarjeta de regalo', `-${formatClp(quote.giftCardAmount)}`, true) : null}
            {line('Cargo por servicio', '$0', true)}
            <div className="flex justify-between border-t border-(--border) pt-2.5 text-base font-bold text-(--fg)">
                <span>Total</span><span className="tickets-nums">{total === 0 && ticketCount > 0 ? 'Gratis' : formatClp(total)}</span>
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
                <h2 className="text-base font-semibold text-(--fg)">{ended ? 'Este evento ya terminó' : event.status === 'sold_out' ? 'Entradas agotadas' : `Evento ${eventStatusLabel(event.status).toLowerCase()}`}</h2>
                <p className="text-sm text-(--fg-secondary)">En este momento no hay entradas a la venta.</p>
                {event.status === 'sold_out' && !ended ? <WaitlistCard eventSlug={event.slug} types={types} /> : null}
            </div>
        );
    }
    if (waiting) return <QueueGate checkout={checkout} />;

    return (
        <div>
            <div className="flex items-start justify-between gap-2 border-b border-(--border) pb-3.5">
                <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-(--fg-muted)">Paso {step === 'select' ? 1 : 2} de 2</p>
                    <h2 ref={heading} tabIndex={-1} className="mt-0.5 text-lg font-semibold text-(--fg) outline-none">{step === 'select' ? 'Elige tus entradas' : 'Tus datos'}</h2>
                </div>
                {step === 'details' ? <button type="button" className="tk-btn-ghost" onClick={() => checkout.setStep('select')}><IconArrowLeft size={14} />Volver</button> : <span className="tk-chip-accent">Sin cargo por servicio</span>}
            </div>

            {step === 'select' ? (
                <div className="mt-4 space-y-4">
                    {event.status === 'published' ? <TicketTypeSelector checkout={checkout} /> : null}
                    {event.status === 'published' && event.seatMap?.seats.length ? <SeatMapPicker checkout={checkout} /> : null}

                    {event.resale?.length ? (
                        <fieldset className="tk-panel space-y-2">
                            <legend className="sr-only">Reventa oficial</legend>
                            <p className="flex items-center gap-1.5 text-xs font-semibold text-(--fg)"><IconRefresh size={14} />Reventa oficial entre asistentes</p>
                            <p className="tk-hint">Entradas verificadas, al precio que se pagó o menos. Al comprar recibes un QR nuevo a tu nombre.</p>
                            {event.resale.map((r) => (
                                <button key={r.id} type="button" className="tk-btn-ghost w-full justify-between" aria-pressed={checkout.resaleId === r.id} onClick={() => checkout.setResaleId(checkout.resaleId === r.id ? null : r.id)}>
                                    <span>{r.ticketTypeName}{r.seatLabel ? ` · ${r.seatLabel}` : ''}</span><span className="tickets-nums">{formatClp(r.price)}</span>
                                </button>
                            ))}
                        </fieldset>
                    ) : null}

                    {checkout.addons.length && !checkout.resale && checkout.ticketCount > 0 ? (
                        <div className="space-y-2">
                            <p className="flex items-center gap-1.5 text-sm font-semibold text-(--fg)"><IconGift size={16} />Agrega a tu compra</p>
                            {checkout.addons.map((a) => {
                                const qty = checkout.addonQty[a.id] ?? 0;
                                return (
                                    <div key={a.id} className="tk-panel flex items-center justify-between gap-3">
                                        <div className="min-w-0">
                                            <p className="text-sm font-medium text-(--fg)">{a.name}</p>
                                            {a.description ? <p className="text-xs text-(--fg-muted)">{a.description}</p> : null}
                                            <p className="tickets-nums mt-0.5 text-xs font-semibold text-(--fg)">{a.available === 0 ? 'Agotado' : a.price ? formatClp(a.price) : 'Gratis'}</p>
                                        </div>
                                        <QtyStepper label={a.name} value={qty} canAdd={qty < Math.min(a.available ?? a.maxPerOrder, a.maxPerOrder)} onChange={(d) => checkout.setAddonQty((prev) => ({ ...prev, [a.id]: Math.max(0, qty + d) }))} />
                                    </div>
                                );
                            })}
                        </div>
                    ) : null}

                    {event.status === 'published' && !checkout.resale ? (
                        <form onSubmit={(e) => { e.preventDefault(); void checkout.applyCoupon(); }}>
                            <label className="tk-label" htmlFor="coupon">Código de descuento o acceso</label>
                            <div className="flex gap-2">
                                <input id="coupon" className="tk-input uppercase" value={checkout.couponCode} onChange={(e) => checkout.setCouponCode(e.target.value)} />
                                <button type="submit" className="tk-btn-ghost" disabled={!checkout.couponCode.trim() && !checkout.appliedCoupon}>Aplicar</button>
                            </div>
                            {checkout.appliedCoupon && quote?.couponError ? <p className="tk-hint text-(--color-error-text)">{quote.couponError}</p> : null}
                            {quote?.referralError ? <p className="tk-hint text-(--color-error-text)">{quote.referralError}</p> : null}
                        </form>
                    ) : null}

                    <Summary checkout={checkout} />
                    {error ? <p role="alert" className="tk-error"><IconAlertCircle size={16} className="shrink-0" />{error}</p> : null}
                    <button type="button" disabled={!checkout.ready} onClick={checkout.continueToDetails} className="tk-btn w-full">Continuar<IconArrowRight size={16} /></button>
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
