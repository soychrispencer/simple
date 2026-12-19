'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
    IconArrowRight,
    IconCalendar,
    IconMapPin,
    IconShieldCheck,
    IconTicket,
} from '@tabler/icons-react';
import { useAuth } from '@simple/auth';
import { TICKET_EVENT_CATEGORY_OPTIONS, type TicketCouponPreviewResponse, type TicketEventView, type TicketSeatView } from '@simple/types';
import { fetchPublicEventBySlug, previewPublicCoupon, submitTicketCheckout } from '@/lib/tickets-api';
import { eventStatusLabel, formatClp, formatEventDate } from '@/lib/format';
import { SeatMapPicker } from '@/components/public/checkout/seat-map-picker';
import { TicketTypeSelector } from '@/components/public/checkout/ticket-type-selector';
import { CheckoutBuyerForm } from '@/components/public/checkout/checkout-buyer-form';
import { WaitlistCard } from '@/components/public/checkout/waitlist-card';

export function EventCheckoutClient({
    event: initialEvent,
    initialCode = null,
    initialPromoterCode = null,
}: {
    event: TicketEventView;
    initialCode?: string | null;
    initialPromoterCode?: string | null;
}) {
    const router = useRouter();
    const { user } = useAuth();
    const checkoutBoxRef = useRef<HTMLDivElement | null>(null);

    const [event, setEvent] = useState<TicketEventView>(initialEvent);
    const [quantities, setQuantities] = useState<Record<string, number>>({});
    const [selectedSeatIds, setSelectedSeatIds] = useState<string[]>([]);
    const [step, setStep] = useState<'select' | 'details'>('select');
    const [buyerFirstName, setBuyerFirstName] = useState('');
    const [buyerLastName, setBuyerLastName] = useState('');
    const [buyerEmail, setBuyerEmail] = useState('');
    const [buyerPhone, setBuyerPhone] = useState('');
    const [couponCode, setCouponCode] = useState(initialCode ?? '');
    const [appliedCoupon, setAppliedCoupon] = useState<TicketCouponPreviewResponse | null>(null);
    const [couponFeedback, setCouponFeedback] = useState<string | null>(null);
    const [applyingCoupon, setApplyingCoupon] = useState(false);
    const [paymentMethod, setPaymentMethod] = useState<'mercadopago' | 'bank_transfer'>('mercadopago');
    const [transferReference, setTransferReference] = useState('');
    const [marketingOptIn, setMarketingOptIn] = useState(false);
    const [acceptTerms, setAcceptTerms] = useState(true);
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [idempotencyKey] = useState(() =>
        typeof crypto !== 'undefined' && crypto.randomUUID
            ? crypto.randomUUID()
            : `chk-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
    );

    // Prefill buyer details if logged in with Simple account
    useEffect(() => {
        if (!user) return;
        if (!buyerEmail && user.email) setBuyerEmail(user.email);
        if (!buyerFirstName && user.name) {
            const parts = user.name.trim().split(/\s+/);
            setBuyerFirstName(parts[0] ?? '');
            if (!buyerLastName && parts.length > 1) {
                setBuyerLastName(parts.slice(1).join(' '));
            }
        }
    }, [user, buyerEmail, buyerFirstName, buyerLastName]);

    const activeTypes = useMemo(
        () => event.ticketTypes.filter((t) => t.isActive !== false),
        [event.ticketTypes],
    );

    const totalSelected = useMemo(
        () => Object.values(quantities).reduce((sum, qty) => sum + qty, 0),
        [quantities],
    );

    const subtotal = useMemo(
        () => activeTypes.reduce((sum, t) => sum + (quantities[t.id] ?? 0) * t.price, 0),
        [activeTypes, quantities],
    );

    const finalTotal = appliedCoupon ? appliedCoupon.totalAmount : subtotal;
    const isPublished = event.status === 'published';
    const hasSeatMap = Boolean(event.seatMap && event.seatMap.seats.length > 0);
    const hasSoldOutTypes = event.status === 'sold_out'
        || activeTypes.some((tt) => Math.max(0, tt.available ?? (tt.quantity - tt.sold - tt.reserved)) === 0);
    const categoryLabel = TICKET_EVENT_CATEGORY_OPTIONS.find((c) => c.value === event.categories?.[0])?.label;

    function toggleSeat(seat: TicketSeatView) {
        if (seat.status !== 'available') return;
        const already = selectedSeatIds.includes(seat.id);
        const nextSeatIds = already
            ? selectedSeatIds.filter((id) => id !== seat.id)
            : [...selectedSeatIds, seat.id];
        setSelectedSeatIds(nextSeatIds);
        setAppliedCoupon(null);

        const targetTypeId = seat.ticketTypeId || activeTypes[0]?.id;
        if (targetTypeId) {
            setQuantities((prev) => {
                const nextQty = Math.max(0, (prev[targetTypeId] ?? 0) + (already ? -1 : 1));
                return { ...prev, [targetTypeId]: nextQty };
            });
        }
    }

    function updateQty(typeId: string, delta: number, maxAvailable: number, maxPerOrder: number) {
        setError(null);
        setAppliedCoupon(null);
        setCouponFeedback(null);
        setQuantities((prev) => {
            const current = prev[typeId] ?? 0;
            const limit = Math.min(maxAvailable, maxPerOrder);
            const next = Math.max(0, Math.min(limit, current + delta));
            return { ...prev, [typeId]: next };
        });
    }

    async function handleUnlockCode() {
        const clean = couponCode.trim();
        if (!clean) return;
        setApplyingCoupon(true);
        setCouponFeedback(null);
        try {
            const refreshed = await fetchPublicEventBySlug(event.slug, clean);
            if (refreshed) {
                setEvent(refreshed);
                setCouponFeedback(`Código ${clean.toUpperCase()} listo para aplicarse en tus entradas.`);
            }
        } catch (err) {
            setCouponFeedback(err instanceof Error ? err.message : 'No pudimos validar el código.');
        } finally {
            setApplyingCoupon(false);
        }
    }

    async function handleApplyCoupon() {
        const clean = couponCode.trim();
        if (!clean) {
            setAppliedCoupon(null);
            setCouponFeedback(null);
            return;
        }
        const items = activeTypes
            .map((t) => ({ ticketTypeId: t.id, quantity: quantities[t.id] ?? 0 }))
            .filter((i) => i.quantity > 0);
        if (items.length === 0) {
            await handleUnlockCode();
            return;
        }

        setApplyingCoupon(true);
        setCouponFeedback(null);
        try {
            const preview = await previewPublicCoupon(event.slug, { couponCode: clean, items });
            setAppliedCoupon(preview);
            setCouponFeedback(`Cupón ${preview.code} aplicado (-${formatClp(preview.discountAmount)}).`);
        } catch (err) {
            setAppliedCoupon(null);
            setCouponFeedback(err instanceof Error ? err.message : 'Cupón no válido para estas entradas.');
        } finally {
            setApplyingCoupon(false);
        }
    }

    async function handleCheckoutSubmit(e: React.FormEvent) {
        e.preventDefault();
        setError(null);
        const items = activeTypes
            .map((t) => ({ ticketTypeId: t.id, quantity: quantities[t.id] ?? 0 }))
            .filter((i) => i.quantity > 0);

        if (items.length === 0) {
            setError('Selecciona al menos una entrada.');
            return;
        }
        if (!buyerFirstName.trim() || !buyerLastName.trim() || !buyerEmail.trim()) {
            setError('Completa tu nombre, apellido y correo electrónico.');
            return;
        }
        if (!acceptTerms) {
            setError('Debes aceptar las condiciones de compra y política de privacidad.');
            return;
        }

        setSubmitting(true);
        try {
            const res = await submitTicketCheckout(event.slug, {
                buyerFirstName: buyerFirstName.trim(),
                buyerLastName: buyerLastName.trim(),
                buyerName: `${buyerFirstName.trim()} ${buyerLastName.trim()}`,
                buyerEmail: buyerEmail.trim(),
                buyerPhone: buyerPhone.trim() || null,
                couponCode: couponCode.trim() || null,
                promoterCode: initialPromoterCode?.trim() || null,
                marketingOptIn,
                acceptTerms: true,
                idempotencyKey,
                items,
                ...(hasSeatMap && selectedSeatIds.length > 0 ? { seatIds: selectedSeatIds } : {}),
                ...(finalTotal > 0 ? {
                    paymentMethod,
                    transferReference: paymentMethod === 'bank_transfer' ? (transferReference.trim() || null) : null,
                } : {}),
            });

            if (res.checkoutUrl) {
                window.location.href = res.checkoutUrl;
                return;
            }
            router.push(`/orden/${encodeURIComponent(res.order.publicId)}?token=${encodeURIComponent(res.order.accessToken)}`);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No pudimos procesar la reserva.');
            setSubmitting(false);
        }
    }

    function goToDetailsFromMobileBar() {
        setStep('details');
        checkoutBoxRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    return (
        <div className="container-app py-8 pb-24 lg:py-12 lg:pb-12">
            <div className="grid gap-8 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:gap-10">
                {/* Left: Editorial Event Info */}
                <div className="min-w-0 space-y-6">
                    <div className="overflow-hidden rounded-2xl border border-(--border) bg-(--bg-subtle)">
                        {event.coverImageUrl ? (
                            <img src={event.coverImageUrl} alt={event.title} className="aspect-[16/9] w-full object-cover" />
                        ) : (
                            <div className="flex aspect-[16/9] w-full items-center justify-center text-(--fg-muted)">
                                <IconTicket size={48} stroke={1.4} />
                            </div>
                        )}
                    </div>

                    <div className="space-y-3">
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-full border border-(--accent-border) bg-(--accent-soft) px-2.5 py-0.5 text-xs font-semibold text-(--accent-ink)">
                                {eventStatusLabel(event.status)}
                            </span>
                            {categoryLabel ? (
                                <span className="rounded-full border border-(--border) bg-(--surface) px-2.5 py-0.5 text-xs font-medium text-(--fg-secondary)">
                                    {categoryLabel}
                                </span>
                            ) : null}
                            {event.minAge ? (
                                <span className="rounded-full border border-(--border) px-2.5 py-0.5 text-xs font-medium text-(--fg-secondary)">
                                    +{event.minAge} años
                                </span>
                            ) : null}
                        </div>

                        <h1 className="text-3xl font-bold tracking-tight text-(--fg) sm:text-4xl">
                            {event.title}
                        </h1>

                        <div className="grid gap-3 pt-2 sm:grid-cols-2">
                            <div className="flex items-start gap-2.5 rounded-xl border border-(--border) bg-(--surface) p-3.5">
                                <IconCalendar size={18} className="mt-0.5 shrink-0 text-(--accent-ink)" />
                                <div className="min-w-0">
                                    <p className="text-[11px] font-semibold uppercase tracking-wide text-(--fg-muted)">Fecha y hora</p>
                                    <p className="mt-0.5 text-sm font-medium text-(--fg)">
                                        {formatEventDate(event.startsAt, event.timezone)}
                                    </p>
                                </div>
                            </div>
                            <div className="flex items-start gap-2.5 rounded-xl border border-(--border) bg-(--surface) p-3.5">
                                <IconMapPin size={18} className="mt-0.5 shrink-0 text-(--accent-ink)" />
                                <div className="min-w-0">
                                    <p className="text-[11px] font-semibold uppercase tracking-wide text-(--fg-muted)">Recinto</p>
                                    <p className="mt-0.5 text-sm font-medium text-(--fg)">{event.venueName}</p>
                                    <p className="text-xs text-(--fg-muted)">
                                        {event.venueAddress}{event.venueCommune ? `, ${event.venueCommune}` : ''}
                                    </p>
                                </div>
                            </div>
                        </div>
                    </div>

                    {event.description ? (
                        <div className="tickets-card p-5 sm:p-6">
                            <h2 className="text-base font-semibold text-(--fg)">Sobre el evento</h2>
                            <p className="mt-2.5 whitespace-pre-line text-sm leading-relaxed text-(--fg-secondary)">
                                {event.description}
                            </p>
                        </div>
                    ) : null}

                    {event.attendeeInfo ? (
                        <div className="tickets-card p-5 sm:p-6">
                            <h2 className="text-base font-semibold text-(--fg)">Información para asistentes</h2>
                            <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-(--fg-secondary)">
                                {event.attendeeInfo}
                            </p>
                        </div>
                    ) : null}

                    {event.organizer ? (
                        <div className="rounded-2xl border border-(--border) bg-(--bg-subtle) p-5 space-y-3">
                            <p className="text-[11px] font-semibold uppercase tracking-wider text-(--fg-muted)">
                                Organizador responsable
                            </p>
                            <div className="flex flex-wrap items-center justify-between gap-4">
                                <div>
                                    <p className="text-sm font-semibold text-(--fg)">{event.organizer.displayName}</p>
                                    {event.organizer.supportEmail || event.organizer.contactEmail ? (
                                        <p className="text-xs text-(--fg-muted)">
                                            Soporte: {event.organizer.supportEmail || event.organizer.contactEmail}
                                        </p>
                                    ) : null}
                                </div>
                                {event.organizer.slug ? (
                                    <Link
                                        href={`/organizador/${encodeURIComponent(event.organizer.slug)}`}
                                        className="rounded-[10px] border border-(--border) bg-(--surface) px-3.5 py-1.5 text-xs font-semibold text-(--fg) transition hover:border-(--border-strong)"
                                    >
                                        Ver cartelera
                                    </Link>
                                ) : null}
                            </div>
                            {event.refundPolicyText ? (
                                <p className="border-t border-(--border) pt-3 text-xs leading-relaxed text-(--fg-muted)">
                                    <strong className="text-(--fg-secondary)">Cambios y devoluciones:</strong> {event.refundPolicyText}
                                </p>
                            ) : null}
                        </div>
                    ) : null}
                </div>

                {/* Right: Ticket Selector & Checkout */}
                <div ref={checkoutBoxRef} className="lg:sticky lg:top-24 lg:self-start scroll-mt-24">
                    <div className="tickets-card p-5 shadow-sm sm:p-6">
                        <div className="flex items-center justify-between gap-2 border-b border-(--border) pb-3.5">
                            <div>
                                <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-(--fg-muted)">
                                    <span className={step === 'select' ? 'text-(--accent-ink)' : ''}>1. Entradas</span>
                                    <span>·</span>
                                    <span className={step === 'details' ? 'text-(--accent-ink)' : ''}>2. Tus datos</span>
                                </div>
                                <h2 className="mt-0.5 text-base font-semibold text-(--fg)">
                                    {step === 'select' ? 'Selecciona tus entradas' : 'Tus datos para recibir el QR'}
                                </h2>
                            </div>
                            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-(--accent-soft) px-2.5 py-1 text-[11px] font-semibold text-(--accent-ink)">
                                <IconShieldCheck size={13} />
                                0% cargo servicio
                            </span>
                        </div>

                        {!isPublished ? (
                            <div className="mt-4 space-y-3">
                                <div className="rounded-xl border border-(--border) bg-(--bg-subtle) p-4 text-sm text-(--fg-secondary)">
                                    Este evento se encuentra en estado <strong>{eventStatusLabel(event.status)}</strong> y no acepta compras en este momento.
                                </div>
                                {event.status === 'sold_out' ? <WaitlistCard eventSlug={event.slug} /> : null}
                            </div>
                        ) : step === 'select' ? (
                            <div className="mt-4 space-y-4">
                                <TicketTypeSelector
                                    ticketTypes={activeTypes}
                                    quantities={quantities}
                                    onUpdateQty={updateQty}
                                />

                                {hasSeatMap && event.seatMap ? (
                                    <SeatMapPicker
                                        seatMap={event.seatMap}
                                        selectedSeatIds={selectedSeatIds}
                                        onToggleSeat={toggleSeat}
                                    />
                                ) : null}

                                <div className="rounded-xl border border-(--border) bg-(--bg-subtle) p-3.5">
                                    <label className="mb-1.5 block text-xs font-medium text-(--fg-secondary)">
                                        ¿Tienes un código de invitación o descuento?
                                    </label>
                                    <div className="flex gap-2">
                                        <input
                                            type="text"
                                            value={couponCode}
                                            onChange={(e) => {
                                                setCouponCode(e.target.value);
                                                setAppliedCoupon(null);
                                            }}
                                            placeholder="EJ: VIP2026"
                                            className="form-input h-9 flex-1 rounded-[8px] text-xs uppercase"
                                        />
                                        <button
                                            type="button"
                                            disabled={applyingCoupon || !couponCode.trim()}
                                            onClick={() => void handleApplyCoupon()}
                                            className="h-9 rounded-[8px] border border-(--border) bg-(--surface) px-3 text-xs font-semibold text-(--fg) transition hover:bg-(--bg-subtle) disabled:opacity-40"
                                        >
                                            {applyingCoupon ? '…' : 'Aplicar'}
                                        </button>
                                    </div>
                                    {couponFeedback ? (
                                        <p className={`mt-1.5 text-[11px] ${appliedCoupon ? 'text-(--accent-ink) font-medium' : 'text-(--fg-muted)'}`}>
                                            {couponFeedback}
                                        </p>
                                    ) : null}
                                </div>

                                <div className="border-t border-(--border) pt-4 space-y-2 text-sm">
                                    <div className="flex justify-between text-(--fg-secondary)">
                                        <span>Entradas ({totalSelected})</span>
                                        <span className="tickets-nums">{subtotal === 0 ? 'Gratis' : formatClp(subtotal)}</span>
                                    </div>
                                    {appliedCoupon && appliedCoupon.discountAmount > 0 ? (
                                        <div className="flex justify-between text-(--accent-ink)">
                                            <span>Descuento ({appliedCoupon.code})</span>
                                            <span className="tickets-nums">-{formatClp(appliedCoupon.discountAmount)}</span>
                                        </div>
                                    ) : null}
                                    <div className="flex justify-between text-(--fg-secondary)">
                                        <span>Cargo por servicio SimpleTickets</span>
                                        <span className="tickets-nums font-semibold text-(--accent-ink)">$0</span>
                                    </div>
                                    <div className="flex justify-between border-t border-(--border) pt-2.5 text-base font-bold text-(--fg)">
                                        <span>Total final</span>
                                        <span className="tickets-nums">{finalTotal === 0 ? 'Gratis' : formatClp(finalTotal)}</span>
                                    </div>
                                </div>

                                <button
                                    type="button"
                                    disabled={totalSelected === 0}
                                    onClick={() => setStep('details')}
                                    className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-[10px] bg-(--accent) text-sm font-semibold text-(--accent-contrast) transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                                >
                                    Continuar
                                    <IconArrowRight size={16} />
                                </button>

                                {hasSoldOutTypes ? <WaitlistCard eventSlug={event.slug} /> : null}
                            </div>
                        ) : (
                            <CheckoutBuyerForm
                                totalSelected={totalSelected}
                                finalTotal={finalTotal}
                                appliedCoupon={appliedCoupon}
                                buyerFirstName={buyerFirstName}
                                buyerLastName={buyerLastName}
                                buyerEmail={buyerEmail}
                                buyerPhone={buyerPhone}
                                couponCode={couponCode}
                                couponFeedback={couponFeedback}
                                applyingCoupon={applyingCoupon}
                                acceptsBankTransfer={Boolean(event.organizer?.acceptsBankTransfer)}
                                bankTransferInstructions={event.organizer?.bankTransferInstructions ?? null}
                                paymentMethod={paymentMethod}
                                transferReference={transferReference}
                                acceptTerms={acceptTerms}
                                marketingOptIn={marketingOptIn}
                                submitting={submitting}
                                error={error}
                                onChangeFirstName={setBuyerFirstName}
                                onChangeLastName={setBuyerLastName}
                                onChangeEmail={setBuyerEmail}
                                onChangePhone={setBuyerPhone}
                                onChangeCouponCode={(v) => {
                                    setCouponCode(v);
                                    setAppliedCoupon(null);
                                }}
                                onApplyCoupon={() => void handleApplyCoupon()}
                                onChangePaymentMethod={setPaymentMethod}
                                onChangeTransferReference={setTransferReference}
                                onChangeAcceptTerms={setAcceptTerms}
                                onChangeMarketingOptIn={setMarketingOptIn}
                                onBackToSelect={() => setStep('select')}
                                onSubmit={handleCheckoutSubmit}
                            />
                        )}
                    </div>
                </div>
            </div>

            {/* Mobile Sticky Bottom Checkout Bar */}
            {isPublished && step === 'select' && totalSelected > 0 ? (
                <div className="fixed inset-x-0 bottom-0 z-40 border-t border-(--border) bg-(--surface)/95 px-4 py-3 backdrop-blur-md lg:hidden">
                    <div className="mx-auto flex max-w-xl items-center justify-between gap-3">
                        <div className="min-w-0">
                            <p className="tickets-nums text-xs text-(--fg-muted)">{totalSelected} entrada(s)</p>
                            <p className="tickets-nums text-base font-bold text-(--fg)">
                                {finalTotal === 0 ? 'Gratis' : formatClp(finalTotal)}
                            </p>
                        </div>
                        <button
                            type="button"
                            onClick={goToDetailsFromMobileBar}
                            className="inline-flex h-11 shrink-0 items-center gap-2 rounded-[10px] bg-(--accent) px-5 text-sm font-semibold text-(--accent-contrast)"
                        >
                            Continuar
                            <IconArrowRight size={16} />
                        </button>
                    </div>
                </div>
            ) : null}
        </div>
    );
}
