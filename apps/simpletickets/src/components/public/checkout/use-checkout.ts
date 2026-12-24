'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '@simple/auth';
import {
    DEFAULT_TICKET_EVENT_SETTINGS,
    findOrphanSeat,
    type CreateTicketCheckoutInput,
    type TicketAnswerMap,
    type TicketCheckoutQuote,
    type TicketEventView,
    type TicketSeatView,
    type TicketTicketTypeView,
} from '@simple/types';
import { fetchPublicEventBySlug, submitTicketCheckout, TicketsApiError } from '@/lib/tickets-api';
import { quoteCheckout, trackEvent } from '@/lib/tickets-public-api';
import { trackPixel } from '@/components/public/event-pixels';
import { resolveTrafficSource } from '@/lib/traffic-source';
import { plural } from '@/lib/format';

export type CheckoutParams = {
    code: string | null;
    promoter: string | null;
    referral: string | null;
    accessPass: string | null;
    cart: string | null;
};

export type AttendeeDraft = { firstName: string; lastName: string; email: string; answers: TicketAnswerMap };
export type BuyerDraft = { firstName: string; lastName: string; email: string; phone: string };

const EMPTY_ATTENDEE: AttendeeDraft = { firstName: '', lastName: '', email: '', answers: {} };

export const typeAvailable = (type: TicketTicketTypeView) => Math.max(0, type.available ?? (type.quantity - type.sold - type.reserved));

/** `typeId:2,typeId:1` del enlace de recuperación o de compra directa. */
function parseCart(cart: string | null, types: TicketTicketTypeView[]): Record<string, number> {
    const result: Record<string, number> = {};
    for (const part of (cart ?? '').split(',')) {
        const [id, qty] = part.split(':');
        const type = types.find((t) => t.id === id);
        if (type) result[type.id] = Math.max(0, Math.min(Number(qty) || 1, type.maxPerOrder, typeAvailable(type)));
    }
    return result;
}

export function useCheckout({ initialEvent, params, onDone }: {
    initialEvent: TicketEventView;
    params: CheckoutParams;
    onDone: (result: { checkoutUrl: string | null; orderUrl: string }) => void;
}) {
    const { user } = useAuth();
    const [event, setEvent] = useState(initialEvent);
    const settings = event.settings ?? DEFAULT_TICKET_EVENT_SETTINGS;
    const types = useMemo(() => event.ticketTypes.filter((t) => t.isActive !== false), [event.ticketTypes]);

    const [inviteCode, setInviteCode] = useState<string | null>(initialEvent.hasInviteCode ? null : params.code);
    const [quantities, setQuantities] = useState<Record<string, number>>(() => parseCart(params.cart, initialEvent.ticketTypes));
    const [customPrices, setCustomPrices] = useState<Record<string, number>>({});
    const [seatIds, setSeatIds] = useState<string[]>([]);
    const [addonQty, setAddonQty] = useState<Record<string, number>>({});
    const [resaleId, setResaleId] = useState<string | null>(null);
    const [couponCode, setCouponCode] = useState(params.code ?? '');
    const [appliedCoupon, setAppliedCoupon] = useState(params.code ?? '');
    const [giftCardCode, setGiftCardCode] = useState('');
    const [appliedGiftCard, setAppliedGiftCard] = useState('');
    const [donation, setDonation] = useState(0);
    const [buyer, setBuyer] = useState<BuyerDraft>({ firstName: '', lastName: '', email: '', phone: '' });
    const [answers, setAnswers] = useState<TicketAnswerMap>({});
    const [attendees, setAttendees] = useState<Record<string, AttendeeDraft>>({});
    const [paymentMethod, setPaymentMethod] = useState<'mercadopago' | 'bank_transfer'>(
        initialEvent.organizer?.mpConnected === false && initialEvent.organizer.acceptsBankTransfer ? 'bank_transfer' : 'mercadopago',
    );
    const [transferReference, setTransferReference] = useState('');
    const [acceptTerms, setAcceptTerms] = useState(false);
    const [marketingOptIn, setMarketingOptIn] = useState(false);
    const [queueToken, setQueueToken] = useState<string | null>(null);
    const [quote, setQuote] = useState<TicketCheckoutQuote | null>(null);
    const [quoting, setQuoting] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [step, setStep] = useState<'select' | 'details'>('select');
    const source = useRef<string | null>(null);
    const started = useRef(false);
    const attempt = useRef<{ key: string; fingerprint: string } | null>(null);

    useEffect(() => {
        source.current = resolveTrafficSource(initialEvent.slug);
        trackEvent(initialEvent.slug, 'view', source.current);
    }, [initialEvent.slug]);

    useEffect(() => {
        if (!user) return;
        const [first = '', ...rest] = (user.name ?? '').trim().split(/\s+/);
        setBuyer((prev) => ({
            ...prev,
            firstName: prev.firstName || first,
            lastName: prev.lastName || rest.join(' '),
            email: prev.email || user.email || '',
        }));
    }, [user]);

    // ── Selección ────────────────────────────────────────────────────────────
    const seats = event.seatMap?.seats ?? [];
    const seatType = useCallback((seat: TicketSeatView) => seat.ticketTypeId || types[0]?.id || '', [types]);
    const seatedTypeIds = useMemo(() => new Set(seats.map(seatType)), [seats, seatType]);

    const selectSeats = useCallback((next: string[]) => {
        setSeatIds(next);
        setResaleId(null);
        setError(null);
        setQuantities((prev) => {
            const result = { ...prev };
            for (const typeId of seatedTypeIds) {
                const count = seats.filter((s) => next.includes(s.id) && seatType(s) === typeId).length;
                result[typeId] = Math.ceil(count / (types.find((t) => t.id === typeId)?.admitsPerUnit ?? 1));
            }
            return result;
        });
    }, [seatedTypeIds, seats, seatType, types]);

    const updateQty = useCallback((type: TicketTicketTypeView, delta: number) => {
        setError(null);
        setResaleId(null);
        setQuantities((prev) => {
            const max = Math.min(typeAvailable(type), type.maxPerOrder);
            const min = Math.max(1, type.minPerOrder);
            const current = prev[type.id] ?? 0;
            let next = current + delta;
            // Al sumar o quitar se salta directo al mínimo o a cero.
            if (next > 0 && next < min) next = delta > 0 ? min : 0;
            return { ...prev, [type.id]: Math.max(0, Math.min(max, next)) };
        });
    }, []);

    const selected = useMemo(() => types.filter((t) => (quantities[t.id] ?? 0) > 0), [types, quantities]);
    const ticketCount = resaleId ? 1 : selected.reduce((sum, t) => sum + (quantities[t.id] ?? 0), 0);
    const addons = useMemo(() => (event.addons ?? []).filter((a) => a.isActive
        && (a.ticketTypeIds.length === 0 || selected.some((t) => a.ticketTypeIds.includes(t.id)))), [event.addons, selected]);

    const items = useMemo(() => selected.map((t) => ({
        ticketTypeId: t.id,
        quantity: quantities[t.id] ?? 0,
        ...(t.flexiblePrice ? { customPrice: Math.max(t.price, customPrices[t.id] ?? t.price) } : {}),
    })), [selected, quantities, customPrices]);
    const addonItems = useMemo(() => addons.filter((a) => (addonQty[a.id] ?? 0) > 0).map((a) => ({ addonId: a.id, quantity: addonQty[a.id]! })), [addons, addonQty]);

    /** Una casilla por persona cuando el organizador pide nombres o preguntas por asistente. */
    const attendeeQuestions = settings.questions.filter((q) => q.scope === 'attendee');
    const attendeeSlots = useMemo(() => {
        if (resaleId || (!settings.requireAttendeeNames && attendeeQuestions.length === 0)) return [];
        return selected.flatMap((t) => Array.from({ length: (quantities[t.id] ?? 0) * (t.admitsPerUnit ?? 1) }, (_, i) => ({ key: `${t.id}:${i}`, typeId: t.id, label: `${t.name} · ${i + 1}` })));
    }, [selected, quantities, resaleId, settings.requireAttendeeNames, attendeeQuestions.length]);

    // ── Cotización: el servidor calcula siempre el precio que se muestra ──
    const resale = event.resale?.find((r) => r.id === resaleId) ?? null;
    const quotePayload = useMemo(() => (resale || items.length === 0 ? null : {
        items, addons: addonItems, donationAmount: donation,
        couponCode: appliedCoupon.trim() || null, giftCardCode: appliedGiftCard.trim() || null,
        referralCode: params.referral, inviteCode,
    }), [resale, items, addonItems, donation, appliedCoupon, appliedGiftCard, params.referral, inviteCode]);

    useEffect(() => {
        if (!quotePayload) {
            setQuote(null);
            return;
        }
        let active = true;
        setQuoting(true);
        const timer = setTimeout(() => {
            quoteCheckout(event.slug, quotePayload)
                .then((res) => { if (active) setQuote(res); })
                .catch((err) => {
                    if (!active) return;
                    setQuote(null);
                    setError(err instanceof Error ? err.message : 'No pudimos calcular el total.');
                })
                .finally(() => { if (active) setQuoting(false); });
        }, 250);
        return () => { active = false; clearTimeout(timer); };
    }, [quotePayload, event.slug]);

    const total = resale ? resale.price : quote?.total ?? 0;
    const ready = ticketCount > 0 && (Boolean(resale) || (Boolean(quote) && !quoting));

    // ── Acciones ─────────────────────────────────────────────────────────────
    const reload = useCallback(async (code?: string | null) => {
        const fresh = await fetchPublicEventBySlug(event.slug, code ?? inviteCode ?? appliedCoupon);
        if (fresh) setEvent(fresh);
        return fresh;
    }, [event.slug, inviteCode, appliedCoupon]);

    const unlock = useCallback(async (code: string) => {
        const fresh = await fetchPublicEventBySlug(event.slug, code);
        if (!fresh || fresh.ticketTypes.length === 0) return false;
        setInviteCode(code);
        setEvent(fresh);
        return true;
    }, [event.slug]);

    const applyCoupon = useCallback(async () => {
        const code = couponCode.trim();
        setAppliedCoupon(code);
        // El código también puede mostrar entradas que no estaban a la vista.
        if (code) await reload(event.visibility === 'invite_only' ? inviteCode : code);
    }, [couponCode, reload, event.visibility, inviteCode]);

    const continueToDetails = useCallback(() => {
        setError(null);
        for (const typeId of seatedTypeIds) {
            const type = types.find((t) => t.id === typeId);
            const needed = (quantities[typeId] ?? 0) * (type?.admitsPerUnit ?? 1);
            const chosen = seats.filter((s) => seatIds.includes(s.id) && seatType(s) === typeId).length;
            if (needed !== chosen) {
                setError(`Faltan ${plural(needed - chosen, 'butaca')} para completar "${type?.name}".`);
                return;
            }
        }
        const lonely = settings.preventOrphanSeats && seatIds.length ? findOrphanSeat(seats, new Set(seatIds)) : null;
        if (lonely) {
            setError(`Tu selección deja sola la butaca ${lonely}. Elige otras que queden juntas.`);
            return;
        }
        if (!started.current) {
            started.current = true;
            trackEvent(event.slug, 'checkout_start', source.current);
            trackPixel('InitiateCheckout', { value: total, currency: 'CLP' });
        }
        setStep('details');
    }, [seatedTypeIds, types, quantities, seats, seatIds, seatType, settings.preventOrphanSeats, event.slug, total]);

    const setAttendee = useCallback((key: string, patch: Partial<AttendeeDraft>) => {
        setAttendees((prev) => ({ ...prev, [key]: { ...(prev[key] ?? EMPTY_ATTENDEE), ...patch } }));
    }, []);

    async function submit() {
        setError(null);
        if (!acceptTerms) {
            setError('Debes aceptar los términos y la política de privacidad.');
            return;
        }
        const payload: Omit<CreateTicketCheckoutInput, 'idempotencyKey'> = {
            buyerFirstName: buyer.firstName.trim(),
            buyerLastName: buyer.lastName.trim(),
            buyerName: `${buyer.firstName} ${buyer.lastName}`.trim(),
            buyerEmail: buyer.email.trim(),
            buyerPhone: buyer.phone.trim() || null,
            marketingOptIn,
            acceptTerms: true,
            queueToken,
            inviteCode,
            trafficSource: source.current,
            promoterCode: params.promoter,
            expectedTotal: total,
            ...(total > 0 ? { paymentMethod, transferReference: paymentMethod === 'bank_transfer' ? transferReference.trim() || null : null } : {}),
            ...(resale ? { items: [], resaleListingId: resale.id } : {
                items,
                addons: addonItems,
                answers,
                donationAmount: donation,
                couponCode: quote?.couponError ? null : appliedCoupon.trim() || null,
                giftCardCode: quote?.giftCardError ? null : appliedGiftCard.trim() || null,
                referralCode: quote?.referralError ? null : params.referral,
                accessPass: params.accessPass,
                ...(seatIds.length ? { seatIds } : {}),
                ...(attendeeSlots.length ? {
                    attendees: attendeeSlots.map((slot) => {
                        const a = attendees[slot.key] ?? EMPTY_ATTENDEE;
                        return { ticketTypeId: slot.typeId, firstName: a.firstName.trim(), lastName: a.lastName.trim(), email: a.email.trim() || null, answers: a.answers };
                    }),
                } : {}),
            }),
        };
        // Misma compra, misma llave: reintentar no duplica. Si algo cambió, es otra compra.
        const fingerprint = JSON.stringify(payload);
        if (attempt.current?.fingerprint !== fingerprint) attempt.current = { key: crypto.randomUUID(), fingerprint };

        setSubmitting(true);
        try {
            const res = await submitTicketCheckout(event.slug, { ...payload, idempotencyKey: attempt.current.key });
            onDone({ checkoutUrl: res.checkoutUrl ?? null, orderUrl: `/orden/${encodeURIComponent(res.order.publicId)}?token=${encodeURIComponent(res.order.accessToken)}` });
        } catch (err) {
            setSubmitting(false);
            setError(err instanceof Error ? err.message : 'No pudimos procesar la compra.');
            attempt.current = null;
            const code = err instanceof TicketsApiError ? err.code : null;
            if (code === 'QUEUE_TURN_REQUIRED') setQueueToken(null);
            // Precio, butacas o cupos cambiaron: se muestra lo vigente.
            const fresh = await reload().catch(() => null);
            if (fresh?.seatMap && seatIds.length) {
                const open = new Set(fresh.seatMap.seats.filter((s) => s.status === 'available').map((s) => s.id));
                if (seatIds.some((id) => !open.has(id))) {
                    selectSeats(seatIds.filter((id) => open.has(id)));
                    setStep('select');
                }
            }
        }
    }

    return {
        event, settings, types, step, setStep, error, setError, submitting, submit, reload, unlock, continueToDetails,
        quantities, updateQty, customPrices, setCustomPrices, ticketCount, seatIds, selectSeats, seatedTypeIds, seatType,
        addons, addonQty, setAddonQty, resale, resaleId, setResaleId,
        couponCode, setCouponCode, appliedCoupon, applyCoupon, giftCardCode, setGiftCardCode, applyGiftCard: () => setAppliedGiftCard(giftCardCode.trim()), appliedGiftCard,
        donation, setDonation, buyer, setBuyer, answers, setAnswers, attendees, setAttendee, attendeeSlots, attendeeQuestions,
        paymentMethod, setPaymentMethod, transferReference, setTransferReference, acceptTerms, setAcceptTerms, marketingOptIn, setMarketingOptIn,
        queueToken, setQueueToken, quote, quoting, total, ready, hasAccessPass: Boolean(params.accessPass),
    };
}

export type Checkout = ReturnType<typeof useCheckout>;
