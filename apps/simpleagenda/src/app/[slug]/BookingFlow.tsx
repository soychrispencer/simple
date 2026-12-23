'use client';

import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
    IconCalendar,
    IconClock,
    IconChevronLeft,
    IconChevronRight,
    IconLoader2,
    IconCheck,
    IconX,
    IconAlertCircle,
    IconUser,
    IconMail,
    IconPhone,
    IconCalendarEvent,
    IconVideo,
    IconBrandWhatsapp,
    IconMapPin,
    IconBolt,
    IconChevronDown,
} from '@tabler/icons-react';
import { fetchPublicPaymentRequirement, fetchPublicSlots, fetchPublicAvailableDays, bookAppointment, rememberAdRefFromUrl, retryPublicBookingCheckout, fetchPublicBookingPaymentStatus, validatePublicPromo, type PublicAvailableDay, type TimeSlot, type PaymentMethods, type RecurrenceFrequency } from '@/lib/agenda-api';
import { track } from '@/lib/analytics';
import { PublicWaitlistForm } from './public-waitlist-form';
import { PanelScrollModal } from '@simple/ui/panel';
import { ReservationTicket } from '@/components/agenda/reservation-ticket';
import { detectBrowserTimezone, timezoneShortLabel, resolveBookingModality, bookingTermsFromRecord } from '@simple/utils';
import {
    buildBookingShareWaMessage,
    buildWhatsAppClickUrl,
    formatAppointmentWhenLabel,
} from '@/lib/whatsapp-click';
import { meetingProviderLabel } from '@/lib/meeting-url';
import { depositAmountFor, depositPolicySentence } from '@/lib/deposit';

type PreconsultField = { id: string; label: string; type: 'text' | 'textarea' | 'select' | 'checkbox' | 'number'; required: boolean; placeholder?: string; options?: string[] };

type Service = {
    id: string;
    name: string;
    description?: string | null;
    durationMinutes: number;
    price: string | null;
    currency: string;
    isOnline: boolean;
    isPresential: boolean;
    preconsultFields?: PreconsultField[];
    /** Consentimiento informado que se firma al reservar (null = no se pide). */
    consentText?: string | null;
    kind?: string;
    /** Fechas publicadas de una sesión grupal. */
    sessions?: Array<{ startsAt: string; seatsLeft: number }>;
};

export type BookingFlowHandle = {
    /** Abre la reserva; con `preset` salta directo a los datos con esa hora elegida. */
    openService: (serviceId: string, preset?: { date: string; slot: TimeSlot }) => void;
};

type BookingFlowProps = {
    profile: PublicProfile;
    hasCustomAccent?: boolean;
    /** En operator site: oculta lista plana y usa tarjetas externas. */
    embedded?: boolean;
    /** Texto de ayuda mientras no hay servicio elegido; solo tiene sentido dentro de un panel de reserva. */
    showIdleHint?: boolean;
};

type PublicProfile = {
    /** Centro sin plan Negocios: no se puede reservar. */
    bookingPaused?: boolean;
    bookingClosed?: boolean;
    slug: string;
    displayName: string;
    whatsappRemindersAvailable?: boolean;
    profession: string | null;
    timezone: string;
    bookingWindowDays: number;
    allowsRecurrentBooking: boolean;
    encuadre?: string | null;
    bookingTermsText?: string | null;
    requiresAdvancePayment: boolean;
    advancePaymentInstructions: string | null;
    /** Abono al reservar (null = se paga el total). */
    deposit?: { type: 'percent' | 'fixed'; value: number; noShowPolicy: string; cancellationHours: number } | null;
    /** Regla de inasistencia sobre lo pagado por adelantado (total o abono). */
    noShowPolicy?: { policy: string; cancellationHours: number } | null;
    paymentMethods: PaymentMethods;
    services: Service[];
    locations?: Array<{ id: string; name: string; addressLine?: string | null }>;
    schedule?: {
        alwaysOpen?: boolean;
        rules?: Array<{ dayOfWeek: number; isActive: boolean; modality?: string | null }>;
    };
};

/** Lo que se paga al reservar: el abono (si el profesional lo usa) o el total. */
function advanceForProfile(profile: Pick<PublicProfile, 'deposit'>, price: number) {
    return depositAmountFor(
        profile.deposit ? { advancePaymentMode: 'deposit', depositType: profile.deposit.type, depositValue: profile.deposit.value } : null,
        price,
    );
}

type Step = 'idle' | 'date' | 'info' | 'preconsult' | 'consent' | 'encuadre' | 'payment' | 'confirmed';
type BookingPaymentMethod = 'mp' | 'link' | 'transfer' | 'manual';
type BookingResult = {
    id: string;
    status: string;
    paymentStatus: string;
    modality?: string | null;
    meetingUrl?: string | null;
    location?: string | null;
};

const MONTHS_ES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const DAYS_ES = ['D', 'L', 'M', 'X', 'J', 'V', 'S'];
const DEMO_PROFILES = new Set(['dra-valentina', 'esteban-carrasco', 'camila-silva', 'demo-plataforma-agenda']);

function calendarDate(value: string) {
    return new Date(value).toISOString().replace(/[-:]|\.\d{3}/g, '');
}

function calendarText(value: string) {
    return value.replace(/\\/g, '\\\\').replace(/\r\n|\n|\r/g, '\\n').replace(/[,;]/g, '\\$&');
}

function downloadCalendarEvent(booking: BookingResult, slot: TimeSlot, summary: string) {
    const event = [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//SimpleAgenda//Cita//ES',
        'BEGIN:VEVENT',
        `UID:${booking.id}@simpleagenda.app`,
        `DTSTAMP:${calendarDate(new Date().toISOString())}`,
        `DTSTART:${calendarDate(slot.startsAt)}`,
        `DTEND:${calendarDate(slot.endsAt)}`,
        `SUMMARY:${calendarText(summary)}`,
        booking.location ? `LOCATION:${calendarText(booking.location)}` : '',
        booking.meetingUrl ? `DESCRIPTION:${calendarText(booking.meetingUrl)}` : '',
        'END:VEVENT',
        'END:VCALENDAR',
    ].filter(Boolean).join('\r\n') + '\r\n';
    const fileUrl = URL.createObjectURL(new Blob([event], { type: 'text/calendar;charset=utf-8' }));
    const link = document.createElement('a');
    link.download = 'cita-simpleagenda.ics';
    link.href = fileUrl;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(fileUrl), 2000);
}

function formatDate(iso: string, tz: string): string {
    return new Date(iso).toLocaleDateString('es-CL', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        timeZone: tz,
    });
}

function formatTime(iso: string, tz: string): string {
    return new Date(iso).toLocaleTimeString('es-CL', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
        timeZone: tz,
    });
}

// Datos del paciente guardados solo en este dispositivo para que no los escriba de nuevo.
const SAVED_PATIENT_KEY = 'simpleagenda:paciente';
type SavedPatient = { name: string; lastName: string; email: string; phone: string };

function readSavedPatient(): SavedPatient | null {
    try {
        const raw = window.localStorage.getItem(SAVED_PATIENT_KEY);
        if (!raw) return null;
        const data = JSON.parse(raw) as Partial<SavedPatient>;
        if (typeof data.name !== 'string' || !data.name.trim()) return null;
        return {
            name: data.name,
            lastName: typeof data.lastName === 'string' ? data.lastName : '',
            email: typeof data.email === 'string' ? data.email : '',
            phone: typeof data.phone === 'string' ? data.phone : '',
        };
    } catch {
        return null;
    }
}

function writeSavedPatient(patient: SavedPatient | null) {
    try {
        if (patient) window.localStorage.setItem(SAVED_PATIENT_KEY, JSON.stringify(patient));
        else window.localStorage.removeItem(SAVED_PATIENT_KEY);
    } catch {
        // Sin almacenamiento disponible (modo privado): no pasa nada.
    }
}

function formattedPrice(price: string | null, currency: string): string {
    if (!price) return 'Consultar precio';
    return new Intl.NumberFormat('es-CL', { style: 'currency', currency, minimumFractionDigits: 0 }).format(parseFloat(price));
}

/** Nombre legible de la zona horaria, p. ej. "hora de verano de Chile". */
function timezoneLongName(tz: string): string {
    try {
        const name = new Intl.DateTimeFormat('es-CL', { timeZone: tz, timeZoneName: 'long' })
            .formatToParts(new Date())
            .find((part) => part.type === 'timeZoneName')?.value;
        return name ? name.charAt(0).toLowerCase() + name.slice(1) : timezoneShortLabel(tz);
    } catch {
        return timezoneShortLabel(tz);
    }
}

/** Primer y último día (YYYY-MM-DD) de un mes; `month` es 0-11. */
function monthRange(year: number, month: number): { from: string; to: string } {
    const pad = (n: number) => String(n).padStart(2, '0');
    const lastDay = new Date(year, month + 1, 0).getDate();
    return { from: `${year}-${pad(month + 1)}-01`, to: `${year}-${pad(month + 1)}-${pad(lastDay)}` };
}

export default forwardRef<BookingFlowHandle, BookingFlowProps>(function BookingFlow({ profile, embedded = false, hasCustomAccent = false, showIdleHint = true }, ref) {
    const searchParams = useSearchParams();
    const returnedPayment = searchParams.get('payment');
    const returnedAppointmentId = ['success', 'pending', 'failure'].includes(returnedPayment ?? '') ? searchParams.get('appt') : null;
    const isDemo = DEMO_PROFILES.has(profile.slug);
    const clientTz = useMemo(() => detectBrowserTimezone(), []);
    const professionalTz = profile.timezone;
    const bookingTermsText = bookingTermsFromRecord(profile);
    const showDualTimezone = clientTz !== professionalTz;
    const [step, setStep] = useState<Step>('idle');
    const [selectedService, setSelectedService] = useState<Service | null>(null);
    const [bookingModality, setBookingModality] = useState<'online' | 'presential'>('online');

    // Date picker state
    const todayYmd = (() => {
        try {
            return new Intl.DateTimeFormat('en-CA', {
                timeZone: professionalTz,
                year: 'numeric',
                month: '2-digit',
                day: '2-digit',
            }).format(new Date());
        } catch {
            return new Date().toISOString().slice(0, 10);
        }
    })();
    const [todayY, todayM, todayD] = todayYmd.split('-').map(Number);
    const [viewYear, setViewYear] = useState(todayY);
    const [viewMonth, setViewMonth] = useState(todayM - 1);
    const [selectedDate, setSelectedDate] = useState<string | null>(null); // YYYY-MM-DD

    // Días con horas libres del mes visible (null = sin datos: se cae al horario semanal).
    const [monthDays, setMonthDays] = useState<Map<string, PublicAvailableDay> | null>(null);
    const [monthDaysLoading, setMonthDaysLoading] = useState(false);
    const [firstAvailable, setFirstAvailable] = useState<PublicAvailableDay | null>(null);
    const availableDaysCacheRef = useRef<Map<string, PublicAvailableDay[] | null>>(new Map());
    const autoPickDoneRef = useRef(false);
    const autoAdvanceCountRef = useRef(0);
    const [moreOptionsOpen, setMoreOptionsOpen] = useState(false);

    // Time slots
    const [slots, setSlots] = useState<TimeSlot[]>([]);
    const [loadingSlots, setLoadingSlots] = useState(false);
    const [slotsError, setSlotsError] = useState(false);
    const [slotsRetry, setSlotsRetry] = useState(0);
    const slotsCacheRef = useRef<Map<string, TimeSlot[]>>(new Map());
    const [selectedSlot, setSelectedSlot] = useState<TimeSlot | null>(null);
    const [selectedLocationId, setSelectedLocationId] = useState<string>(profile.locations?.[0]?.id ?? '');
    const [copiedBank, setCopiedBank] = useState(false);
    const slotsHeading = useRef<HTMLHeadingElement>(null);
    const nameInputId = 'agenda-booking-name';

    // Patient info
    const [clientName, setClientName] = useState('');
    const [clientLastName, setClientLastName] = useState('');
    const [clientEmail, setClientEmail] = useState('');
    const [clientPhone, setClientPhone] = useState('');
    /** Pago anticipado según la ficha del paciente (null = regla general del perfil). */
    const [clientRequiresAdvance, setClientRequiresAdvance] = useState<boolean | null>(null);
    const [checkingContact, setCheckingContact] = useState(false);
    const [whatsappReminderOptIn, setWhatsappReminderOptIn] = useState(false);
    const [clientNotes, setClientNotes] = useState('');
    const [usingSavedPatient, setUsingSavedPatient] = useState(false);

    // Pre-consulta
    const [preconsultValues, setPreconsultValues] = useState<Record<string, string | boolean>>({});
    const [preconsultError, setPreconsultError] = useState('');

    // Encuadre
    const [policyAgreed, setPolicyAgreed] = useState(false);

    // Consentimiento informado del servicio
    const [consentAccepted, setConsentAccepted] = useState(false);
    const [consentSignerName, setConsentSignerName] = useState('');
    const [consentSignerRut, setConsentSignerRut] = useState('');
    const [consentError, setConsentError] = useState('');

    // Recurrence
    const [isRecurring, setIsRecurring] = useState(false);
    const [recurrenceFrequency, setRecurrenceFrequency] = useState<RecurrenceFrequency>('biweekly');
    const [recurrenceCount, setRecurrenceCount] = useState(4);

    // Info step validation
    const [infoError, setInfoError] = useState('');

    // Promo / cupón
    const [promoCode, setPromoCode] = useState('');
    const [promoChecking, setPromoChecking] = useState(false);
    const [promoError, setPromoError] = useState<string | null>(null);
    const [appliedPromo, setAppliedPromo] = useState<{
        code: string;
        label: string;
        discountAmount: number;
        finalPrice: number;
        originalPrice: number;
    } | null>(null);

    // Submission
    const [submitting, setSubmitting] = useState(false);
    const submissionInProgress = useRef(false);
    const [submitError, setSubmitError] = useState('');
    const [confirmedAppt, setConfirmedAppt] = useState<BookingResult | null>(null);
    const [confirmedSeries, setConfirmedSeries] = useState<Array<{ id: string; startsAt: string }> | null>(null);
    const [paymentMethod, setPaymentMethod] = useState<BookingPaymentMethod>();
    const [checkingPayment, setCheckingPayment] = useState(false);
    const [paymentError, setPaymentError] = useState('');
    const [paymentRefresh, setPaymentRefresh] = useState(0);
    const paymentPending = confirmedAppt?.paymentStatus === 'pending';
    const cancelled = confirmedAppt?.status === 'cancelled';
    const isConfirmed = confirmedAppt?.status === 'confirmed' && !paymentPending;
    const resultTitle = checkingPayment ? 'Verificando pago'
        : paymentError && !confirmedAppt ? 'Estado del pago'
            : isConfirmed ? 'Cita confirmada'
            : cancelled ? 'Cita cancelada'
                : paymentPending ? 'Pago pendiente' : 'Solicitud enviada';

    // Si llega desde un anuncio de Simple (?ref=sa-…), se recuerda para atribuirle la reserva.
    useEffect(() => { rememberAdRefFromUrl(profile.slug); }, [profile.slug]);

    // Enlaces de anuncios: ?servicio=<id> abre ese servicio y ?codigo=<cupón> lo deja aplicado.
    const adPromoRef = useRef<string>('');
    const adServiceHandledRef = useRef(false);
    useEffect(() => {
        if (adServiceHandledRef.current || isDemo) return;
        adServiceHandledRef.current = true;
        const code = searchParams.get('codigo');
        if (code && /^[A-Za-z0-9_-]{3,40}$/.test(code)) adPromoRef.current = code.toUpperCase();
        const serviceId = searchParams.get('servicio');
        const service = serviceId ? profile.services.find((item) => item.id === serviceId) : null;
        if (service) openBooking(service);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        if (!selectedDate || !selectedService || selectedService.kind === 'group_event' || step !== 'date') return;
        let active = true;
        const date = selectedDate;
        const cacheKey = `${selectedService.id}:${date}`;
        if (slotsRetry === 0 && slotsCacheRef.current.has(cacheKey)) {
            setSlots(slotsCacheRef.current.get(cacheKey) ?? []);
            setLoadingSlots(false);
            setSlotsError(false);
            return;
        }
        setLoadingSlots(true);
        setSlots([]);
        setSlotsError(false);
        const request = isDemo
            ? Promise.resolve([
                { startsAt: date + 'T14:00:00.000Z', endsAt: date + 'T14:50:00.000Z' },
                { startsAt: date + 'T15:30:00.000Z', endsAt: date + 'T16:20:00.000Z' },
                { startsAt: date + 'T18:00:00.000Z', endsAt: date + 'T18:50:00.000Z' },
            ])
            : fetchPublicSlots(profile.slug, date, selectedService.id);
        void request.then((data) => {
            if (!active) return;
            slotsCacheRef.current.set(cacheKey, data);
            setSlots(data);
        })
            .catch(() => { if (active) setSlotsError(true); })
            .finally(() => { if (active) setLoadingSlots(false); });
        return () => { active = false; };
    }, [selectedDate, selectedService, step, profile.slug, isDemo, slotsRetry]);

    // Disponibilidad real por día del mes visible. Al abrir, salta al primer día con horas
    // (avanzando hasta dos meses si el actual está lleno) y lo deja seleccionado.
    useEffect(() => {
        if (!selectedService || selectedService.kind === 'group_event' || step !== 'date' || isDemo) return;
        let active = true;
        const serviceId = selectedService.id;
        const cacheKey = `${serviceId}:${viewYear}-${viewMonth}`;
        const apply = (days: PublicAvailableDay[] | null) => {
            setMonthDays(days ? new Map(days.map((day) => [day.date, day])) : null);
            setMonthDaysLoading(false);
            if (autoPickDoneRef.current || !days) {
                if (!days) autoPickDoneRef.current = true;
                return;
            }
            if (days.length > 0) {
                autoPickDoneRef.current = true;
                setFirstAvailable(days[0]);
                setSelectedDate((current) => current ?? days[0].date);
                return;
            }
            const lastBookable = new Date(Date.UTC(todayY, todayM - 1, todayD) + profile.bookingWindowDays * 86_400_000);
            const nextMonthStart = Date.UTC(viewMonth === 11 ? viewYear + 1 : viewYear, (viewMonth + 1) % 12, 1);
            if (autoAdvanceCountRef.current < 2 && nextMonthStart <= lastBookable.getTime()) {
                autoAdvanceCountRef.current += 1;
                if (viewMonth === 11) { setViewMonth(0); setViewYear((y) => y + 1); }
                else setViewMonth((m) => m + 1);
            } else {
                autoPickDoneRef.current = true;
            }
        };
        if (availableDaysCacheRef.current.has(cacheKey)) {
            apply(availableDaysCacheRef.current.get(cacheKey) ?? null);
            return;
        }
        setMonthDays(null);
        setMonthDaysLoading(true);
        const { from, to } = monthRange(viewYear, viewMonth);
        void fetchPublicAvailableDays(profile.slug, serviceId, from, to).then((days) => {
            if (!active) return;
            availableDaysCacheRef.current.set(cacheKey, days);
            apply(days);
        });
        return () => { active = false; };
    }, [selectedService, step, isDemo, viewYear, viewMonth, profile.slug, profile.bookingWindowDays, todayY, todayM, todayD]);

    useEffect(() => {
        if (isDemo || !returnedAppointmentId) return;
        let active = true;
        let timer: ReturnType<typeof setTimeout> | undefined;
        const verify = async (attempt: number) => {
            try {
                const result = await fetchPublicBookingPaymentStatus(profile.slug, returnedAppointmentId);
                if (!active) return;
                if (!result.ok || !result.status || !result.paymentStatus) {
                    setPaymentError(result.error ?? 'No pudimos verificar tu cita. Inténtalo de nuevo.');
                } else {
                    setConfirmedAppt({
                        id: returnedAppointmentId,
                        status: result.status,
                        paymentStatus: result.paymentStatus,
                        modality: result.modality ?? null,
                        meetingUrl: result.meetingUrl ?? null,
                        location: result.location ?? null,
                    });
                    if (result.startsAt && result.endsAt) {
                        setSelectedSlot({ startsAt: result.startsAt, endsAt: result.endsAt });
                    }
                    if (returnedPayment === 'success' && result.paymentStatus === 'pending' && attempt < 3) {
                        timer = setTimeout(() => void verify(attempt + 1), 1400);
                        return;
                    }
                }
            } catch {
                if (active) setPaymentError('No pudimos verificar el pago. Inténtalo de nuevo.');
            }
            if (active) setCheckingPayment(false);
        };
        setStep('confirmed');
        setPaymentMethod('mp');
        setPaymentError('');
        setCheckingPayment(true);
        void verify(0);
        return () => {
            active = false;
            if (timer) clearTimeout(timer);
        };
    }, [returnedAppointmentId, returnedPayment, paymentRefresh, profile.slug, isDemo]);

    const openBooking = useCallback((service: Service) => {
        slotsCacheRef.current.clear();
        availableDaysCacheRef.current.clear();
        autoPickDoneRef.current = false;
        autoAdvanceCountRef.current = 0;
        setMonthDays(null);
        setFirstAvailable(null);
        setMoreOptionsOpen(false);
        setViewYear(todayY);
        setViewMonth(todayM - 1);
        setSelectedService(service);
        const modality = resolveBookingModality(service);
        setBookingModality(modality ?? 'online');
        setSelectedLocationId(profile.locations?.[0]?.id ?? '');
        setCopiedBank(false);
        setStep('date');
        setSelectedDate(null);
        setSelectedSlot(null);
        const savedPatient = isDemo ? null : readSavedPatient();
        setClientName(savedPatient?.name ?? '');
        setClientLastName(savedPatient?.lastName ?? '');
        setClientEmail(savedPatient?.email ?? '');
        setClientPhone(savedPatient?.phone ?? '');
        setUsingSavedPatient(Boolean(savedPatient));
        setClientNotes('');
        setPolicyAgreed(false);
        setConsentAccepted(false);
        setConsentSignerName('');
        setConsentSignerRut('');
        setConsentError('');
        setIsRecurring(false);
        setRecurrenceFrequency('biweekly');
        setRecurrenceCount(4);
        setSubmitError('');
        setConfirmedAppt(null);
        setConfirmedSeries(null);
        setPaymentMethod(undefined);
        setPaymentError('');
        setPreconsultValues({});
        setPreconsultError('');
        setInfoError('');
        setPromoCode(adPromoRef.current);
        setPromoError(null);
        setAppliedPromo(null);
        if (!isDemo) track('public_booking_start');
    }, [isDemo, profile.locations, todayY, todayM]);

    const [waitlistServiceId, setWaitlistServiceId] = useState('');
    useImperativeHandle(ref, () => ({
        openService(serviceId: string, preset?: { date: string; slot: TimeSlot }) {
            const service = profile.services.find((item) => item.id === serviceId);
            if (!service) return;
            if (profile.bookingClosed) {
                setWaitlistServiceId(service.id);
                document.getElementById('lista-de-espera')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                return;
            }
            openBooking(service);
            if (preset) {
                const [year, month] = preset.date.split('-').map(Number);
                autoPickDoneRef.current = true;
                setViewYear(year);
                setViewMonth(month - 1);
                setSelectedDate(preset.date);
                setSelectedSlot(preset.slot);
                setStep('info');
                requestAnimationFrame(() => document.getElementById(nameInputId)?.focus());
            }
        },
    }), [openBooking, profile.services, profile.bookingClosed, nameInputId]);

    // Cada fecha de una sesión grupal se reserva por separado.
    const canRepeat = profile.allowsRecurrentBooking && selectedService?.kind !== 'group_event';

    const close = () => {
        if (submitting) return;
        if (returnedAppointmentId) {
            const url = new URL(window.location.href);
            url.searchParams.delete('payment');
            url.searchParams.delete('appt');
            window.history.replaceState(null, '', url);
        }
        setCheckingPayment(false);
        setStep('idle');
    };

    const bookingStepTitle = (() => {
        switch (step) {
            case 'date': return selectedService?.kind === 'group_event' ? 'Elige tu fecha' : 'Elige día y hora';
            case 'info': return 'Tus datos';
            case 'preconsult': return 'Antes de tu cita';
            case 'consent': return 'Consentimiento informado';
            case 'encuadre': return 'Condiciones de atención';
            case 'payment': return advanceForProfile(profile, appliedPromo ? appliedPromo.finalPrice : Number(selectedService?.price ?? 0)).isDeposit ? 'Abono para reservar' : 'Pago anticipado';
            case 'confirmed': return resultTitle;
            default: return '';
        }
    })();

    const handleApplyPromo = async () => {
        const code = promoCode.trim().toUpperCase();
        if (!code || !selectedService) return;
        setPromoChecking(true);
        setPromoError(null);
        const result = await validatePublicPromo(profile.slug, {
            code,
            serviceId: selectedService.id,
            basePrice: selectedService.price ? Number(selectedService.price) : null,
        });
        setPromoChecking(false);
        if (!result.ok || !result.promotion || result.discountAmount === undefined || result.finalPrice === undefined || result.originalPrice === undefined) {
            setPromoError(result.error ?? 'Cupón no válido.');
            setAppliedPromo(null);
            return;
        }
        setAppliedPromo({
            code: result.promotion.code ?? code,
            label: result.promotion.label,
            discountAmount: result.discountAmount,
            finalPrice: result.finalPrice,
            originalPrice: result.originalPrice,
        });
    };

    // Cupón que venía en el enlace del anuncio: se aplica solo al elegir el servicio.
    const adPromoTriedRef = useRef<string | null>(null);
    useEffect(() => {
        if (!adPromoRef.current || !selectedService || appliedPromo || promoChecking) return;
        if (promoCode !== adPromoRef.current || adPromoTriedRef.current === selectedService.id) return;
        adPromoTriedRef.current = selectedService.id;
        void handleApplyPromo();
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [selectedService, promoCode, appliedPromo, promoChecking]);

    const clearPromo = () => {
        setAppliedPromo(null);
        setPromoCode('');
        setPromoError(null);
    };

    const effectiveSessionPrice = appliedPromo
        ? appliedPromo.finalPrice
        : Number(selectedService?.price ?? 0);
    const needsAdvancePaymentStep = (clientRequiresAdvance ?? profile.requiresAdvancePayment) && effectiveSessionPrice > 0;
    const advance = advanceForProfile(profile, effectiveSessionPrice);
    const noShowRule = profile.noShowPolicy
        ?? (profile.deposit ? { policy: profile.deposit.noShowPolicy, cancellationHours: profile.deposit.cancellationHours } : null);
    const advanceLabel = selectedService ? formattedPrice(String(advance.amount), selectedService.currency) : '';
    const balanceLabel = selectedService && advance.isDeposit
        ? formattedPrice(String(effectiveSessionPrice - advance.amount), selectedService.currency)
        : '';

    // Si el profesional atiende solo online o solo presencial ese día, el día fija la modalidad.
    const fixedModality = useMemo<'online' | 'presential' | null>(() => {
        if (!selectedDate || profile.schedule?.alwaysOpen) return null;
        const weekday = new Date(`${selectedDate}T12:00:00Z`).getUTCDay();
        const modality = profile.schedule?.rules?.find((rule) => rule.isActive && rule.dayOfWeek === weekday)?.modality;
        return modality === 'online' || modality === 'presential' ? modality : null;
    }, [selectedDate, profile.schedule]);
    useEffect(() => {
        if (fixedModality) setBookingModality(fixedModality);
        else if (selectedService) setBookingModality(resolveBookingModality(selectedService) ?? 'online');
    // Solo al cambiar de día o de servicio: no pisa lo que la persona elija después.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [selectedDate, selectedService]);

    // Calendar grid helpers (aligned with professional timezone & active rules)
    const todayUtcMidnight = Date.UTC(todayY, todayM - 1, todayD);
    const maxDateUtcMidnight = todayUtcMidnight + profile.bookingWindowDays * 86_400_000;
    const activeWeekdays = useMemo(() => {
        if (profile.schedule?.alwaysOpen) return null;
        const active = (profile.schedule?.rules ?? []).filter((r) => r.isActive).map((r) => r.dayOfWeek);
        return active.length > 0 ? new Set(active) : null;
    }, [profile.schedule]);

    const daysInMonth = (y: number, m: number) => new Date(y, m + 1, 0).getDate();
    const firstDayOfMonth = (y: number, m: number) => new Date(y, m, 1).getDay();

    const isDateAvailable = (y: number, m: number, d: number) => {
        const dateUtc = Date.UTC(y, m, d);
        if (dateUtc < todayUtcMidnight || dateUtc > maxDateUtcMidnight) return false;
        if (activeWeekdays) {
            const dow = new Date(dateUtc).getUTCDay();
            if (!activeWeekdays.has(dow)) return false;
        }
        // Con la disponibilidad real cargada, un día sin horas libres queda deshabilitado.
        if (monthDays && y === viewYear && m === viewMonth && !monthDays.has(toDateStr(y, m, d))) return false;
        return true;
    };

    // Pasos del flujo según el servicio, para mostrar "Paso n de N".
    const hasPreconsultStep = (selectedService?.preconsultFields?.length ?? 0) > 0;
    const serviceConsentText = selectedService?.consentText?.trim() || '';
    const buildFlowSteps = (withPayment: boolean): Step[] => [
        'date',
        'info',
        ...(hasPreconsultStep ? ['preconsult' as const] : []),
        ...(serviceConsentText ? ['consent' as const] : []),
        ...(bookingTermsText ? ['encuadre' as const] : []),
        ...(withPayment ? ['payment' as const] : []),
    ];
    const flowSteps = buildFlowSteps(needsAdvancePaymentStep);
    const flowStepIndex = flowSteps.indexOf(step);

    /** Pasa al paso siguiente del flujo o, si no quedan, confirma la reserva. */
    const advanceFrom = (current: Step) => {
        const next = flowSteps[flowSteps.indexOf(current) + 1];
        if (next) setStep(next);
        else void handleSubmit();
    };
    const backFrom = (current: Step) => {
        const previous = flowSteps[flowSteps.indexOf(current) - 1];
        setStep(previous && previous !== 'date' ? previous : 'info');
    };

    const toDateStr = (y: number, m: number, d: number) =>
        `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

    const prevMonth = () => {
        if (viewMonth === 0) { setViewMonth(11); setViewYear((y) => y - 1); }
        else setViewMonth((m) => m - 1);
    };
    const nextMonth = () => {
        if (viewMonth === 11) { setViewMonth(0); setViewYear((y) => y + 1); }
        else setViewMonth((m) => m + 1);
    };

    const handleDateSelect = (dateStr: string) => {
        if (dateStr !== selectedDate) {
            setSelectedDate(dateStr);
            setSelectedSlot(null);
            setLoadingSlots(true);
        }
        requestAnimationFrame(() => slotsHeading.current?.focus());
    };

    const handleSlotSelect = (slot: TimeSlot) => {
        setSelectedSlot(slot);
        setStep('info');
        requestAnimationFrame(() => document.getElementById(nameInputId)?.focus());
    };

    const handleInfoNext = async () => {
        setInfoError('');
        if (!clientName.trim()) {
            setInfoError('El nombre es requerido.');
            return;
        }
        if (!clientLastName.trim()) {
            setInfoError('El apellido es requerido.');
            return;
        }
        if (clientEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clientEmail.trim())) {
            setInfoError('El email no es válido.');
            return;
        }
        if (clientPhone.trim() && clientPhone.trim().replace(/\D/g, '').length < 7) {
            setInfoError('Ingresa un número de teléfono válido.');
            return;
        }
        if (whatsappReminderOptIn) {
            const digits = clientPhone.trim().replace(/\D/g, '');
            const isValidWhatsappPhone = (digits.startsWith('56') && digits.length === 11)
                || (digits.length === 9 && digits.startsWith('9'))
                || (digits.length >= 10 && digits.length <= 15);
            if (!isValidWhatsappPhone) {
                setInfoError('Revisa el número de WhatsApp o desmarca el permiso para recibir recordatorios.');
                return;
            }
        }
        if (!clientEmail.trim() && !clientPhone.trim()) {
            setInfoError('Ingresa al menos un correo o teléfono de contacto. Si dejas un correo, te enviaremos el estado de tu cita.');
            return;
        }
        if (serviceConsentText && !consentSignerName.trim()) {
            setConsentSignerName(`${clientName.trim()} ${clientLastName.trim()}`.trim());
        }
        // El profesional puede pedir (o no) pago anticipado a pacientes puntuales desde su ficha.
        let requires = clientRequiresAdvance;
        if (!isDemo && effectiveSessionPrice > 0) {
            setCheckingContact(true);
            const checked = await fetchPublicPaymentRequirement(profile.slug, { email: clientEmail.trim(), phone: clientPhone.trim() });
            setCheckingContact(false);
            requires = checked;
            setClientRequiresAdvance(checked);
        }
        const steps = buildFlowSteps((requires ?? profile.requiresAdvancePayment) && effectiveSessionPrice > 0);
        const next = steps[steps.indexOf('info') + 1];
        if (next) setStep(next);
        else void handleSubmit();
    };

    const handlePreconsultNext = () => {
        const fields = selectedService?.preconsultFields ?? [];
        for (const f of fields) {
            const v = preconsultValues[f.id];
            if (f.required) {
                const empty = f.type === 'checkbox' ? v !== true : !(typeof v === 'string' && v.trim());
                if (empty) {
                    setPreconsultError(`Falta responder: ${f.label}`);
                    return;
                }
            }
            if (f.type === 'number' && typeof v === 'string' && v.trim() && !Number.isFinite(Number(v))) {
                setPreconsultError(`Ingresa un número válido en: ${f.label}`);
                return;
            }
        }
        setPreconsultError('');
        advanceFrom('preconsult');
    };

    const handleConsentNext = () => {
        if (!consentAccepted) {
            setConsentError('Marca que leíste y aceptas el consentimiento.');
            return;
        }
        if (consentSignerName.trim().length < 3) {
            setConsentError('Escribe tu nombre completo para firmar.');
            return;
        }
        const rut = consentSignerRut.trim();
        if (rut && !/^[0-9.]{6,12}-?[0-9kK]$/.test(rut.replace(/\s/g, ''))) {
            setConsentError('Revisa el RUT (por ejemplo, 12.345.678-9) o déjalo en blanco.');
            return;
        }
        setConsentError('');
        advanceFrom('consent');
    };

    const handleEncuadreNext = () => {
        if (!policyAgreed) return;
        advanceFrom('encuadre');
    };

    const handleSubmit = async (method?: BookingPaymentMethod) => {
        if (submissionInProgress.current || !selectedService || !selectedSlot || !clientName.trim() || !clientLastName.trim()) return;
        setPaymentMethod(method);
        if (isDemo) {
            setConfirmedAppt({
                id: 'demo-confirmed-appt',
                status: 'confirmed',
                paymentStatus: profile.requiresAdvancePayment ? 'pending' : 'not_required',
                modality: bookingModality,
                meetingUrl: 'https://meet.google.com/demo-simpleagenda',
            });
            setStep('confirmed');
            return;
        }
        submissionInProgress.current = true;
        setSubmitting(true);
        setSubmitError('');
        try {
            const result = await bookAppointment(profile.slug, {
                serviceId: selectedService.id,
                clientName: `${clientName.trim()} ${clientLastName.trim()}`,
                clientEmail: clientEmail.trim() || undefined,
                clientPhone: clientPhone.trim() || undefined,
                whatsappReminderOptIn: whatsappReminderOptIn && Boolean(clientPhone.trim()),
                clientNotes: clientNotes.trim() || undefined,
                startsAt: selectedSlot.startsAt,
                policyAgreed: !!bookingTermsText && policyAgreed,
                consent: serviceConsentText
                    ? { accepted: consentAccepted, signerName: consentSignerName.trim(), signerRut: consentSignerRut.trim() || undefined }
                    : undefined,
                recurrenceFrequency: isRecurring ? recurrenceFrequency : undefined,
                recurrenceCount: isRecurring ? recurrenceCount : undefined,
                preconsultResponses: selectedService.preconsultFields?.length ? preconsultValues : undefined,
                promotionCode: appliedPromo?.code,
                modality: bookingModality,
                locationId: bookingModality === 'presential' ? (selectedLocationId || undefined) : undefined,
                paymentMethod: method,
            });
            if (!result.ok || !result.appointment) {
                setSubmitError(result.error ?? 'No pudimos registrar la cita. Inténtalo de nuevo.');
                return;
            }
            setConfirmedAppt(result.appointment);
            setConfirmedSeries(result.appointments && result.appointments.length > 1 ? result.appointments : null);
            writeSavedPatient({
                name: clientName.trim(),
                lastName: clientLastName.trim(),
                email: clientEmail.trim(),
                phone: clientPhone.trim(),
            });
            track('public_booking_submitted', {
                status: result.appointment.status,
                payment_status: result.appointment.paymentStatus,
            });
            setStep('confirmed');
            if (method === 'mp' && result.checkoutUrl) {
                window.location.assign(result.checkoutUrl);
            } else if (method === 'link' && profile.paymentMethods.paymentLinkUrl) {
                window.location.assign(profile.paymentMethods.paymentLinkUrl);
            }
        } catch {
            setSubmitError('No pudimos comprobar si la cita se registró. Revisa tu correo antes de volver a intentarlo.');
        } finally {
            submissionInProgress.current = false;
            setSubmitting(false);
        }
    };

    const reopenCheckout = async () => {
        if (!confirmedAppt || submissionInProgress.current) return;
        submissionInProgress.current = true;
        setSubmitting(true);
        setPaymentError('');
        try {
            const result = await retryPublicBookingCheckout(profile.slug, confirmedAppt.id);
            if (result.ok && result.checkoutUrl) window.location.assign(result.checkoutUrl);
            else setPaymentError(result.error ?? 'No pudimos abrir Mercado Pago.');
        } catch {
            setPaymentError('No pudimos abrir Mercado Pago. Inténtalo de nuevo.');
        } finally {
            submissionInProgress.current = false;
            setSubmitting(false);
        }
    };

    // Agenda en pausa (centro sin plan Negocios): se ve el perfil, pero no se puede reservar.
    if (profile.bookingPaused) {
        return (
            <p role="status" className="rounded-2xl border p-4 text-sm text-center booking-surface booking-muted">
                Esta agenda no está recibiendo reservas por ahora. Escríbele directamente al profesional para coordinar una hora.
            </p>
        );
    }

    if (profile.bookingClosed) {
        return <PublicWaitlistForm slug={profile.slug} services={profile.services} serviceId={waitlistServiceId} onServiceChange={setWaitlistServiceId} />;
    }

    if (step === 'idle') {
        if (embedded) {
            if (!showIdleHint) return null;
            return (
                <p className="text-sm text-center py-3 booking-muted">
                    Selecciona un servicio arriba para elegir fecha y horario.
                </p>
            );
        }

        return (
            <div className="flex flex-col gap-3">
                {profile.services.map((service) => (
                    <div
                        key={service.id}
                        className="p-4 rounded-2xl border booking-surface"
                    >
                        <div className="flex items-start justify-between gap-4">
                            <div className="flex-1 min-w-0">
                                <h3 className="font-semibold text-sm booking-fg">{service.name}</h3>
                                <div className="flex flex-wrap items-center gap-3 mt-1.5">
                                    <span className="flex items-center gap-1 text-xs booking-muted">
                                        <IconClock size={11} />{service.durationMinutes} min
                                    </span>
                                    {service.isOnline && (
                                        <span className="text-xs px-1.5 py-0.5 rounded-md booking-badge-online">Online</span>
                                    )}
                                    {service.isPresential && (
                                        <span className="text-xs px-1.5 py-0.5 rounded-md booking-badge-presential">Presencial</span>
                                    )}
                                </div>
                            </div>
                            <div className="shrink-0 text-right">
                                <p className="font-bold text-sm booking-fg">{formattedPrice(service.price, service.currency)}</p>
                                <button
                                    onClick={() => openBooking(service)}
                                    className="mt-2 px-3 booking-btn-primary inline-flex items-center justify-center min-h-11 rounded-button text-sm font-semibold"
                                >
                                    <IconCalendar size={11} className="inline mr-1" />
                                    Reservar
                                </button>
                            </div>
                        </div>
                    </div>
                ))}
            </div>
        );
    }

    // Modal overlay
    return (
        <>
            {!embedded ? (
                <div className="flex flex-col gap-3">
                    {profile.services.map((service) => (
                        <div key={service.id} className="p-4 rounded-2xl border booking-surface">
                            <div className="flex items-start justify-between gap-4">
                                <div className="flex-1 min-w-0">
                                    <h3 className="font-semibold text-sm booking-fg">{service.name}</h3>
                                </div>
                                <p className="font-bold text-sm shrink-0 booking-fg">{formattedPrice(service.price, service.currency)}</p>
                            </div>
                        </div>
                    ))}
                </div>
            ) : null}

            <PanelScrollModal
                onClose={close}
                size={step === 'date' && selectedService?.kind !== 'group_event' ? '3xl' : 'md'}
                zIndexClass="z-[80]"
                overlayClassName="bg-black/40 backdrop-blur-[2px]"
                panelClassName={hasCustomAccent ? 'booking-modal booking-modal--custom-accent' : 'booking-modal'}
                titleId="booking-step-title"
                footer={step === 'info' ? (
                    <div className="flex flex-col gap-2">
                        {infoError && (
                            <p role="alert" className="flex items-center gap-1.5 text-xs booking-error">
                                <IconAlertCircle size={13} />{infoError}
                            </p>
                        )}
                        <button
                            type="button"
                            onClick={() => void handleInfoNext()}
                            disabled={submitting || checkingContact}
                            className="w-full disabled:opacity-50 booking-btn-primary inline-flex items-center justify-center min-h-11 rounded-button text-sm font-semibold"
                        >
                            {submitting ? 'Registrando…' : checkingContact ? 'Un momento…' : needsAdvancePaymentStep || bookingTermsText || serviceConsentText || selectedService?.preconsultFields?.length ? 'Continuar' : 'Confirmar cita'}
                        </button>
                    </div>
                ) : undefined}
                headerContent={(
                    <>
                        <p className="text-xs booking-muted">
                            {selectedService?.name}
                            {selectedService ? ` · ${selectedService.durationMinutes} min` : ''}
                            {selectedService?.price ? ` · ${formattedPrice(String(effectiveSessionPrice), selectedService.currency)}` : ''}
                        </p>
                        <p id="booking-step-title" className="text-sm font-semibold booking-fg">
                            {bookingStepTitle}
                            {flowStepIndex >= 0 ? (
                                <span className="ml-2 text-xs font-normal booking-muted">
                                    Paso {flowStepIndex + 1} de {flowSteps.length}
                                </span>
                            ) : null}
                        </p>
                        {flowStepIndex >= 0 ? (
                            <div className="mt-2 flex gap-1" aria-hidden="true">
                                {flowSteps.map((s, i) => (
                                    <span
                                        key={s}
                                        className="h-1 flex-1 rounded-full transition-colors"
                                        style={{ background: i <= flowStepIndex ? 'var(--signal)' : 'var(--border)' }}
                                    />
                                ))}
                            </div>
                        ) : null}
                    </>
                )}
            >
                        {step === 'date' && selectedService?.kind === 'group_event' && (
                            <div className="flex flex-col gap-2">
                                <p className="text-xs booking-muted">
                                    {showDualTimezone ? `Horarios en tu zona (${timezoneLongName(clientTz)}).` : `Horarios en ${timezoneLongName(professionalTz)}.`}
                                </p>
                                {(selectedService.sessions ?? []).map((session) => {
                                    const label = formatDate(session.startsAt, clientTz);
                                    const full = session.seatsLeft <= 0;
                                    return (
                                        <button
                                            key={session.startsAt}
                                            type="button"
                                            disabled={full}
                                            onClick={() => handleSlotSelect({
                                                startsAt: session.startsAt,
                                                endsAt: new Date(new Date(session.startsAt).getTime() + selectedService.durationMinutes * 60_000).toISOString(),
                                            })}
                                            className="booking-slot agenda-time-option flex w-full items-center justify-between gap-3 rounded-button border px-3 py-3 text-left disabled:opacity-50"
                                        >
                                            <span className="text-sm font-medium">
                                                {label.charAt(0).toUpperCase() + label.slice(1)} · <span className="tabular-nums">{formatTime(session.startsAt, clientTz)}</span>
                                            </span>
                                            <span className="shrink-0 text-xs booking-muted">
                                                {full ? 'Sin cupos' : session.seatsLeft === 1 ? 'Queda 1 cupo' : `Quedan ${session.seatsLeft} cupos`}
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>
                        )}

                        {step === 'date' && selectedService?.kind !== 'group_event' && (
                            <div className="flex flex-col gap-5">
                            {firstAvailable ? (
                                <button
                                    type="button"
                                    onClick={() => { setSelectedDate(firstAvailable.date); handleSlotSelect(firstAvailable.firstSlot); }}
                                    className="booking-subtle flex w-full items-center gap-3 rounded-card border p-3 text-left transition-opacity hover:opacity-90"
                                >
                                    <span className="booking-btn-primary flex h-9 w-9 shrink-0 items-center justify-center rounded-button">
                                        <IconBolt size={16} aria-hidden />
                                    </span>
                                    <span className="min-w-0 flex-1">
                                        <span className="block text-xs booking-muted">Próxima hora disponible</span>
                                        <span className="block text-sm font-semibold booking-fg">
                                            {(() => {
                                                const label = formatDate(firstAvailable.firstSlot.startsAt, clientTz);
                                                return label.charAt(0).toUpperCase() + label.slice(1);
                                            })()} · {formatTime(firstAvailable.firstSlot.startsAt, clientTz)}
                                        </span>
                                    </span>
                                    <IconChevronRight size={16} className="shrink-0 booking-muted" aria-hidden />
                                </button>
                            ) : null}
                            <div className="grid gap-6 sm:grid-cols-2">
                                <div>
                                <div className="flex items-center justify-between mb-4">
                                    <button type="button" aria-label="Mes anterior" onClick={prevMonth} className="w-8 h-8 rounded-button flex items-center justify-center border hover:bg-(--bg-subtle) transition-colors booking-btn-outline">
                                        <IconChevronLeft size={16} />
                                    </button>
                                    <p className="text-sm font-semibold booking-fg">
                                        {MONTHS_ES[viewMonth]} {viewYear}
                                    </p>
                                    <button type="button" aria-label="Mes siguiente" onClick={nextMonth} className="w-8 h-8 rounded-button flex items-center justify-center border hover:bg-(--bg-subtle) transition-colors booking-btn-outline">
                                        <IconChevronRight size={16} />
                                    </button>
                                </div>
                                <div className="grid grid-cols-7 gap-1 mb-2">
                                    {DAYS_ES.map((d) => (
                                        <p key={d} className="text-center text-xs font-medium booking-muted">{d}</p>
                                    ))}
                                </div>
                                <div className="grid grid-cols-7 gap-1">
                                    {Array.from({ length: firstDayOfMonth(viewYear, viewMonth) }).map((_, i) => (
                                        <div key={`e${i}`} />
                                    ))}
                                    {Array.from({ length: daysInMonth(viewYear, viewMonth) }).map((_, i) => {
                                        const d = i + 1;
                                        const available = isDateAvailable(viewYear, viewMonth, d);
                                        const dateStr = toDateStr(viewYear, viewMonth, d);
                                        const isSelected = selectedDate === dateStr;
                                        return (
                                            <button
                                                key={d}
                                                type="button"
                                                disabled={!available}
                                                aria-label={formatDate(`${dateStr}T12:00:00`, professionalTz)}
                                                aria-pressed={isSelected}
                                                onClick={() => available && handleDateSelect(dateStr)}
                                                className={`h-11 w-full rounded-xl text-sm transition-colors booking-day ${isSelected ? 'booking-day--selected' : ''} ${!available ? 'booking-day--disabled' : ''}`}
                                            >
                                                {d}
                                            </button>
                                        );
                                    })}
                                </div>
                                </div>
                                <div className="min-w-0 border-t border-(--border) pt-4 sm:border-t-0 sm:border-l sm:pl-5 sm:pt-0">
                                <h3 ref={slotsHeading} tabIndex={-1} className="mb-3 text-sm font-semibold booking-fg">
                                    {selectedDate
                                        ? new Date(`${selectedDate}T12:00:00Z`).toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
                                        : 'Horarios disponibles'}
                                    {fixedModality ? <span className="block text-xs font-normal booking-muted">Atención {fixedModality === 'online' ? 'online' : 'presencial'}</span> : null}
                                </h3>
                                {!selectedDate ? (
                                    monthDaysLoading ? (
                                        <div role="status" className="flex items-center py-5 gap-2 text-sm booking-muted">
                                            <IconLoader2 size={16} className="animate-spin" /> Buscando la próxima hora disponible...
                                        </div>
                                    ) : monthDays && monthDays.size === 0 ? (
                                        <div className="py-3" role="status">
                                            <p className="text-sm font-medium mb-1 booking-fg">No hay horas libres este mes</p>
                                            <p className="text-xs booking-muted">Prueba con el mes siguiente o escribe directamente al profesional.</p>
                                        </div>
                                    ) : (
                                        <p className="text-sm booking-muted">Selecciona un día para ver las horas.</p>
                                    )
                                ) : loadingSlots ? (
                                    <div role="status" className="flex items-center py-5 gap-2 text-sm booking-muted">
                                        <IconLoader2 size={16} className="animate-spin" /> Buscando horarios disponibles...
                                    </div>
                                ) : slotsError ? (
                                    <div role="alert" className="py-3 text-sm booking-fg">
                                        No pudimos consultar los horarios.
                                        <button type="button" onClick={() => setSlotsRetry((attempt) => attempt + 1)} className="mt-2 block underline underline-offset-4">
                                            Reintentar
                                        </button>
                                    </div>
                                ) : slots.length === 0 ? (
                                    <div className="py-3" role="status">
                                        <p className="text-sm font-medium mb-1 booking-fg">Sin horarios disponibles</p>
                                        <p className="text-xs booking-muted">Elige otra fecha.</p>
                                    </div>
                                ) : (
                                    <div>
                                        <p className="text-xs booking-muted mb-3">
                                            {showDualTimezone
                                                ? `Horarios en tu zona (${timezoneLongName(clientTz)}). El profesional atiende en ${timezoneLongName(professionalTz)}.`
                                                : `Horarios en ${timezoneLongName(professionalTz)}.`}
                                        </p>
                                        <div className="grid grid-cols-3 gap-2">
                                        {slots.map((slot) => (
                                            <button
                                                key={slot.startsAt}
                                                type="button"
                                                aria-pressed={selectedSlot?.startsAt === slot.startsAt}
                                                onClick={() => handleSlotSelect(slot)}
                                                className="booking-slot agenda-time-option rounded-button border py-2.5 text-sm font-medium tabular-nums"
                                            >
                                                {formatTime(slot.startsAt, clientTz)}
                                            </button>
                                        ))}
                                        </div>
                                    </div>
                                )}
                                </div>
                            </div>
                            </div>
                        )}

                        {/* Step: Patient info */}
                        {step === 'info' && (
                            <div>
                                {selectedSlot && (
                                    <div className="booking-subtle mb-5 flex items-center gap-3 rounded-card border p-3">
                                        <span className="agenda-time-option--selected shrink-0 rounded-button px-2.5 py-1.5 text-sm font-bold tabular-nums">
                                            {formatTime(selectedSlot.startsAt, clientTz)}
                                        </span>
                                        <span className="booking-fg min-w-0 text-xs font-medium">
                                            {formatDate(selectedSlot.startsAt, clientTz)}
                                            {showDualTimezone ? (
                                                <span className="block text-[11px] font-normal booking-muted mt-0.5">
                                                    {formatTime(selectedSlot.startsAt, professionalTz)} hora del profesional
                                                </span>
                                            ) : null}
                                        </span>
                                        <button type="button" onClick={() => setStep('date')} className="ml-auto shrink-0 text-xs font-semibold underline underline-offset-4 booking-fg">
                                            {selectedService?.kind === 'group_event' ? 'Cambiar fecha' : 'Cambiar hora'}
                                        </button>
                                    </div>
                                )}
                                {usingSavedPatient && (
                                    <p className="booking-muted mb-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                                        <IconCheck size={13} className="shrink-0" aria-hidden />
                                        Completamos tus datos de la última reserva.
                                        <button
                                            type="button"
                                            onClick={() => {
                                                writeSavedPatient(null);
                                                setUsingSavedPatient(false);
                                                setClientName('');
                                                setClientLastName('');
                                                setClientEmail('');
                                                setClientPhone('');
                                                requestAnimationFrame(() => document.getElementById(nameInputId)?.focus());
                                            }}
                                            className="font-semibold underline underline-offset-4 booking-fg"
                                        >
                                            ¿No eres {clientName.trim() || 'tú'}? Borrar
                                        </button>
                                    </p>
                                )}
                                <div className="flex flex-col gap-4">
                                    <div className="grid grid-cols-2 gap-3">
                                        <div>
                                            <label htmlFor={nameInputId} className="text-xs font-medium block mb-1.5 booking-muted">
                                                <IconUser size={11} className="inline mr-1" />Nombre *
                                            </label>
                                            <input
                                                id={nameInputId}
                                                type="text"
                                                autoComplete="given-name"
                                                value={clientName}
                                                onChange={(e) => { setClientName(e.target.value); setInfoError(''); }}
                                                placeholder="Tu nombre"
                                                className="booking-input"
                                            />
                                        </div>
                                        <div>
                                            <label htmlFor="agenda-booking-lastname" className="text-xs font-medium block mb-1.5 booking-muted">Apellido *</label>
                                            <input
                                                id="agenda-booking-lastname"
                                                type="text"
                                                autoComplete="family-name"
                                                value={clientLastName}
                                                onChange={(e) => { setClientLastName(e.target.value); setInfoError(''); }}
                                                placeholder="Tu apellido"
                                                className="booking-input"
                                            />
                                        </div>
                                    </div>
                                    <div>
                                        <label htmlFor="agenda-booking-email" className="text-xs font-medium block mb-1.5 booking-muted">
                                            <IconMail size={11} className="inline mr-1" />Email <span className="font-normal">(recomendado)</span>
                                        </label>
                                        <input id="agenda-booking-email" type="email" autoComplete="email" value={clientEmail} onChange={(e) => { setClientEmail(e.target.value); setInfoError(''); }} placeholder="tu@email.com" className="booking-input" />
                                        <p className="mt-1.5 text-[11px] leading-relaxed booking-muted">
                                            Aquí te llega la confirmación y el enlace para cambiar o cancelar tu cita. Si prefieres, deja solo tu teléfono.
                                        </p>
                                    </div>
                                    <div>
                                        <label htmlFor="agenda-booking-phone" className="text-xs font-medium block mb-1.5 booking-muted">
                                            <IconPhone size={11} className="inline mr-1" />Teléfono
                                        </label>
                                        <input id="agenda-booking-phone" type="tel" autoComplete="tel" value={clientPhone} onChange={(e) => { setClientPhone(e.target.value); setWhatsappReminderOptIn(false); setInfoError(''); }} placeholder="+56 9 1234 5678" className="booking-input" />
                                        {clientPhone.trim() && profile.whatsappRemindersAvailable && (
                                            <button
                                                type="button"
                                                role="checkbox"
                                                aria-checked={whatsappReminderOptIn}
                                                onClick={() => setWhatsappReminderOptIn((value) => !value)}
                                                className="flex items-start gap-3 w-full mt-2 rounded-xl border p-3 text-left booking-subtle"
                                            >
                                                <span
                                                    aria-hidden="true"
                                                    className={`mt-0.5 w-4 h-4 rounded border-2 flex items-center justify-center shrink-0 transition-colors booking-checkbox ${whatsappReminderOptIn ? 'booking-checkbox--checked' : ''}`}
                                                >
                                                    {whatsappReminderOptIn && <IconCheck size={10} color="var(--accent-contrast)" />}
                                                </span>
                                                <span className="min-w-0">
                                                    <span className="block text-xs font-medium booking-fg">Acepto recibir recordatorios de esta cita por WhatsApp</span>
                                                    <span className="block text-[11px] leading-relaxed mt-0.5 booking-muted">SimpleAgenda te enviará solo avisos relacionados con tu cita. Responde BAJA cuando quieras dejar de recibirlos.</span>
                                                </span>
                                            </button>
                                        )}
                                    </div>
                                    <div>
                                        <label htmlFor="agenda-booking-notes" className="text-xs font-medium block mb-1.5 booking-muted">Mensaje (opcional)</label>
                                        <textarea id="agenda-booking-notes" value={clientNotes} onChange={(e) => setClientNotes(e.target.value)} placeholder="¿Hay algo que quieras comentarle al profesional?" rows={3} className="booking-input resize-none" />
                                    </div>

                                    {fixedModality && selectedService?.isOnline && selectedService?.isPresential ? (
                                        <p className="text-sm booking-muted">Este día la atención es {fixedModality === 'online' ? 'online' : 'presencial'}.</p>
                                    ) : selectedService?.isOnline && selectedService?.isPresential ? (
                                        <div>
                                            <p className="text-xs font-medium block mb-1.5 booking-muted">Modalidad de la cita</p>
                                            <div className="flex gap-2">
                                                {([['online', 'Online'], ['presential', 'Presencial']] as const).map(([value, label]) => (
                                                    <button
                                                        key={value}
                                                        type="button"
                                                        onClick={() => setBookingModality(value)}
                                                        className={`flex-1 rounded-button border px-3 py-2 text-sm transition-colors ${bookingModality === value ? 'booking-badge-online font-semibold' : 'booking-subtle'}`}
                                                    >
                                                        {label}
                                                    </button>
                                                ))}
                                            </div>
                                        </div>
                                    ) : null}

                                    {bookingModality === 'presential' && (profile.locations?.length ?? 0) > 1 ? (
                                        <div>
                                            <label htmlFor="agenda-booking-location" className="text-xs font-medium block mb-1.5 booking-muted">Ubicación de atención</label>
                                            <select
                                                id="agenda-booking-location"
                                                value={selectedLocationId}
                                                onChange={(e) => setSelectedLocationId(e.target.value)}
                                                className="booking-input"
                                            >
                                                {(profile.locations ?? []).map((loc) => (
                                                    <option key={loc.id} value={loc.id}>
                                                        {loc.name}{loc.addressLine ? ` — ${loc.addressLine}` : ''}
                                                    </option>
                                                ))}
                                            </select>
                                        </div>
                                    ) : null}

                                    {/* Opciones poco usadas (varias sesiones, cupón): plegadas para que el formulario sea corto. */}
                                    {(canRepeat || selectedService?.price) ? (
                                    <div>
                                        <button
                                            type="button"
                                            aria-expanded={moreOptionsOpen || isRecurring || Boolean(appliedPromo)}
                                            onClick={() => setMoreOptionsOpen((open) => !open)}
                                            className="flex w-full items-center gap-2 text-left text-xs font-semibold booking-fg"
                                        >
                                            Más opciones
                                            <span className="min-w-0 flex-1 truncate font-normal booking-muted">
                                                {[canRepeat ? 'varias sesiones' : null, selectedService?.price ? 'cupón de descuento' : null].filter(Boolean).join(' · ')}
                                            </span>
                                            <IconChevronDown
                                                size={14}
                                                className={`shrink-0 booking-muted transition-transform ${moreOptionsOpen || isRecurring || appliedPromo ? 'rotate-180' : ''}`}
                                                aria-hidden
                                            />
                                        </button>
                                        {(moreOptionsOpen || isRecurring || appliedPromo) ? (
                                    <div className="mt-3 flex flex-col gap-4">
                                    {/* Recurrencia */}
                                    {canRepeat && (
                                    <div className="rounded-xl border p-3 booking-subtle">
                                        <button
                                            type="button"
                                            role="checkbox"
                                            aria-checked={isRecurring}
                                            onClick={() => setIsRecurring((v) => !v)}
                                            className="flex items-start gap-3 cursor-pointer text-left w-full"
                                        >
                                            <span
                                                aria-hidden="true"
                                                className={`mt-0.5 w-4 h-4 rounded border-2 flex items-center justify-center shrink-0 transition-colors booking-checkbox ${isRecurring ? 'booking-checkbox--checked' : ''}`}
                                            >
                                                {isRecurring && <IconCheck size={10} color="var(--accent-contrast)" />}
                                            </span>
                                            <div className="flex-1 min-w-0">
                                                <p className="text-sm font-medium booking-fg">Quiero reservar varias sesiones</p>
                                                <p className="text-xs mt-0.5 booking-muted">Se reservarán todas en el mismo horario del día elegido.</p>
                                            </div>
                                        </button>

                                        {isRecurring && (
                                            <div className="mt-3 grid grid-cols-2 gap-2">
                                                <div>
                                                    <label className="text-xs font-medium block mb-1.5 booking-muted">Frecuencia</label>
                                                    <select
                                                        value={recurrenceFrequency}
                                                        onChange={(e) => setRecurrenceFrequency(e.target.value as RecurrenceFrequency)}
                                                        className="booking-input"
                                                    >
                                                        <option value="weekly">Cada semana</option>
                                                        <option value="biweekly">Cada dos semanas</option>
                                                        <option value="monthly">Cada mes</option>
                                                    </select>
                                                </div>
                                                <div>
                                                    <label className="text-xs font-medium block mb-1.5 booking-muted">Sesiones</label>
                                                    <input
                                                        type="number"
                                                        min={2}
                                                        max={26}
                                                        value={recurrenceCount}
                                                        onChange={(e) => setRecurrenceCount(Math.max(2, Math.min(26, Number(e.target.value) || 2)))}
                                                        className="booking-input"
                                                    />
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                    )}

                                    {/* Cupón / código de descuento */}
                                    {selectedService?.price && (
                                        <div className="rounded-xl border p-3 booking-subtle">
                                            <label className="text-xs font-medium block mb-1.5 booking-muted">
                                                ¿Tienes un cupón de descuento?
                                            </label>
                                            {appliedPromo ? (
                                                <div className="flex items-center gap-2 p-2 rounded-lg booking-badge-online">
                                                    <IconCheck size={14} className="shrink-0" />
                                                    <div className="flex-1 min-w-0">
                                                        <p className="text-xs font-semibold truncate">{appliedPromo.label}</p>
                                                        <p className="text-[11px] opacity-90">
                                                            {formattedPrice(String(appliedPromo.originalPrice), selectedService.currency)} → <strong>{formattedPrice(String(appliedPromo.finalPrice), selectedService.currency)}</strong>
                                                        </p>
                                                    </div>
                                                    <button
                                                        type="button"
                                                        onClick={clearPromo}
                                                        className="p-1 rounded hover:opacity-70"
                                                        aria-label="Quitar cupón"
                                                    >
                                                        <IconX size={13} />
                                                    </button>
                                                </div>
                                            ) : (
                                                <div className="flex gap-2">
                                                    <input
                                                        type="text"
                                                        value={promoCode}
                                                        onChange={(e) => { setPromoCode(e.target.value.toUpperCase()); setPromoError(null); }}
                                                        placeholder="CÓDIGO"
                                                        className="booking-input flex-1 font-mono uppercase"
                                                        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void handleApplyPromo(); } }}
                                                    />
                                                    <button
                                                        type="button"
                                                        onClick={() => void handleApplyPromo()}
                                                        disabled={promoChecking || !promoCode.trim()}
                                                        className="px-3 disabled:opacity-50 shrink-0 booking-btn-primary inline-flex items-center justify-center min-h-11 rounded-button text-sm font-semibold"
                                                    >
                                                        {promoChecking ? <IconLoader2 size={13} className="animate-spin" /> : 'Aplicar'}
                                                    </button>
                                                </div>
                                            )}
                                            {promoError && (
                                                <p className="flex items-center gap-1 text-[11px] mt-1.5 booking-error">
                                                    <IconAlertCircle size={11} /> {promoError}
                                                </p>
                                            )}
                                        </div>
                                    )}
                                    </div>
                                        ) : null}
                                    </div>
                                    ) : null}
                                </div>
                            </div>
                        )}

                        {/* Step: Preconsult */}
                        {step === 'preconsult' && selectedService && (selectedService.preconsultFields?.length ?? 0) > 0 && (
                            <div className="flex flex-col gap-4">
                                <p className="text-xs booking-muted">
                                    El profesional quiere conocer algunos detalles antes de tu cita. Tus respuestas son privadas.
                                </p>
                                {(selectedService.preconsultFields ?? []).map((field) => {
                                    const val = preconsultValues[field.id];
                                    const setVal = (v: string | boolean) => setPreconsultValues((prev) => ({ ...prev, [field.id]: v }));
                                    return (
                                        <div key={field.id} className="flex flex-col gap-1.5">
                                            <label htmlFor={`preconsult-${field.id}`} className="text-xs font-medium booking-fg">
                                                {field.label}{field.required && <span className="booking-required"> *</span>}
                                            </label>
                                            {field.type === 'textarea' && (
                                                <textarea
                                                    id={`preconsult-${field.id}`}
                                                    value={typeof val === 'string' ? val : ''}
                                                    onChange={(e) => setVal(e.target.value)}
                                                    placeholder={field.placeholder ?? ''}
                                                    rows={3}
                                                    className="field-input resize-none"
                                                />
                                            )}
                                            {(field.type === 'text' || field.type === 'number') && (
                                                <input
                                                    id={`preconsult-${field.id}`}
                                                    type={field.type === 'number' ? 'number' : 'text'}
                                                    value={typeof val === 'string' ? val : ''}
                                                    onChange={(e) => setVal(e.target.value)}
                                                    placeholder={field.placeholder ?? ''}
                                                    className="field-input"
                                                />
                                            )}
                                            {field.type === 'select' && (
                                                <select
                                                    id={`preconsult-${field.id}`}
                                                    value={typeof val === 'string' ? val : ''}
                                                    onChange={(e) => setVal(e.target.value)}
                                                    className="field-input"
                                                >
                                                    <option value="">—</option>
                                                    {(field.options ?? []).map((opt) => (
                                                        <option key={opt} value={opt}>{opt}</option>
                                                    ))}
                                                </select>
                                            )}
                                            {field.type === 'checkbox' && (
                                                <label className="flex items-center gap-2 cursor-pointer">
                                                    <input
                                                        type="checkbox"
                                                        checked={val === true}
                                                        onChange={(e) => setVal(e.target.checked)}
                                                    />
                                                    <span className="text-sm booking-muted">Sí</span>
                                                </label>
                                            )}
                                        </div>
                                    );
                                })}
                                {preconsultError && <p className="text-xs booking-error">{preconsultError}</p>}
                                <div className="flex gap-2">
                                    <button
                                        type="button"
                                        onClick={() => setStep('info')}
                                        className="px-4 border transition-colors hover:bg-(--bg-subtle) booking-btn-secondary inline-flex items-center justify-center min-h-11 rounded-button text-sm font-semibold"
                                    >
                                        Atrás
                                    </button>
                                    <button
                                        type="button"
                                        onClick={handlePreconsultNext}
                                        className="flex-1 booking-btn-primary inline-flex items-center justify-center min-h-11 rounded-button text-sm font-semibold"
                                    >
                                        Continuar
                                    </button>
                                </div>
                            </div>
                        )}

                        {/* Step: Consentimiento informado */}
                        {step === 'consent' && serviceConsentText && (
                            <div>
                                <p className="text-xs mb-3 booking-muted">
                                    Para esta atención necesitamos tu consentimiento. Léelo y fírmalo con tu nombre.
                                </p>
                                <div className="max-h-64 overflow-y-auto whitespace-pre-wrap rounded-xl border p-4 mb-4 text-sm leading-relaxed booking-encuadre-box" tabIndex={0} aria-label="Texto del consentimiento informado">
                                    {serviceConsentText}
                                </div>
                                <button
                                    type="button"
                                    role="checkbox"
                                    aria-checked={consentAccepted}
                                    onClick={() => { setConsentAccepted((v) => !v); setConsentError(''); }}
                                    className="flex items-start gap-3 cursor-pointer mb-4 text-left w-full"
                                >
                                    <span
                                        aria-hidden="true"
                                        className={`mt-0.5 w-5 h-5 rounded border-2 flex items-center justify-center shrink-0 transition-colors booking-checkbox ${consentAccepted ? 'booking-checkbox--checked' : ''}`}
                                    >
                                        {consentAccepted && <IconCheck size={12} color="var(--accent-contrast)" />}
                                    </span>
                                    <span className="text-sm booking-fg">
                                        Leí el consentimiento informado y acepto recibir la atención.
                                    </span>
                                </button>
                                <div className="grid grid-cols-1 gap-3 mb-4 sm:grid-cols-[1fr_10rem]">
                                    <div>
                                        <label htmlFor="agenda-booking-consent-name" className="text-xs font-medium block mb-1.5 booking-muted">Firma: tu nombre completo *</label>
                                        <input
                                            id="agenda-booking-consent-name"
                                            type="text"
                                            autoComplete="name"
                                            value={consentSignerName}
                                            onChange={(e) => { setConsentSignerName(e.target.value); setConsentError(''); }}
                                            className="booking-input"
                                        />
                                    </div>
                                    <div>
                                        <label htmlFor="agenda-booking-consent-rut" className="text-xs font-medium block mb-1.5 booking-muted">RUT (opcional)</label>
                                        <input
                                            id="agenda-booking-consent-rut"
                                            type="text"
                                            inputMode="text"
                                            value={consentSignerRut}
                                            onChange={(e) => { setConsentSignerRut(e.target.value); setConsentError(''); }}
                                            placeholder="12.345.678-9"
                                            className="booking-input"
                                        />
                                    </div>
                                </div>
                                {consentError && <p className="mb-3 text-xs booking-error">{consentError}</p>}
                                <div className="flex gap-2">
                                    <button
                                        type="button"
                                        onClick={() => backFrom('consent')}
                                        className="px-4 border transition-colors hover:bg-(--bg-subtle) booking-btn-secondary inline-flex items-center justify-center min-h-11 rounded-button text-sm font-semibold"
                                    >
                                        Atrás
                                    </button>
                                    <button
                                        type="button"
                                        onClick={handleConsentNext}
                                        disabled={submitting}
                                        className="flex-1 disabled:opacity-50 booking-btn-primary inline-flex items-center justify-center min-h-11 rounded-button text-sm font-semibold"
                                    >
                                        {submitting
                                            ? <IconLoader2 size={16} className="animate-spin inline" />
                                            : flowSteps[flowSteps.indexOf('consent') + 1] ? 'Firmar y continuar' : 'Firmar y confirmar cita'}
                                    </button>
                                </div>
                            </div>
                        )}

                        {/* Step: Encuadre */}
                        {step === 'encuadre' && (
                            <div>
                                <p className="text-xs mb-3 booking-muted">
                                    Lee las condiciones de atención del profesional antes de confirmar tu cita.
                                </p>
                                <div className="rounded-xl border p-4 mb-5 text-sm leading-relaxed booking-encuadre-box">
                                    {bookingTermsText}
                                </div>
                                <button
                                    type="button"
                                    role="checkbox"
                                    aria-checked={policyAgreed}
                                    onClick={() => setPolicyAgreed((v) => !v)}
                                    className="flex items-start gap-3 cursor-pointer mb-5 text-left w-full"
                                >
                                    <span
                                        aria-hidden="true"
                                        className={`mt-0.5 w-5 h-5 rounded border-2 flex items-center justify-center shrink-0 transition-colors booking-checkbox ${policyAgreed ? 'booking-checkbox--checked' : ''}`}
                                    >
                                        {policyAgreed && <IconCheck size={12} color="var(--accent-contrast)" />}
                                    </span>
                                    <span className="text-sm booking-fg">
                                        He leído y acepto las condiciones de atención.
                                    </span>
                                </button>
                                <div className="flex gap-2">
                                    <button
                                        type="button"
                                        onClick={() => backFrom('encuadre')}
                                        className="px-4 border transition-colors hover:bg-(--bg-subtle) booking-btn-secondary inline-flex items-center justify-center min-h-11 rounded-button text-sm font-semibold"
                                    >
                                        Atrás
                                    </button>
                                    <button
                                        type="button"
                                        onClick={handleEncuadreNext}
                                        disabled={!policyAgreed || submitting}
                                        className="flex-1 disabled:opacity-50 booking-btn-primary inline-flex items-center justify-center min-h-11 rounded-button text-sm font-semibold"
                                    >
                                        {submitting ? <IconLoader2 size={16} className="animate-spin inline" /> : needsAdvancePaymentStep ? 'Continuar al pago' : 'Confirmar cita'}
                                    </button>
                                </div>
                            </div>
                        )}

                        {/* Step: Payment instructions */}
                        {step === 'payment' && (
                            <div>
                                <div className="flex items-center justify-between gap-2 mb-1">
                                    <p className="text-sm font-semibold booking-fg">{advance.isDeposit ? 'Abono' : 'Pago anticipado'}</p>
                                    {selectedService?.price ? (
                                        <span className="text-sm font-bold booking-fg">
                                            {advanceLabel}
                                        </span>
                                    ) : null}
                                </div>
                                <p className="text-xs mb-4 booking-muted">
                                    {advance.isDeposit
                                        ? `Para reservar pagas un abono de ${advanceLabel}. El resto (${balanceLabel}) se paga en la cita.${isRecurring ? ` El abono es de la 1.ª sesión (${recurrenceCount} reservadas); las siguientes se coordinan con el profesional.` : ''}`
                                        : isRecurring
                                            ? `El pago inicial cubre la 1.ª sesión (${recurrenceCount} reservadas); las siguientes se coordinan con el profesional.`
                                            : 'Esta sesión requiere pago anticipado. Elige tu método de pago preferido.'}
                                </p>
                                {noShowRule ? (
                                    <p className="mb-4 rounded-xl border border-(--border) px-3.5 py-2.5 text-xs leading-relaxed booking-fg">
                                        {depositPolicySentence(noShowRule.policy, noShowRule.cancellationHours)}
                                    </p>
                                ) : null}

                                {profile.advancePaymentInstructions ? (
                                    <div className="mb-4 rounded-xl border border-(--border) bg-(--bg-subtle) px-3.5 py-2.5 text-xs leading-relaxed booking-fg whitespace-pre-line">
                                        {profile.advancePaymentInstructions}
                                    </div>
                                ) : null}
                                <div className="flex flex-col gap-3 mb-5">
                                    {/* MercadoPago automatic checkout */}
                                    {profile.paymentMethods.mpConnected && effectiveSessionPrice > 0 && (
                                        <div className="rounded-xl border p-4 booking-subtle">
                                            <p className="text-xs font-semibold mb-1 booking-fg">MercadoPago</p>
                                            <p className="text-xs mb-3 booking-muted">
                                                Paga de forma segura con tarjeta, débito o efectivo. Tienes 30 minutos para completar el pago antes de que la hora se libere.
                                            </p>
                                            <button
                                                onClick={() => void handleSubmit('mp')}
                                                disabled={submitting}
                                                className="w-full py-2.5 rounded-xl text-sm font-semibold transition-opacity hover:opacity-90 disabled:opacity-50 flex items-center justify-center gap-2 booking-mercadopago"
                                            >
                                                {submitting ? <IconLoader2 size={14} className="animate-spin" /> : null}
                                                {advance.isDeposit ? `Pagar abono de ${advanceLabel}` : 'Pagar con Mercado Pago'}
                                            </button>
                                        </div>
                                    )}

                                    {/* Payment link */}
                                    {profile.paymentMethods.paymentLinkUrl && (
                                        <div className="rounded-xl border p-4 booking-subtle">
                                            <p className="text-xs font-semibold mb-1 booking-fg">Link de pago</p>
                                            <p className="text-xs mb-3 booking-muted">
                                                Paga a través del link del profesional.
                                            </p>
                                            <button
                                                type="button"
                                                disabled={submitting}
                                                className="w-full disabled:opacity-50 booking-btn-primary inline-flex items-center justify-center min-h-11 rounded-button text-sm font-semibold"
                                                onClick={() => void handleSubmit('link')}
                                            >
                                                Ir a pagar
                                            </button>
                                        </div>
                                    )}

                                    {/* Bank transfer */}
                                    {(profile.paymentMethods.acceptsTransfer || profile.paymentMethods.bankTransferData) && (
                                        <div className="rounded-xl border p-4 booking-subtle">
                                            <div className="flex items-center justify-between gap-2 mb-2">
                                                <p className="text-xs font-semibold booking-fg">Transferencia bancaria</p>
                                                {selectedService?.price ? <span className="text-xs font-semibold booking-fg">Monto: {advanceLabel}</span> : null}
                                            </div>
                                            {profile.paymentMethods.bankTransferData ? (
                                            <div className="flex flex-col gap-1 mb-3">
                                                {[
                                                    ['Banco', profile.paymentMethods.bankTransferData.bank],
                                                    ['Tipo', profile.paymentMethods.bankTransferData.accountType],
                                                    ['N° cuenta', profile.paymentMethods.bankTransferData.accountNumber],
                                                    ['Titular', profile.paymentMethods.bankTransferData.holderName],
                                                    ['RUT', profile.paymentMethods.bankTransferData.holderRut],
                                                    ['Email', profile.paymentMethods.bankTransferData.holderEmail],
                                                    ...(profile.paymentMethods.bankTransferData.alias ? [['Asunto', profile.paymentMethods.bankTransferData.alias]] : []),
                                                ].map(([label, value]) => (
                                                    <div key={label} className="flex items-center justify-between text-xs">
                                                        <span className="booking-muted">{label}</span>
                                                        <span className="font-medium booking-fg">{value}</span>
                                                    </div>
                                                ))}
                                            </div>
                                            ) : (
                                                <p className="text-xs mb-3 booking-muted">
                                                    Al confirmar tu cita te enviaremos los datos de transferencia por correo.
                                                </p>
                                            )}
                                            <button
                                                onClick={() => void handleSubmit('transfer')}
                                                disabled={submitting}
                                                className="w-full disabled:opacity-50 flex items-center justify-center gap-2 booking-btn-primary min-h-11 rounded-button text-sm font-semibold"
                                            >
                                                {submitting ? <IconLoader2 size={14} className="animate-spin" /> : null}
                                                Registrar cita pendiente de pago
                                            </button>
                                        </div>
                                    )}

                                    {/* Fallback: no methods configured but requiresAdvancePayment */}
                                    {!(profile.paymentMethods.mpConnected && effectiveSessionPrice > 0) && !profile.paymentMethods.paymentLinkUrl && !(profile.paymentMethods.acceptsTransfer || profile.paymentMethods.bankTransferData) && (
                                        <div className="rounded-xl border p-4 border-(--border)">
                                            <p className="text-xs mb-3 booking-muted">
                                                El profesional confirmará los detalles de pago contigo directamente.
                                            </p>
                                            <button
                                                onClick={() => void handleSubmit('manual')}
                                                disabled={submitting}
                                                className="w-full disabled:opacity-50 flex items-center justify-center gap-2 booking-btn-primary min-h-11 rounded-button text-sm font-semibold"
                                            >
                                                {submitting ? <IconLoader2 size={14} className="animate-spin" /> : null}
                                                Enviar solicitud
                                            </button>
                                        </div>
                                    )}
                                </div>

                                {submitError && (
                                    <div className="mb-3 flex items-center gap-2 p-3 rounded-xl text-sm booking-error-banner">
                                        <IconAlertCircle size={14} /> {submitError}
                                    </div>
                                )}

                                <button
                                    type="button"
                                    disabled={submitting}
                                    onClick={() => backFrom('payment')}
                                    className="w-full border transition-colors hover:bg-(--bg-subtle) booking-btn-secondary inline-flex items-center justify-center min-h-11 rounded-button text-sm font-semibold"
                                >
                                    Atrás
                                </button>
                            </div>
                        )}

                        {/* Step: Confirmed */}
                        {step === 'confirmed' && (
                            <div className="text-center py-4">
                                {isConfirmed && selectedSlot ? (
                                    <ReservationTicket
                                        time={formatTime(selectedSlot.startsAt, clientTz)}
                                        label={formatDate(selectedSlot.startsAt, clientTz)}
                                        className="agenda-ticket--wide mb-3 text-left"
                                    />
                                ) : checkingPayment ? (
                                    <p role="status" className="mb-4 booking-muted">Estamos consultando el estado del pago.</p>
                                ) : !isConfirmed && confirmedAppt ? (
                                    <div className="mb-4 flex items-start gap-3 rounded-card border border-(--color-warning-border) bg-(--color-warning-subtle) p-4 text-left">
                                        <IconClock size={20} className="mt-0.5 shrink-0 text-(--color-warning)" aria-hidden="true" />
                                        <div>
                                            <h3 className="booking-fg font-bold">{resultTitle}</h3>
                                            <p className="booking-secondary mt-1 text-sm">
                                                {cancelled
                                                    ? 'La cita fue cancelada. Puedes consultar al profesional si necesitas más detalles.'
                                                    : paymentPending
                                                        ? 'Tu cita quedó registrada. Se confirmará cuando se acredite el pago y se cumplan las condiciones de reserva.'
                                                        : 'El profesional revisará tu solicitud y te contactará pronto.'}
                                            </p>
                                        </div>
                                    </div>
                                ) : isConfirmed ? (
                                    <p role="status" className="mb-4 booking-fg">El pago está registrado y tu cita quedó confirmada.</p>
                                ) : null}
                                {selectedSlot ? (
                                    <p className="booking-secondary mb-4 text-sm">
                                        {!isConfirmed ? <span className="booking-fg block font-semibold">{formatDate(selectedSlot.startsAt, clientTz)}</span> : null}
                                        {isConfirmed ? 'Hasta las ' : `${formatTime(selectedSlot.startsAt, clientTz)} — `}
                                        {formatTime(selectedSlot.endsAt, clientTz)}
                                        {showDualTimezone ? (
                                            <span className="block text-xs font-normal booking-muted mt-1">
                                                {formatTime(selectedSlot.startsAt, professionalTz)} — {formatTime(selectedSlot.endsAt, professionalTz)} hora del profesional
                                            </span>
                                        ) : null}
                                    </p>
                                ) : null}
                                {profile.paymentMethods.acceptsCash && !needsAdvancePaymentStep && effectiveSessionPrice > 0 ? (
                                    <p className="booking-secondary mb-4 text-sm">Puedes pagar en efectivo en la consulta.</p>
                                ) : null}
                                {confirmedSeries && confirmedSeries.length > 1 && (
                                    <div className="rounded-xl border p-3 mb-4 text-left booking-confirmed-box">
                                        <p className="text-xs font-semibold mb-2 booking-video-label">
                                            Reservaste {confirmedSeries.length} sesiones
                                        </p>
                                        <ul className="flex flex-col gap-1 text-xs booking-fg">
                                            {confirmedSeries.map((a, i) => (
                                                <li key={a.id} className="flex items-center gap-2">
                                                    <span className="w-4 text-right booking-muted">{i + 1}.</span>
                                                    <span>{formatDate(a.startsAt, clientTz)} — {formatTime(a.startsAt, clientTz)}</span>
                                                </li>
                                            ))}
                                        </ul>
                                    </div>
                                )}
                                {confirmedAppt?.modality === 'online' && confirmedAppt?.meetingUrl && (
                                    <div className="rounded-xl border p-3 mb-3 text-left booking-video-box">
                                        <div className="flex items-center gap-2 mb-1.5">
                                            <IconVideo size={14} className="booking-video-label" />
                                            <span className="text-xs font-semibold uppercase tracking-wide booking-video-label">
                                                {meetingProviderLabel(confirmedAppt.meetingUrl)}
                                            </span>
                                        </div>
                                        <a
                                            href={confirmedAppt.meetingUrl}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="booking-btn-primary flex w-full items-center justify-center gap-2 px-3 min-h-11 rounded-button text-sm font-semibold"
                                        >
                                            <IconVideo size={16} aria-hidden /> {meetingProviderLabel(confirmedAppt.meetingUrl) === 'Videollamada' ? 'Unirse a la videollamada' : `Unirse a ${meetingProviderLabel(confirmedAppt.meetingUrl)}`}
                                        </a>
                                        <p className="text-[11px] mt-1.5 booking-muted">
                                            El enlace sirve el día de la cita. También te lo enviamos por correo.
                                        </p>
                                    </div>
                                )}
                                {confirmedAppt?.modality === 'online' && !confirmedAppt?.meetingUrl && (
                                    <div className="rounded-xl border p-3 mb-3 text-left text-xs booking-muted-box">
                                        El profesional te compartirá el enlace de la videollamada por correo.
                                    </div>
                                )}
                                {paymentError && <p role="alert" className="mb-3 rounded-xl px-3 py-2 text-sm booking-error-banner">{paymentError}</p>}
                                {paymentPending && paymentMethod === 'transfer' && profile.paymentMethods.bankTransferData && !cancelled && (
                                    <div className="mb-3 rounded-xl border p-3 text-left booking-subtle">
                                        <div className="flex items-center justify-between gap-2 mb-2">
                                            <span className="text-xs font-semibold booking-fg">Datos para transferir</span>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    const d = profile.paymentMethods.bankTransferData!;
                                                    const text = `${d.bank}\n${d.accountType}: ${d.accountNumber}\nTitular: ${d.holderName}\nRUT: ${d.holderRut}\nEmail: ${d.holderEmail}`;
                                                    void navigator.clipboard.writeText(text).then(() => {
                                                        setCopiedBank(true);
                                                        setTimeout(() => setCopiedBank(false), 1800);
                                                    }).catch(() => {});
                                                }}
                                                className="text-xs font-semibold underline underline-offset-2 booking-fg"
                                            >
                                                {copiedBank ? 'Copiado' : 'Copiar datos'}
                                            </button>
                                        </div>
                                        <p className="text-xs booking-muted">
                                            {profile.paymentMethods.bankTransferData.bank} · {profile.paymentMethods.bankTransferData.accountType} {profile.paymentMethods.bankTransferData.accountNumber} · {profile.paymentMethods.bankTransferData.holderName}
                                        </p>
                                        {selectedService?.price ? (
                                            <p className="mt-1 text-xs font-semibold booking-fg">
                                                {advance.isDeposit ? `Abono a transferir: ${advanceLabel} (el resto, ${balanceLabel}, en la cita)` : `Monto a transferir: ${advanceLabel}`}
                                            </p>
                                        ) : null}
                                    </div>
                                )}
                                {paymentPending && paymentMethod === 'mp' && !isDemo && !cancelled && !checkingPayment && (
                                    <button type="button" onClick={() => void reopenCheckout()} disabled={submitting}
                                        className="mb-3 min-h-11 w-full rounded-xl px-3 py-2 text-sm font-semibold disabled:opacity-50 booking-mercadopago">
                                        {submitting ? 'Abriendo Mercado Pago…' : 'Completar pago en Mercado Pago'}
                                    </button>
                                )}
                                {returnedAppointmentId && !checkingPayment && (paymentPending || paymentError) && (
                                    <button type="button" onClick={() => setPaymentRefresh((attempt) => attempt + 1)}
                                        className="mb-3 w-full border px-3 booking-btn-secondary inline-flex items-center justify-center min-h-11 rounded-button text-sm font-semibold">
                                        Verificar nuevamente
                                    </button>
                                )}
                                {isConfirmed && confirmedAppt && selectedSlot && !isDemo && (
                                    <div className="mb-3 grid gap-2 sm:grid-cols-2">
                                        <button type="button"
                                            onClick={() => downloadCalendarEvent(confirmedAppt, selectedSlot, selectedService?.name ?? 'Cita de SimpleAgenda')}
                                            className="flex items-center justify-center gap-2 border px-3 booking-btn-secondary min-h-11 rounded-button text-sm font-semibold">
                                            <IconCalendarEvent size={16} aria-hidden /> Guardar en calendario
                                        </button>
                                        {confirmedAppt.modality === 'presential' && confirmedAppt.location?.trim() && (
                                            <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(confirmedAppt.location)}`}
                                                target="_blank" rel="noopener noreferrer"
                                                className="flex items-center justify-center gap-2 border px-3 booking-btn-secondary min-h-11 rounded-button text-sm font-semibold">
                                                <IconMapPin size={16} aria-hidden /> Cómo llegar
                                            </a>
                                        )}
                                    </div>
                                )}
                                {confirmedAppt && selectedSlot && !isDemo && !cancelled ? (
                                    <a
                                        href={buildWhatsAppClickUrl(
                                            null,
                                            buildBookingShareWaMessage({
                                                professionalName: profile.displayName,
                                                whenLabel: formatAppointmentWhenLabel(selectedSlot.startsAt, clientTz),
                                                serviceName: selectedService?.name,
                                                meetingUrl: confirmedAppt.meetingUrl,
                                                location: confirmedAppt.location,
                                                cancelUrl: `${typeof window !== 'undefined' ? window.location.origin : ''}/mi-cita?appt=${encodeURIComponent(confirmedAppt.id)}&slug=${encodeURIComponent(profile.slug)}`,
                                            }),
                                        )}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="mb-3 inline-flex w-full items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-semibold"
                                        style={{ background: 'var(--brand-whatsapp)', color: 'var(--agenda-ink)' }}
                                    >
                                        <IconBrandWhatsapp size={16} />
                                        Guardar o compartir por WhatsApp
                                    </a>
                                ) : null}
                                {confirmedAppt && !isDemo && !cancelled ? (
                                    <a
                                        href={`/mi-cita?appt=${encodeURIComponent(confirmedAppt.id)}&slug=${encodeURIComponent(profile.slug)}`}
                                        className="mb-4 block text-xs font-semibold underline underline-offset-4 booking-fg"
                                    >
                                        Cambiar hora o cancelar
                                    </a>
                                ) : null}
                                <button
                                    onClick={close}
                                    className="px-6 border transition-colors hover:bg-(--bg-subtle) booking-btn-secondary inline-flex items-center justify-center min-h-11 rounded-button text-sm font-semibold"
                                >
                                    Cerrar
                                </button>
                            </div>
                        )}

                        {/* Error banner for non-payment steps */}
                        {submitError && step !== 'payment' && (
                            <div className="flex items-center gap-2 p-3 rounded-xl text-sm mt-4 booking-error-banner">
                                <IconAlertCircle size={14} /> {submitError}
                            </div>
                        )}
            </PanelScrollModal>

        </>
    );
});
