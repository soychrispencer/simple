'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import {
    IconAlertCircle,
    IconCalendar,
    IconCheck,
    IconLock,
    IconMapPin,
    IconMinus,
    IconPlus,
    IconTicket,
} from '@tabler/icons-react';
import type { TicketCouponPreviewResponse, TicketEventView, TicketSeatView } from '@simple/types';
import { fetchPublicEventBySlug, joinPublicWaitlist, previewPublicCoupon, submitTicketCheckout } from '@/lib/tickets-api';
import { eventStatusLabel, formatClp, formatEventDate } from '@/lib/format';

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
    const [waitlistName, setWaitlistName] = useState('');
    const [waitlistEmail, setWaitlistEmail] = useState('');
    const [waitlistMsg, setWaitlistMsg] = useState<string | null>(null);
    const [waitlistBusy, setWaitlistBusy] = useState(false);
    const [marketingOptIn, setMarketingOptIn] = useState(false);
    const [acceptTerms, setAcceptTerms] = useState(true);
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [idempotencyKey] = useState(() =>
        typeof crypto !== 'undefined' && crypto.randomUUID
            ? crypto.randomUUID()
            : `chk-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
    );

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

    async function handleJoinWaitlist(e: React.FormEvent) {
        e.preventDefault();
        if (!waitlistName.trim() || !waitlistEmail.trim()) return;
        setWaitlistBusy(true);
        setWaitlistMsg(null);
        try {
            await joinPublicWaitlist(event.slug, {
                fullName: waitlistName.trim(),
                email: waitlistEmail.trim(),
                quantity: 1,
            });
            setWaitlistMsg('Te anotamos en la lista de espera. Te avisaremos por correo si se liberan cupos.');
            setWaitlistName('');
            setWaitlistEmail('');
        } catch (err) {
            setWaitlistMsg(err instanceof Error ? err.message : 'No pudimos registrarte.');
        } finally {
            setWaitlistBusy(false);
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
            setCouponFeedback(
                `Cupón ${preview.code} aplicado (-${formatClp(preview.discountAmount)}).`,
            );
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

    const waitlistCard = (
        <form onSubmit={handleJoinWaitlist} className="mt-3 rounded-xl border border-(--border) bg-(--bg-subtle) p-3.5 space-y-2">
            <p className="text-xs font-semibold text-(--fg)">¿Sin cupos? Únete a la lista de espera</p>
            <input
                type="text"
                required
                value={waitlistName}
                onChange={(e) => setWaitlistName(e.target.value)}
                placeholder="Tu nombre"
                className="form-input h-9 w-full rounded-[8px] border border-(--border) bg-(--surface) px-2.5 text-xs"
            />
            <input
                type="email"
                required
                value={waitlistEmail}
                onChange={(e) => setWaitlistEmail(e.target.value)}
                placeholder="tu@correo.cl"
                className="form-input h-9 w-full rounded-[8px] border border-(--border) bg-(--surface) px-2.5 text-xs"
            />
            <button
                type="submit"
                disabled={waitlistBusy}
                className="h-9 w-full rounded-[8px] border border-(--border) bg-(--surface) text-xs font-semibold text-(--fg) hover:border-(--border-strong) disabled:opacity-50"
            >
                {waitlistBusy ? 'Registrando…' : 'Avísame si se liberan entradas'}
            </button>
            {waitlistMsg ? <p className="text-[11px] text-(--accent)">{waitlistMsg}</p> : null}
        </form>
    );

    return (
        <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:py-12">
            <div className="grid gap-8 lg:grid-cols-[1.15fr_0.85fr]">
                {/* Left: Event info */}
                <div className="space-y-6">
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
                            <span className="rounded-full border border-(--accent-border) bg-(--accent-soft) px-2.5 py-0.5 text-xs font-semibold text-(--accent)">
                                {eventStatusLabel(event.status)}
                            </span>
                            {event.minAge ? (
                                <span className="rounded-full border border-(--border) px-2.5 py-0.5 text-xs font-medium text-(--fg-secondary)">
                                    +{event.minAge} años
                                </span>
                            ) : null}
                        </div>
                        <h1 className="text-2xl font-semibold tracking-tight text-(--fg) sm:text-3xl">
                            {event.title}
                        </h1>
                        <div className="space-y-2 pt-1 text-sm text-(--fg-secondary)">
                            <div className="flex items-center gap-2">
                                <IconCalendar size={16} className="shrink-0 text-(--accent)" />
                                <span>{formatEventDate(event.startsAt, event.timezone)}</span>
                            </div>
                            <div className="flex items-start gap-2">
                                <IconMapPin size={16} className="mt-0.5 shrink-0 text-(--accent)" />
                                <span>
                                    <strong className="font-medium text-(--fg)">{event.venueName}</strong> · {event.venueAddress}
                                    {event.venueCommune ? `, ${event.venueCommune}` : ''}
                                </span>
                            </div>
                        </div>
                    </div>

                    {event.description ? (
                        <div className="rounded-2xl border border-(--border) bg-(--surface) p-5">
                            <h2 className="text-sm font-semibold text-(--fg)">Sobre el evento</h2>
                            <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-(--fg-secondary)">
                                {event.description}
                            </p>
                        </div>
                    ) : null}

                    {event.attendeeInfo ? (
                        <div className="rounded-2xl border border-(--border) bg-(--surface) p-5">
                            <h2 className="text-sm font-semibold text-(--fg)">Información para asistentes</h2>
                            <p className="mt-2 whitespace-pre-line text-sm text-(--fg-secondary)">{event.attendeeInfo}</p>
                        </div>
                    ) : null}

                    {event.organizer ? (
                        <div className="rounded-2xl border border-(--border) bg-(--bg-subtle) p-5">
                            <p className="text-xs font-semibold uppercase tracking-wide text-(--fg-muted)">Organiza</p>
                            <div className="mt-2 flex items-center justify-between gap-4">
                                <div>
                                    <p className="text-sm font-semibold text-(--fg)">{event.organizer.displayName}</p>
                                    {event.organizer.supportEmail || event.organizer.contactEmail ? (
                                        <p className="text-xs text-(--fg-muted)">
                                            Contacto: {event.organizer.supportEmail || event.organizer.contactEmail}
                                        </p>
                                    ) : null}
                                </div>
                                {event.organizer.slug ? (
                                    <Link
                                        href={`/organizador/${encodeURIComponent(event.organizer.slug)}`}
                                        className="rounded-[10px] border border-(--border) bg-(--surface) px-3 py-1.5 text-xs font-medium text-(--fg) hover:border-(--border-strong)"
                                    >
                                        Ver perfil
                                    </Link>
                                ) : null}
                            </div>
                            {event.refundPolicyText ? (
                                <p className="mt-3 border-t border-(--border) pt-3 text-xs text-(--fg-muted)">
                                    <strong>Cambios y devoluciones:</strong> {event.refundPolicyText}
                                </p>
                            ) : null}
                        </div>
                    ) : null}
                </div>

                {/* Right: Ticket Selector & Checkout */}
                <div className="lg:sticky lg:top-24 lg:self-start">
                    <div className="rounded-2xl border border-(--border) bg-(--surface) p-5 shadow-sm">
                        <div className="flex items-center justify-between border-b border-(--border) pb-3">
                            <h2 className="text-base font-semibold text-(--fg)">
                                {step === 'select' ? 'Selecciona tus entradas' : 'Tus datos para recibir el QR'}
                            </h2>
                            <span className="text-xs font-medium text-(--accent)">0% cargo servicio</span>
                        </div>

                        {!isPublished ? (
                            <div className="mt-4 space-y-3">
                                <div className="rounded-xl border border-(--border) bg-(--bg-subtle) p-4 text-sm text-(--fg-secondary)">
                                    Este evento se encuentra en estado <strong>{eventStatusLabel(event.status)}</strong> y no acepta compras en este momento.
                                </div>
                                {event.status === 'sold_out' ? waitlistCard : null}
                            </div>
                        ) : step === 'select' ? (
                            <div className="mt-4 space-y-3">
                                {activeTypes.map((tt) => {
                                    const available = Math.max(0, tt.available ?? (tt.quantity - tt.sold - tt.reserved));
                                    const qty = quantities[tt.id] ?? 0;
                                    const waitlistCard = (
        <form onSubmit={handleJoinWaitlist} className="mt-3 rounded-xl border border-(--border) bg-(--bg-subtle) p-3.5 space-y-2">
            <p className="text-xs font-semibold text-(--fg)">¿Sin cupos? Únete a la lista de espera</p>
            <input
                type="text"
                required
                value={waitlistName}
                onChange={(e) => setWaitlistName(e.target.value)}
                placeholder="Tu nombre"
                className="form-input h-9 w-full rounded-[8px] border border-(--border) bg-(--surface) px-2.5 text-xs"
            />
            <input
                type="email"
                required
                value={waitlistEmail}
                onChange={(e) => setWaitlistEmail(e.target.value)}
                placeholder="tu@correo.cl"
                className="form-input h-9 w-full rounded-[8px] border border-(--border) bg-(--surface) px-2.5 text-xs"
            />
            <button
                type="submit"
                disabled={waitlistBusy}
                className="h-9 w-full rounded-[8px] border border-(--border) bg-(--surface) text-xs font-semibold text-(--fg) hover:border-(--border-strong) disabled:opacity-50"
            >
                {waitlistBusy ? 'Registrando…' : 'Avísame si se liberan entradas'}
            </button>
            {waitlistMsg ? <p className="text-[11px] text-(--accent)">{waitlistMsg}</p> : null}
        </form>
    );

    return (
                                        <div
                                            key={tt.id}
                                            className="flex items-center justify-between gap-3 rounded-xl border border-(--border) bg-(--bg-subtle) p-3.5"
                                        >
                                            <div className="min-w-0 flex-1">
                                                <p className="text-sm font-semibold text-(--fg)">{tt.name}</p>
                                                {tt.description ? (
                                                    <p className="mt-0.5 text-xs text-(--fg-muted)">{tt.description}</p>
                                                ) : null}
                                                <div className="mt-1.5 flex items-center gap-2">
                                                    <span className="text-sm font-semibold text-(--fg)">
                                                        {tt.price === 0 ? 'Gratis' : formatClp(tt.price)}
                                                    </span>
                                                    {available > 0 && available <= 15 ? (
                                                        <span className="text-[11px] font-medium text-(--accent)">
                                                            Últimas {available}
                                                        </span>
                                                    ) : available === 0 ? (
                                                        <span className="text-[11px] font-medium text-(--color-error)">Agotada</span>
                                                    ) : null}
                                                </div>
                                            </div>
                                            <div className="flex items-center gap-2">
                                                <button
                                                    type="button"
                                                    disabled={qty === 0}
                                                    onClick={() => updateQty(tt.id, -1, available, tt.maxPerOrder)}
                                                    aria-label={`Quitar ${tt.name}`}
                                                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-(--border) bg-(--surface) text-(--fg) disabled:opacity-40"
                                                >
                                                    <IconMinus size={14} />
                                                </button>
                                                <span className="w-6 text-center text-sm font-semibold text-(--fg)">{qty}</span>
                                                <button
                                                    type="button"
                                                    disabled={available === 0 || qty >= Math.min(available, tt.maxPerOrder)}
                                                    onClick={() => updateQty(tt.id, 1, available, tt.maxPerOrder)}
                                                    aria-label={`Agregar ${tt.name}`}
                                                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-(--border) bg-(--surface) text-(--fg) disabled:opacity-40"
                                                >
                                                    <IconPlus size={14} />
                                                </button>
                                            </div>
                                        </div>
                                    );
                                })}

                                {hasSeatMap && event.seatMap ? (
                                    <div className="rounded-xl border border-(--border) bg-(--bg-subtle) p-3.5 space-y-3">
                                        <div className="flex items-center justify-between text-xs">
                                            <span className="font-semibold text-(--fg)">Mapa de asientos ({event.seatMap.name})</span>
                                            <span className="text-(--accent) font-medium">{selectedSeatIds.length} seleccionado(s)</span>
                                        </div>
                                        <div className="rounded-lg border border-dashed border-(--border) bg-(--surface) py-1 text-center text-[10px] font-semibold uppercase tracking-wider text-(--fg-muted)">
                                            {event.seatMap.stageLabel}
                                        </div>
                                        <div className="max-h-56 space-y-2.5 overflow-y-auto pr-1">
                                            {event.seatMap.sections.map((sec) => {
                                                const secSeats = event.seatMap!.seats.filter((s) => s.section === sec.name);
                                                const waitlistCard = (
        <form onSubmit={handleJoinWaitlist} className="mt-3 rounded-xl border border-(--border) bg-(--bg-subtle) p-3.5 space-y-2">
            <p className="text-xs font-semibold text-(--fg)">¿Sin cupos? Únete a la lista de espera</p>
            <input
                type="text"
                required
                value={waitlistName}
                onChange={(e) => setWaitlistName(e.target.value)}
                placeholder="Tu nombre"
                className="form-input h-9 w-full rounded-[8px] border border-(--border) bg-(--surface) px-2.5 text-xs"
            />
            <input
                type="email"
                required
                value={waitlistEmail}
                onChange={(e) => setWaitlistEmail(e.target.value)}
                placeholder="tu@correo.cl"
                className="form-input h-9 w-full rounded-[8px] border border-(--border) bg-(--surface) px-2.5 text-xs"
            />
            <button
                type="submit"
                disabled={waitlistBusy}
                className="h-9 w-full rounded-[8px] border border-(--border) bg-(--surface) text-xs font-semibold text-(--fg) hover:border-(--border-strong) disabled:opacity-50"
            >
                {waitlistBusy ? 'Registrando…' : 'Avísame si se liberan entradas'}
            </button>
            {waitlistMsg ? <p className="text-[11px] text-(--accent)">{waitlistMsg}</p> : null}
        </form>
    );

    return (
                                                    <div key={sec.id} className="space-y-1">
                                                        <p className="text-[11px] font-semibold text-(--fg-secondary)">{sec.name}</p>
                                                        <div className="flex flex-wrap gap-1">
                                                            {secSeats.map((seat) => {
                                                                const isSelected = selectedSeatIds.includes(seat.id);
                                                                const disabled = seat.status !== 'available';
                                                                const waitlistCard = (
        <form onSubmit={handleJoinWaitlist} className="mt-3 rounded-xl border border-(--border) bg-(--bg-subtle) p-3.5 space-y-2">
            <p className="text-xs font-semibold text-(--fg)">¿Sin cupos? Únete a la lista de espera</p>
            <input
                type="text"
                required
                value={waitlistName}
                onChange={(e) => setWaitlistName(e.target.value)}
                placeholder="Tu nombre"
                className="form-input h-9 w-full rounded-[8px] border border-(--border) bg-(--surface) px-2.5 text-xs"
            />
            <input
                type="email"
                required
                value={waitlistEmail}
                onChange={(e) => setWaitlistEmail(e.target.value)}
                placeholder="tu@correo.cl"
                className="form-input h-9 w-full rounded-[8px] border border-(--border) bg-(--surface) px-2.5 text-xs"
            />
            <button
                type="submit"
                disabled={waitlistBusy}
                className="h-9 w-full rounded-[8px] border border-(--border) bg-(--surface) text-xs font-semibold text-(--fg) hover:border-(--border-strong) disabled:opacity-50"
            >
                {waitlistBusy ? 'Registrando…' : 'Avísame si se liberan entradas'}
            </button>
            {waitlistMsg ? <p className="text-[11px] text-(--accent)">{waitlistMsg}</p> : null}
        </form>
    );

    return (
                                                                    <button
                                                                        key={seat.id}
                                                                        type="button"
                                                                        disabled={disabled}
                                                                        onClick={() => toggleSeat(seat)}
                                                                        title={`${seat.label} (${seat.status})`}
                                                                        className={`h-6 min-w-7 rounded px-1 text-[10px] font-semibold transition ${
                                                                            isSelected
                                                                                ? 'bg-(--accent) text-(--accent-contrast)'
                                                                                : disabled
                                                                                    ? 'cursor-not-allowed bg-(--border) text-(--fg-muted) opacity-50'
                                                                                    : 'border border-(--border) bg-(--surface) text-(--fg) hover:border-(--accent)'
                                                                        }`}
                                                                    >
                                                                        {seat.rowLabel}{seat.seatNumber}
                                                                    </button>
                                                                );
                                                            })}
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </div>
                                ) : null}

                                <div className="rounded-xl border border-(--border) bg-(--bg-subtle) p-3">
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
                                            className="form-input h-9 flex-1 rounded-[8px] border border-(--border) bg-(--surface) px-2.5 text-xs uppercase"
                                        />
                                        <button
                                            type="button"
                                            disabled={applyingCoupon || !couponCode.trim()}
                                            onClick={() => void handleApplyCoupon()}
                                            className="h-9 rounded-[8px] border border-(--border) bg-(--surface) px-3 text-xs font-semibold text-(--fg) hover:bg-(--bg-subtle) disabled:opacity-40"
                                        >
                                            {applyingCoupon ? '…' : 'Aplicar'}
                                        </button>
                                    </div>
                                    {couponFeedback ? (
                                        <p className={`mt-1.5 text-[11px] ${appliedCoupon ? 'text-(--accent) font-medium' : 'text-(--fg-muted)'}`}>
                                            {couponFeedback}
                                        </p>
                                    ) : null}
                                </div>

                                <div className="border-t border-(--border) pt-4 space-y-2 text-sm">
                                    <div className="flex justify-between text-(--fg-secondary)">
                                        <span>Entradas ({totalSelected})</span>
                                        <span>{subtotal === 0 ? 'Gratis' : formatClp(subtotal)}</span>
                                    </div>
                                    {appliedCoupon && appliedCoupon.discountAmount > 0 ? (
                                        <div className="flex justify-between text-(--accent)">
                                            <span>Descuento ({appliedCoupon.code})</span>
                                            <span>-{formatClp(appliedCoupon.discountAmount)}</span>
                                        </div>
                                    ) : null}
                                    <div className="flex justify-between text-(--fg-secondary)">
                                        <span>Cargo por servicio SimpleTickets</span>
                                        <span className="font-medium text-(--accent)">$0</span>
                                    </div>
                                    <div className="flex justify-between border-t border-(--border) pt-2 text-base font-semibold text-(--fg)">
                                        <span>Total final</span>
                                        <span>{finalTotal === 0 ? 'Gratis' : formatClp(finalTotal)}</span>
                                    </div>
                                </div>

                                <button
                                    type="button"
                                    disabled={totalSelected === 0}
                                    onClick={() => setStep('details')}
                                    className="mt-2 h-11 w-full rounded-[10px] bg-(--accent) text-sm font-semibold text-(--accent-contrast) transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                                >
                                    Continuar
                                </button>

                                {hasSoldOutTypes ? waitlistCard : null}
                            </div>
                        ) : (
                            <form onSubmit={handleCheckoutSubmit} className="mt-4 space-y-3.5">
                                <div className="rounded-xl bg-(--bg-subtle) px-3.5 py-2.5 text-xs text-(--fg-secondary)">
                                    {totalSelected} entrada(s) · Total a pagar:{' '}
                                    <strong className="text-(--fg)">{finalTotal === 0 ? 'Gratis' : formatClp(finalTotal)}</strong>
                                    {appliedCoupon ? (
                                        <span className="ml-1.5 text-(--accent)">(cupón {appliedCoupon.code})</span>
                                    ) : null}
                                    <button
                                        type="button"
                                        onClick={() => setStep('select')}
                                        className="ml-2 font-semibold text-(--accent) underline"
                                    >
                                        Cambiar
                                    </button>
                                </div>

                                <div className="grid gap-3 sm:grid-cols-2">
                                    <div>
                                        <label className="mb-1 block text-xs font-medium text-(--fg-secondary)">Nombre *</label>
                                        <input
                                            type="text"
                                            required
                                            value={buyerFirstName}
                                            onChange={(e) => setBuyerFirstName(e.target.value)}
                                            className="form-input h-10 w-full rounded-[10px] border border-(--border) bg-(--bg-subtle) px-3 text-sm"
                                            placeholder="Camila"
                                        />
                                    </div>
                                    <div>
                                        <label className="mb-1 block text-xs font-medium text-(--fg-secondary)">Apellido *</label>
                                        <input
                                            type="text"
                                            required
                                            value={buyerLastName}
                                            onChange={(e) => setBuyerLastName(e.target.value)}
                                            className="form-input h-10 w-full rounded-[10px] border border-(--border) bg-(--bg-subtle) px-3 text-sm"
                                            placeholder="Rojas"
                                        />
                                    </div>
                                </div>

                                <div>
                                    <label className="mb-1 block text-xs font-medium text-(--fg-secondary)">Correo electrónico *</label>
                                    <input
                                        type="email"
                                        required
                                        value={buyerEmail}
                                        onChange={(e) => setBuyerEmail(e.target.value)}
                                        className="form-input h-10 w-full rounded-[10px] border border-(--border) bg-(--bg-subtle) px-3 text-sm"
                                        placeholder="camila@correo.cl"
                                    />
                                    <p className="mt-1 text-[11px] text-(--fg-muted)">Enviaremos tus entradas QR y enlace de descarga a este correo.</p>
                                </div>

                                <div>
                                    <label className="mb-1 block text-xs font-medium text-(--fg-secondary)">Teléfono (opcional)</label>
                                    <input
                                        type="tel"
                                        value={buyerPhone}
                                        onChange={(e) => setBuyerPhone(e.target.value)}
                                        className="form-input h-10 w-full rounded-[10px] border border-(--border) bg-(--bg-subtle) px-3 text-sm"
                                        placeholder="+56 9 1234 5678"
                                    />
                                </div>

                                <div>
                                    <label className="mb-1 block text-xs font-medium text-(--fg-secondary)">Código de descuento (opcional)</label>
                                    <div className="flex gap-2">
                                        <input
                                            type="text"
                                            value={couponCode}
                                            onChange={(e) => {
                                                setCouponCode(e.target.value);
                                                setAppliedCoupon(null);
                                            }}
                                            className="form-input h-10 flex-1 rounded-[10px] border border-(--border) bg-(--bg-subtle) px-3 text-sm uppercase"
                                            placeholder="EJ: AMIGOS10"
                                        />
                                        <button
                                            type="button"
                                            disabled={applyingCoupon || !couponCode.trim()}
                                            onClick={() => void handleApplyCoupon()}
                                            className="h-10 rounded-[10px] border border-(--border) bg-(--surface) px-3.5 text-xs font-semibold text-(--fg) hover:bg-(--bg-subtle) disabled:opacity-40"
                                        >
                                            {applyingCoupon ? 'Validando…' : 'Aplicar'}
                                        </button>
                                    </div>
                                    {couponFeedback ? (
                                        <p className={`mt-1 text-[11px] ${appliedCoupon ? 'text-(--accent)' : 'text-(--fg-muted)'}`}>
                                            {couponFeedback}
                                        </p>
                                    ) : null}
                                </div>

                                <label className="flex items-start gap-2 text-xs text-(--fg-secondary)">
                                    <input
                                        type="checkbox"
                                        checked={acceptTerms}
                                        onChange={(e) => setAcceptTerms(e.target.checked)}
                                        className="mt-0.5"
                                    />
                                    <span>
                                        Acepto los <Link href="/terminos" className="underline">términos</Link> y la{' '}
                                        <Link href="/privacidad" className="underline">política de privacidad</Link> (Ley 21.719).
                                    </span>
                                </label>

                                <label className="flex items-start gap-2 text-xs text-(--fg-muted)">
                                    <input
                                        type="checkbox"
                                        checked={marketingOptIn}
                                        onChange={(e) => setMarketingOptIn(e.target.checked)}
                                        className="mt-0.5"
                                    />
                                    <span>Quiero recibir novedades de futuros eventos de este organizador.</span>
                                </label>

                                {error ? (
                                    <div className="flex items-start gap-2 rounded-xl border border-(--color-error-border) bg-(--color-error-bg) p-3 text-xs text-(--color-error-text)">
                                        <IconAlertCircle size={16} className="mt-0.5 shrink-0" />
                                        <span>{error}</span>
                                    </div>
                                ) : null}

                                <button
                                    type="submit"
                                    disabled={submitting}
                                    className="flex h-11 w-full items-center justify-center gap-2 rounded-[10px] bg-(--accent) text-sm font-semibold text-(--accent-contrast) transition hover:opacity-90 disabled:opacity-50"
                                >
                                    <IconLock size={15} />
                                    {submitting
                                        ? 'Reservando entradas…'
                                        : finalTotal === 0
                                            ? 'Confirmar entradas gratis'
                                            : `Ir a pagar ${formatClp(finalTotal)}`}
                                </button>
                                <p className="text-center text-[11px] text-(--fg-muted)">
                                    Reserva garantizada por 15 minutos al iniciar el pago.
                                </p>
                            </form>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}
