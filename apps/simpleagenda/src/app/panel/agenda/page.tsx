'use client';

import Link from 'next/link';
import { useEffect, useState, useCallback, useRef, useMemo } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import {
    IconChevronLeft,
    IconChevronRight,
    IconPlus,
    IconX,
    IconLoader2,
    IconCalendarEvent,
    IconMapPin,
    IconVideo,
    IconCheck,
    IconBan,
    IconNotes,
    IconEdit,
    IconSearch,
    IconLayoutGrid,
    IconLayoutColumns,
    IconLayoutList,
    IconRepeat,
    IconHeart,
    IconCopy,
    IconBrandWhatsapp,
    IconDots,
    IconReceipt,
    IconCertificate,
    IconCash,
    IconBuildingBank,
    IconMessage,
    IconUsersGroup,
    IconChevronDown,
    IconHourglass,
    IconMail,
    IconFileText,
} from '@tabler/icons-react';
import {
    fetchAgendaAppointments,
    createAgendaAppointment,
    patchAppointmentStatus,
    cancelAppointmentSeries,
    markAppointmentPaid,
    updateAgendaAppointment,
    resendAppointmentReminderEmail,
    fetchAgendaServices,
    fetchAgendaClients,
    fetchAgendaLocations,
    fetchAgendaNoteWithHistory,
    saveAgendaNote,
    fetchAgendaProfile,
    createNpsTokenForAppointment,
    fetchClientPacks,
    createAgendaClient,
    fetchAgendaAvailability,
    deleteBlockedSlot,
    fetchWaitlist,
    updateWaitlistEntry,
    type WaitlistEntry,
    type AgendaAppointment,
    type AgendaPreviousNote,
    type BlockedSlot,
    type AgendaService,
    type AgendaClient,
    type AgendaLocation,
    type AgendaProfile,
    type AgendaClientPack,
} from '@/lib/agenda-api';
import { fmtCLP, fmtCLPExact, fmtDateShort as formatDate, fmtTime as formatTime, fmtDateTz } from '@/lib/format';
import { useAgendaVocab } from '@/components/panel/agenda-vocab-context';
import { AppointmentMeetingLink } from '@/components/panel/appointment-meeting-link';
import { AgendaScrollModal } from '@/components/panel/agenda-scroll-modal';
import { ModernDateInput, ModernTimeSelect, buildTimeSlotOptions } from '@simple/ui';
import { usePanelUndo } from '@simple/ui/panel';
import { agendaNoShowSettlement, resolveBookingModality, parseDateTimeInTimezone } from '@simple/utils';
import { WhatsAppClickButton } from '@/components/whatsapp-click-button';
import { AgendaSetupTip } from '@/components/panel/agenda-setup-tip';
import { AgendaBlockSlotModal } from '@/components/panel/agenda/agenda-block-slot-modal';
import { AgendaWaitlistModal, waitlistEntryMatchesSlot, type FreedSlot } from '@/components/panel/agenda/agenda-waitlist-modal';
import { NoteTemplatePicker } from '@/components/panel/agenda/note-template-picker';
import { SessionDocumentModal } from '@/components/panel/agenda/session-document-modal';
import { meetingProviderLabel } from '@/lib/meeting-url';
import {
    buildAppointmentCancellationWaMessage,
    buildAppointmentConfirmationWaMessage,
    buildAppointmentReminderWaMessage,
    buildNpsSurveyWaMessage,
    buildWhatsAppClickUrl,
    formatAppointmentWhenLabel,
    resolveClientWhatsAppPhone,
} from '@/lib/whatsapp-click';

// ── Helpers ──────────────────────────────────────────────────────────────────

type ManualPaymentMethod = 'mp' | 'transfer' | 'link' | 'cash';

function defaultManualPaymentMethod(profile: AgendaProfile | null): ManualPaymentMethod {
    if (profile?.acceptsMp && profile.mpConnected) return 'mp';
    if (profile?.acceptsTransfer && profile.bankTransferData) return 'transfer';
    if (profile?.acceptsPaymentLink && profile.paymentLinkUrl) return 'link';
    return 'cash';
}

function defaultPresentialLocation(locations: AgendaLocation[]): string {
    const active = locations.find((l) => l.isActive);
    return active?.addressLine || active?.name || '';
}

function buildPendingPaymentWaInstructions(
    appt: AgendaAppointment,
    profile: AgendaProfile | null,
): string | null {
    if (appt.paymentStatus !== 'pending' || !(Number(appt.price ?? 0) > 0)) return null;
    const amount = Number(appt.depositAmount ?? 0) > 0 ? Number(appt.depositAmount) : Number(appt.price);
    const amountStr = fmtCLPExact(amount);
    if (appt.bookingPaymentMethod === 'mp' && appt.mpCheckoutUrl) {
        return `Link de pago Mercado Pago (${amountStr}): ${appt.mpCheckoutUrl}`;
    }
    if (appt.bookingPaymentMethod === 'transfer' && profile?.acceptsTransfer && profile.bankTransferData) {
        const bt = profile.bankTransferData;
        return [
            `Datos para transferir (${amountStr}):`,
            bt.bank ? `Banco: ${bt.bank}` : null,
            bt.accountType ? `Tipo: ${bt.accountType}` : null,
            bt.accountNumber ? `Cuenta: ${bt.accountNumber}` : null,
            bt.holderName ? `Titular: ${bt.holderName}` : null,
            bt.holderRut ? `RUT: ${bt.holderRut}` : null,
            bt.alias ? `Alias: ${bt.alias}` : null,
        ].filter(Boolean).join('\n');
    }
    if (appt.bookingPaymentMethod === 'link' && profile?.acceptsPaymentLink && profile.paymentLinkUrl) {
        return `Link de pago (${amountStr}): ${profile.paymentLinkUrl}`;
    }
    return null;
}

function formatTimeTz(iso: string, tz: string): string {
    return new Date(iso).toLocaleTimeString('es-CL', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
        timeZone: tz,
    });
}

function getWeekStart(date: Date): Date {
    const d = new Date(date);
    const day = d.getDay();
    const diff = day === 0 ? -6 : 1 - day; // Monday first
    d.setDate(d.getDate() + diff);
    d.setHours(0, 0, 0, 0);
    return d;
}

function addDays(date: Date, n: number): Date {
    const d = new Date(date);
    d.setDate(d.getDate() + n);
    return d;
}

function defaultAppointmentModality(service: AgendaService | undefined): 'online' | 'presential' {
    if (!service) return 'online';
    return resolveBookingModality(service) ?? 'online';
}

/** Modalidad única del día según el horario semanal; null si se atiende de las dos formas. */
function dayModalityOf(rules: Array<{ dayOfWeek: number; isActive?: boolean; modality?: string }>, date: string): 'online' | 'presential' | null {
    const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
    const modality = rules.find((rule) => rule.dayOfWeek === weekday && rule.isActive !== false)?.modality;
    return modality === 'online' || modality === 'presential' ? modality : null;
}

function appointmentModalityOptions(service: AgendaService | undefined): Array<'online' | 'presential'> {
    if (!service) return ['online', 'presential'];
    const options: Array<'online' | 'presential'> = [];
    if (service.isOnline) options.push('online');
    if (service.isPresential) options.push('presential');
    return options.length > 0 ? options : ['online'];
}

function toDatetimeLocalValue(iso: string | Date, tz: string = 'America/Santiago'): string {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    try {
        const parts = new Intl.DateTimeFormat('en-US', {
            timeZone: tz,
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            hourCycle: 'h23',
        }).formatToParts(d);
        const getVal = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
        return `${getVal('year')}-${getVal('month')}-${getVal('day')}T${getVal('hour')}:${getVal('minute')}`;
    } catch {
        const pad = (n: number) => String(n).padStart(2, '0');
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    }
}

function isoDateInput(date: Date): string {
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function splitDateTimeParts(isoOrLocal: string) {
    if (!isoOrLocal) return { date: '', time: '' };
    if (isoOrLocal.includes('T')) {
        const [d, t] = isoOrLocal.split('T');
        return { date: d ?? '', time: (t ?? '').slice(0, 5) };
    }
    if (isoOrLocal.length === 10) return { date: isoOrLocal, time: '' };
    return { date: '', time: '' };
}

function mergeDateTimeParts(date: string, time: string) {
    const today = new Date().toISOString().slice(0, 10);
    const d = date || today;
    const t = time || '10:00';
    return `${d}T${t}`;
}

const BASE_TIME_SLOT_OPTIONS = buildTimeSlotOptions(7, 23, 15);

function getTimeSlotOptions(currentTime: string) {
    if (!currentTime) return BASE_TIME_SLOT_OPTIONS;
    if (BASE_TIME_SLOT_OPTIONS.some((o) => o.value === currentTime)) {
        return BASE_TIME_SLOT_OPTIONS;
    }
    return [...BASE_TIME_SLOT_OPTIONS, { value: currentTime, label: currentTime }].sort((a, b) =>
        a.value.localeCompare(b.value),
    );
}

const STATUS_LABELS: Record<string, string> = {
    pending: 'Pendiente',
    confirmed: 'Confirmada',
    completed: 'Completada',
    cancelled: 'Cancelada',
    no_show: 'No asistió',
};

const STATUS_COLORS: Record<string, string> = {
    pending: 'var(--agenda-status-pending)',
    confirmed: 'var(--agenda-status-confirmed)',
    completed: 'var(--agenda-status-completed)',
    cancelled: 'var(--agenda-status-cancelled)',
    no_show: 'var(--agenda-status-noshow)',
};

function getMonthStart(date: Date): Date {
    return new Date(date.getFullYear(), date.getMonth(), 1);
}

function getMonthEnd(date: Date): Date {
    return new Date(date.getFullYear(), date.getMonth() + 1, 0, 23, 59, 59);
}

function getMonthGridDays(monthDate: Date): Date[] {
    const first = new Date(monthDate.getFullYear(), monthDate.getMonth(), 1);
    const last = new Date(monthDate.getFullYear(), monthDate.getMonth() + 1, 0);
    // Start from Monday of the week containing the 1st
    const gridStart = new Date(first);
    const startDay = first.getDay();
    gridStart.setDate(first.getDate() - (startDay === 0 ? 6 : startDay - 1));
    // End on Sunday of the week containing the last day
    const gridEnd = new Date(last);
    const endDay = last.getDay();
    if (endDay !== 0) gridEnd.setDate(last.getDate() + (7 - endDay));

    const days: Date[] = [];
    const cur = new Date(gridStart);
    while (cur <= gridEnd) {
        days.push(new Date(cur));
        cur.setDate(cur.getDate() + 1);
    }
    return days;
}

// ── Types ─────────────────────────────────────────────────────────────────────

type AppointmentsByDay = Record<string, AgendaAppointment[]>;
type ViewMode = 'day' | 'week' | 'month';

const DAY_VIEW_HOUR_START = 7;
const DAY_VIEW_HOUR_END = 22;
const DAY_VIEW_HOUR_HEIGHT = 56;

// ── Main Component ────────────────────────────────────────────────────────────

export default function AgendaPage() {
    const vocab = useAgendaVocab();
    const undo = usePanelUndo();
    const searchParams = useSearchParams();
    const router = useRouter();
    const [view, setView] = useState<ViewMode>('week');
    const [weekStart, setWeekStart] = useState(() => getWeekStart(new Date()));
    const [monthDate, setMonthDate] = useState(() => new Date());
    const [dayDate, setDayDate] = useState(() => { const d = new Date(); d.setHours(0,0,0,0); return d; });
    const [searchOpen, setSearchOpen] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [statusFilter, setStatusFilter] = useState<string>('all');
    const [appointments, setAppointments] = useState<AgendaAppointment[]>([]);
    const [onlySeries, setOnlySeries] = useState(false);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [services, setServices] = useState<AgendaService[]>([]);
    // Lista de espera: se ofrece al liberarse un horario por una cancelación.
    const [waitlist, setWaitlist] = useState<WaitlistEntry[]>([]);
    const [waitlistOpen, setWaitlistOpen] = useState(false);
    const [waitlistSlot, setWaitlistSlot] = useState<FreedSlot | null>(null);
    const [freedSlotNotice, setFreedSlotNotice] = useState<FreedSlot | null>(null);
    const [bookingWaitlistId, setBookingWaitlistId] = useState<string | null>(null);
    const [freedSlotStartsAt, setFreedSlotStartsAt] = useState<Date | undefined>(undefined);
    const bookableServices = useMemo(
        () => services.filter((service) => service.kind !== 'group_event' && service.isActive),
        [services],
    );
    const [clients, setClients] = useState<AgendaClient[]>([]);
    const [locations, setLocations] = useState<AgendaLocation[]>([]);
    const [profile, setProfile] = useState<AgendaProfile | null>(null);
    const [clientSearch, setClientSearch] = useState('');
    const [clientDropOpen, setClientDropOpen] = useState(false);
    const clientDropRef = useRef<HTMLDivElement>(null);

    // Horarios bloqueados y menú al tocar un espacio vacío.
    const [blockedSlots, setBlockedSlots] = useState<BlockedSlot[]>([]);
    const [slotMenuAt, setSlotMenuAt] = useState<Date | null>(null);
    const [slotMenuHasTime, setSlotMenuHasTime] = useState(false);
    const [blockAt, setBlockAt] = useState<Date | null>(null);
    const [selectedBlock, setSelectedBlock] = useState<BlockedSlot | null>(null);
    const [blockDeleteError, setBlockDeleteError] = useState('');

    // Modal states
    const [showCreate, setShowCreate] = useState(false);
    const [selectedAppt, setSelectedAppt] = useState<AgendaAppointment | null>(null);
    const [savingStatus, setSavingStatus] = useState<string | null>(null);
    const [markingPaidMethod, setMarkingPaidMethod] = useState<'cash' | 'transfer' | null>(null);
    const [statusError, setStatusError] = useState<string | null>(null);

    // Session notes
    const [noteContent, setNoteContent] = useState('');
    const [noteOriginal, setNoteOriginal] = useState('');
    const [noteLoading, setNoteLoading] = useState(false);
    const [noteSaving, setNoteSaving] = useState(false);
    const [noteSaved, setNoteSaved] = useState(false);
    const [previousNotes, setPreviousNotes] = useState<AgendaPreviousNote[]>([]);
    const [showPreviousNotes, setShowPreviousNotes] = useState(false);
    const [sessionDocOpen, setSessionDocOpen] = useState(false);

    // Edit appointment
    const [showEdit, setShowEdit] = useState(false);
    const [editForm, setEditForm] = useState({
        startsAt: '',
        durationMinutes: 60,
        price: '',
        internalNotes: '',
        clientEmail: '',
        clientPhone: '',
        bookingPaymentMethod: '' as '' | ManualPaymentMethod,
    });
    const [editSaving, setEditSaving] = useState(false);

    // Resend reminder (email)
    const [resendingEmail, setResendingEmail] = useState(false);
    const [resendEmailPromptOpen, setResendEmailPromptOpen] = useState(false);
    const [resendEmailInput, setResendEmailInput] = useState('');
    const [resendFeedback, setResendFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

    // Cancel confirmation
    const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
    const [detailMenuOpen, setDetailMenuOpen] = useState(false);

    // NPS share link (per appointment, lazy)
    const [npsToken, setNpsToken] = useState<string | null>(null);
    const [npsLoading, setNpsLoading] = useState(false);
    const [npsCopied, setNpsCopied] = useState(false);

    useEffect(() => {
        setNpsToken(null);
        setNpsCopied(false);
        setResendEmailPromptOpen(false);
        setResendEmailInput('');
        setResendFeedback(null);
        setSessionDocOpen(false);
    }, [selectedAppt?.id]);

    const handleGenerateNpsLink = useCallback(async () => {
        if (!selectedAppt || selectedAppt.status !== 'completed') return;
        setNpsLoading(true);
        const token = await createNpsTokenForAppointment(selectedAppt.id);
        setNpsLoading(false);
        if (token) setNpsToken(token);
    }, [selectedAppt]);

    const npsShareUrl = npsToken && typeof window !== 'undefined'
        ? `${window.location.origin}/nps/${npsToken}`
        : '';

    const handleCopyNps = useCallback(async () => {
        if (!npsShareUrl) return;
        try {
            await navigator.clipboard.writeText(npsShareUrl);
            setNpsCopied(true);
            setTimeout(() => setNpsCopied(false), 2000);
        } catch {
            /* noop */
        }
    }, [npsShareUrl]);

    const [weekRules, setWeekRules] = useState<Array<{ dayOfWeek: number; isActive?: boolean; modality?: string }>>([]);

    // Create form
    const [form, setForm] = useState({
        clientId: '',
        clientName: '',
        clientEmail: '',
        clientPhone: '',
        serviceId: '',
        startsAt: isoDateInput(new Date()),
        durationMinutes: 50,
        modality: 'online',
        location: '',
        price: '',
        bookingPaymentMethod: 'cash' as ManualPaymentMethod,
        whatsappReminderOptIn: false,
        internalNotes: '',
        recurrenceFrequency: 'none' as 'none' | 'weekly' | 'biweekly' | 'monthly',
        recurrenceCount: 1,
        clientPackId: '',
    });
    const [clientMode, setClientMode] = useState<'existing' | 'new'>('existing');

    // Al elegir día o servicio, propone la modalidad que atiendes ese día. Después se puede cambiar.
    const createDayModality = dayModalityOf(weekRules, splitDateTimeParts(form.startsAt).date);
    useEffect(() => {
        if (!createDayModality) return;
        const selected = services.find((item) => item.id === form.serviceId);
        if (!appointmentModalityOptions(selected).includes(createDayModality)) return;
        setForm((prev) => (prev.modality === createDayModality ? prev : { ...prev, modality: createDayModality }));
    }, [createDayModality, form.serviceId, form.startsAt, services]);
    const [activeClientPacks, setActiveClientPacks] = useState<AgendaClientPack[]>([]);
    const [creating, setCreating] = useState(false);
    const [showMoreOptions, setShowMoreOptions] = useState(false);
    const [createError, setCreateError] = useState('');

    const filteredClients = clients.filter((c) => {
        const q = clientSearch.toLowerCase();
        if (!q) return true;
        return `${c.firstName} ${c.lastName ?? ''}`.toLowerCase().includes(q) ||
            (c.email ?? '').toLowerCase().includes(q) ||
            (c.phone ?? '').includes(q);
    });

    const load = useCallback(async () => {
        setLoading(true);
        setLoadError('');
        try {
            const wEnd = addDays(weekStart, 6); wEnd.setHours(23, 59, 59, 999);
            const dayEnd = new Date(dayDate); dayEnd.setHours(23, 59, 59, 999);
            const from =
                view === 'month' ? getMonthStart(monthDate).toISOString() :
                view === 'day'   ? dayDate.toISOString() :
                weekStart.toISOString();
            const to =
                view === 'month' ? getMonthEnd(monthDate).toISOString() :
                view === 'day'   ? dayEnd.toISOString() :
                wEnd.toISOString();
            const [appts, svcs, availability, waiting] = await Promise.all([
                fetchAgendaAppointments(from, to),
                fetchAgendaServices(),
                fetchAgendaAvailability().catch(() => null),
                fetchWaitlist().catch(() => null),
            ]);
            setAppointments(appts);
            setServices(svcs);
            if (availability) {
                setBlockedSlots(availability.blockedSlots);
                setWeekRules(availability.alwaysOpen ? [] : availability.rules);
            }
            if (waiting) setWaitlist(waiting);
        } catch {
            setLoadError('Revisa tu conexión e inténtalo de nuevo.');
        } finally {
            setLoading(false);
        }
    }, [view, weekStart, monthDate, dayDate]);  

    useEffect(() => { void load(); }, [load]);

    // Restore view preference + mobile-first default.
    // On mobile, `week` is downgraded to `day` without overwriting the stored desktop preference
    // because a 7-column grid on a 375px viewport is unusable.
    useEffect(() => {
        if (typeof window === 'undefined') return;
        const isMobile = window.matchMedia('(max-width: 640px)').matches;
        const stored = window.localStorage.getItem('simpleagenda:agenda-view');
        if (stored === 'day' || stored === 'week' || stored === 'month') {
            setView(isMobile && stored === 'week' ? 'day' : stored);
        } else if (isMobile) {
            setView('day');
        }
    }, []);

    const changeView = (next: ViewMode) => {
        setView(next);
        if (typeof window !== 'undefined') {
            window.localStorage.setItem('simpleagenda:agenda-view', next);
        }
    };

    // Load clients, locations, and profile once on mount
    useEffect(() => {
        void fetchAgendaClients().then(setClients);
        void fetchAgendaLocations().then(setLocations);
        void fetchAgendaProfile().then(setProfile);
    }, []);

    // Close client dropdown on outside click
    useEffect(() => {
        const handler = (e: MouseEvent) => {
            if (clientDropRef.current && !clientDropRef.current.contains(e.target as Node)) {
                setClientDropOpen(false);
            }
        };
        if (clientDropOpen) document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, [clientDropOpen]);

    // Open create modal if ?nueva=1 is in the URL (once services/profile context is ready)
    // ?cliente=<id> la abre con ese cliente ya elegido (p. ej. «Agendar cita» desde Clientes).
    useEffect(() => {
        if (searchParams.get('nueva') !== '1' || loading) return;
        const preselectedClientId = searchParams.get('cliente');
        if (preselectedClientId && clients.length === 0) return; // espera la lista de clientes
        handleCreateOpen();
        if (preselectedClientId && clients.some((item) => item.id === preselectedClientId)) {
            handleClientChange(preselectedClientId);
        }
        router.replace('/panel/agenda');
    }, [loading, searchParams, clients]);

    useEffect(() => {
        const match = searchParams.get('fecha')?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (!match) return;
        const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
        setDayDate(date);
        setWeekStart(getWeekStart(date));
        setMonthDate(date);
        setView('day');
    }, [searchParams]);

    // Open appointment detail if ?appt=<id> is in the URL
    useEffect(() => {
        const apptId = searchParams.get('appt');
        if (!apptId || appointments.length === 0) return;
        const match = appointments.find((appt) => appt.id === apptId);
        if (!match) return;
        void handleSelectAppt(match);
        setShowEdit(false);
    }, [appointments, searchParams]);

    const activeTz = profile?.timezone ?? 'America/Santiago';

    // Helper: YYYY-MM-DD key from any Date in local calendar grid or target timezone
    const localKey = (d: Date) => {
        const p = (n: number) => String(n).padStart(2, '0');
        return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
    };
    const tzDateKey = (isoOrDate: string | Date) => {
        const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
        return new Intl.DateTimeFormat('en-CA', { timeZone: activeTz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
    };
    const tzMinutes = (isoOrDate: string | Date) => {
        const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
        const parts = new Intl.DateTimeFormat('en-US', { timeZone: activeTz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d);
        const h = Number(parts.find((p) => p.type === 'hour')?.value ?? 0) % 24;
        const m = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
        return h * 60 + m;
    };

    /** Horario que dejó libre una cita cancelada, en la zona del negocio. */
    const freedSlotFromAppointment = (appt: AgendaAppointment): FreedSlot | null => {
        if (new Date(appt.startsAt).getTime() <= Date.now()) return null;
        const key = tzDateKey(appt.startsAt);
        const weekday = new Date(`${key}T12:00:00`).getDay();
        const minutes = tzMinutes(appt.startsAt);
        const dayLabel = new Intl.DateTimeFormat('es-CL', { timeZone: activeTz, weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(appt.startsAt));
        const pad = (n: number) => String(n).padStart(2, '0');
        return {
            weekday,
            hour: Math.floor(minutes / 60),
            serviceId: appt.serviceId ?? null,
            label: `${dayLabel} a las ${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`,
        };
    };

    const announceFreedSlot = (appt: AgendaAppointment) => {
        if (waitlist.length === 0) return;
        const slot = freedSlotFromAppointment(appt);
        if (!slot) return;
        const pad = (n: number) => String(n).padStart(2, '0');
        const minutes = tzMinutes(appt.startsAt);
        setFreedSlotStartsAt(new Date(`${tzDateKey(appt.startsAt)}T${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}:00`));
        setFreedSlotNotice(slot);
    };

    const openWaitlist = (slot: FreedSlot | null) => {
        setWaitlistSlot(slot);
        setWaitlistOpen(true);
    };

    // Agendar a alguien de la lista: abre la cita con sus datos y el horario liberado (si lo hay).
    const scheduleFromWaitlist = (entry: WaitlistEntry) => {
        const slot = waitlistSlot;
        setWaitlistOpen(false);
        setFreedSlotNotice(null);
        let start: Date | undefined;
        if (slot && freedSlotStartsAt) start = freedSlotStartsAt;
        handleCreateOpen(start);
        const client = entry.clientId ? clients.find((item) => item.id === entry.clientId) : undefined;
        setForm((prev) => ({
            ...prev,
            clientId: client?.id ?? '',
            clientName: entry.clientName,
            clientPhone: entry.clientPhone ?? '',
            clientEmail: client?.email ?? '',
        }));
        setClientMode(client ? 'existing' : 'new');
        if (client) handleClientChange(client.id);
        if (entry.serviceId) handleServiceChange(entry.serviceId);
        setBookingWaitlistId(entry.id);
    };

    // Group appointments by local YYYY-MM-DD (applying series + search + status filters)
    const normalizedQuery = searchQuery.trim().toLowerCase();
    const visibleAppointments = appointments.filter((a) => {
        if (onlySeries && !a.seriesId) return false;
        if (statusFilter !== 'all' && a.status !== statusFilter) return false;
        if (normalizedQuery) {
            const svc = services.find((s) => s.id === a.serviceId);
            const haystack = [
                a.clientName ?? '',
                a.clientEmail ?? '',
                a.clientPhone ?? '',
                svc?.name ?? '',
            ].join(' ').toLowerCase();
            if (!haystack.includes(normalizedQuery)) return false;
        }
        return true;
    });
    const seriesCount = appointments.reduce((n, a) => n + (a.seriesId ? 1 : 0), 0);
    const filtersActive = !!normalizedQuery || statusFilter !== 'all';
    const groupServiceIds = new Set(services.filter((s) => s.kind === 'group_event').map((s) => s.id));
    const byDay: AppointmentsByDay = {};
    for (const appt of visibleAppointments) {
        if (!filtersActive && !onlySeries && appt.serviceId && groupServiceIds.has(appt.serviceId)) continue;
        const key = tzDateKey(appt.startsAt);
        if (!byDay[key]) byDay[key] = [];
        byDay[key].push(appt);
    }

    const groupEventsInView = useMemo(() => {
        const wEnd = addDays(weekStart, 6); wEnd.setHours(23, 59, 59, 999);
        const dayEnd = new Date(dayDate); dayEnd.setHours(23, 59, 59, 999);
        const from =
            view === 'month' ? getMonthStart(monthDate).toISOString() :
            view === 'day'   ? dayDate.toISOString() :
            weekStart.toISOString();
        const to =
            view === 'month' ? getMonthEnd(monthDate).toISOString() :
            view === 'day'   ? dayEnd.toISOString() :
            wEnd.toISOString();
        const fromMs = new Date(from).getTime();
        const toMs = new Date(to).getTime();
        // Una entrada por fecha: las semanales se repiten dentro del rango visible.
        const timezone = profile?.timezone ?? 'America/Santiago';
        const found: Array<{ service: AgendaService; startsAt: string }> = [];
        for (const service of services) {
            if (service.kind !== 'group_event' || service.sessionStatus === 'cancelled') continue;
            const dates = service.sessionDates?.length ? service.sessionDates : service.startsAt ? [service.startsAt] : [];
            for (const date of dates) {
                const first = parseDateTimeInTimezone(date, timezone);
                for (let week = 0; week < 520; week += 1) {
                    const startsAt = addDays(first, week * 7);
                    if (startsAt.getTime() > toMs) break;
                    if (startsAt.getTime() >= fromMs) found.push({ service, startsAt: startsAt.toISOString() });
                    if (!service.sessionRepeatWeekly) break;
                }
            }
        }
        return found;
    }, [services, profile?.timezone, view, weekStart, monthDate, dayDate]);

    const groupByDay: Record<string, typeof groupEventsInView> = {};
    for (const entry of groupEventsInView) {
        const key = tzDateKey(entry.startsAt);
        if (!groupByDay[key]) groupByDay[key] = [];
        groupByDay[key].push(entry);
    }
    const groupBookings = (serviceId: string, startsAt: string) => appointments.filter((a) => (
        a.serviceId === serviceId && a.status !== 'cancelled' && a.status !== 'no_show'
        && new Date(a.startsAt).getTime() === new Date(startsAt).getTime()
    )).length;

    // Bloqueos de un día (un bloqueo puede abarcar varios días).
    const blocksForDay = (key: string) => blockedSlots.flatMap((slot) => {
        const startKey = tzDateKey(slot.startsAt);
        const endKey = tzDateKey(slot.endsAt);
        if (key < startKey || key > endKey) return [];
        const startMin = startKey === key ? tzMinutes(slot.startsAt) : 0;
        const endMin = endKey === key ? tzMinutes(slot.endsAt) : 24 * 60;
        if (endMin <= startMin) return [];
        return [{ slot, startMin, endMin }];
    });
    const minutesLabel = (minutes: number) => `${String(Math.floor(minutes / 60) % 24).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
    const blockRangeLabel = (startMin: number, endMin: number) => (startMin === 0 && endMin >= 23 * 60 + 59 ? 'Todo el día' : `${minutesLabel(startMin)}–${minutesLabel(Math.min(endMin, 24 * 60 - 1))}`);

    /** Tocar un espacio vacío: elegir entre nueva cita o bloquear (no en fechas pasadas). */
    const openSlotMenu = (date: Date, hour?: number) => {
        const at = new Date(date);
        at.setHours(hour ?? 10, 0, 0, 0);
        const now = new Date();
        if (hour !== undefined) {
            if (at.getTime() < now.getTime()) return;
        } else {
            const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
            const startOfClicked = new Date(date.getFullYear(), date.getMonth(), date.getDate());
            if (startOfClicked.getTime() < startOfToday.getTime()) return;
        }
        setSlotMenuHasTime(hour !== undefined);
        setSlotMenuAt(at);
    };

    const handleRemoveBlock = () => {
        if (!selectedBlock) return;
        const block = selectedBlock;
        setBlockDeleteError('');
        setBlockedSlots((prev) => prev.filter((slot) => slot.id !== block.id));
        setSelectedBlock(null);
        undo.run({
            message: 'Bloqueo quitado',
            commit: () => deleteBlockedSlot(block.id),
            revert: () => setBlockedSlots((prev) => (prev.some((slot) => slot.id === block.id) ? prev : [...prev, block])),
            errorMessage: 'No pudimos quitar el bloqueo.',
        });
    };

    const weekDays = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
    const monthGridDays = getMonthGridDays(monthDate);

    const handlePrevWeek = () => setWeekStart((d) => addDays(d, -7));
    const handleNextWeek = () => setWeekStart((d) => addDays(d, 7));
    const handleToday = () => {
        const today = new Date();
        setWeekStart(getWeekStart(today));
        setMonthDate(today);
        const dayToday = new Date(today); dayToday.setHours(0,0,0,0);
        setDayDate(dayToday);
    };
    const handlePrevMonth = () => setMonthDate((d) => new Date(d.getFullYear(), d.getMonth() - 1, 1));
    const handleNextMonth = () => setMonthDate((d) => new Date(d.getFullYear(), d.getMonth() + 1, 1));
    const handlePrevDay = () => setDayDate((d) => addDays(d, -1));
    const handleNextDay = () => setDayDate((d) => addDays(d, 1));

    const handlePrev = () => {
        if (view === 'day') handlePrevDay();
        else if (view === 'month') handlePrevMonth();
        else handlePrevWeek();
    };
    const handleNext = () => {
        if (view === 'day') handleNextDay();
        else if (view === 'month') handleNextMonth();
        else handleNextWeek();
    };

    const handleCreateOpen = (date?: Date) => {
        setCreateError('');
        setBookingWaitlistId(null);
        const defaultService = bookableServices[0];
        const defaultMod = defaultAppointmentModality(defaultService);
        setForm({
            clientId: '',
            clientName: '',
            clientEmail: '',
            clientPhone: '',
            serviceId: defaultService?.id ?? '',
            startsAt: date ? isoDateInput(date) : isoDateInput(new Date()),
            durationMinutes: defaultService?.durationMinutes ?? 50,
            modality: defaultMod,
            location: defaultMod === 'presential' ? defaultPresentialLocation(locations) : '',
            price: defaultService?.price ?? '',
            bookingPaymentMethod: defaultManualPaymentMethod(profile),
            whatsappReminderOptIn: Boolean(profile?.whatsappRemindersEnabled !== false && (profile?.whatsappQuota?.remaining ?? 0) > 0),
            internalNotes: '',
            recurrenceFrequency: 'none',
            recurrenceCount: 1,
            clientPackId: '',
        });
        setClientMode(clients.length > 0 ? 'existing' : 'new');
        setActiveClientPacks([]);
        setClientSearch('');
        setClientDropOpen(false);
        setShowMoreOptions(false);
        setShowCreate(true);
    };

    const handleServiceChange = (serviceId: string) => {
        const svc = bookableServices.find((s) => s.id === serviceId);
        const nextModality = svc ? defaultAppointmentModality(svc) : form.modality;
        setForm((prev) => ({
            ...prev,
            serviceId,
            durationMinutes: svc?.durationMinutes ?? prev.durationMinutes,
            price: svc ? (svc.price ?? '') : '',
            modality: nextModality,
            location: nextModality === 'presential'
                ? (prev.location || defaultPresentialLocation(locations))
                : '',
        }));
    };

    const handleClientChange = (clientId: string) => {
        const client = clients.find((c) => c.id === clientId);
        setForm((prev) => ({
            ...prev,
            clientId,
            clientName: client ? `${client.firstName} ${client.lastName ?? ''}`.trim() : '',
            clientEmail: client?.email ?? '',
            clientPhone: client?.whatsapp ?? client?.phone ?? '',
            clientPackId: '',
        }));
        if (clientId) {
            void fetchClientPacks({ clientId, status: 'active' }).then(setActiveClientPacks);
        } else {
            setActiveClientPacks([]);
        }
    };

    const handleCreate = async () => {
        setCreateError('');
        if (!form.clientName.trim() && !form.clientId) {
            setCreateError(`Indica el nombre del ${vocab.client} o selecciona uno existente.`);
            return;
        }
        const trimmedEmail = form.clientEmail.trim();
        if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
            setCreateError('Ingresa un correo electrónico válido.');
            return;
        }
        if (!Number.isFinite(form.durationMinutes) || form.durationMinutes < 15) {
            setCreateError('La duración mínima es de 15 minutos.');
            return;
        }
        const targetTzCheck = profile?.timezone ?? 'America/Santiago';
        const startsAtCheck = parseDateTimeInTimezone(form.startsAt, targetTzCheck);
        if (!Number.isNaN(startsAtCheck.getTime()) && startsAtCheck.getTime() < Date.now() - 60_000) {
            setCreateError('No puedes agendar una cita en una fecha u hora que ya pasó.');
            return;
        }
        setCreating(true);
        try {
            const { recurrenceFrequency, recurrenceCount, startsAt, ...restForm } = form;
            const recurring = recurrenceFrequency !== 'none';
            const targetTz = profile?.timezone ?? 'America/Santiago';
            const parsedStartsAt = parseDateTimeInTimezone(startsAt, targetTz);
            const startsAtIso = Number.isNaN(parsedStartsAt.getTime()) ? startsAt : parsedStartsAt.toISOString();
            // Cliente nuevo: se crea su ficha antes de la cita, para que quede en Clientes.
            let clientId = form.clientId || null;
            if (!clientId && form.clientName.trim()) {
                const [firstName = '', ...rest] = form.clientName.trim().split(/\s+/);
                const phone = form.clientPhone.trim() || null;
                const email = trimmedEmail || null;
                const created = await createAgendaClient({ firstName, lastName: rest.join(' ') || null, email, phone, whatsapp: phone });
                if (!created.ok || !created.client) {
                    setCreateError(created.error ?? `No pudimos crear la ficha del ${vocab.client}.`);
                    return;
                }
                const newClient = created.client;
                clientId = newClient.id;
                setClients((prev) => [...prev, newClient]);
            }
            const result = await createAgendaAppointment({
                ...restForm,
                startsAt: startsAtIso,
                clientId,
                clientPhone: form.clientPhone.trim() || null,
                clientName: form.clientName.trim() || null,
                clientEmail: trimmedEmail || null,
                serviceId: form.serviceId || null,
                location: form.modality === 'presential' ? (form.location || null) : null,
                price: form.clientPackId ? null : (form.price || null),
                bookingPaymentMethod: form.clientPackId || !(Number(form.price) > 0) ? null : form.bookingPaymentMethod,
                whatsappReminderOptIn: Boolean(form.whatsappReminderOptIn && form.clientPhone.trim()),
                recurrenceFrequency: recurring ? recurrenceFrequency : undefined,
                recurrenceCount: recurring ? Math.max(2, Math.min(52, recurrenceCount)) : undefined,
                clientPackId: form.clientPackId || null,
            });
            if (!result.ok) { setCreateError(result.error ?? 'Error al crear la cita.'); return; }
            if (clientId && trimmedEmail) {
                setClients((prev) => prev.map((c) => (c.id === clientId && !c.email ? { ...c, email: trimmedEmail } : c)));
            }
            if (bookingWaitlistId) {
                const waitlistId = bookingWaitlistId;
                setBookingWaitlistId(null);
                void updateWaitlistEntry(waitlistId, { status: 'booked', clientId }).then((res) => {
                    if (res.ok) setWaitlist((prev) => prev.filter((item) => item.id !== waitlistId));
                });
            }
            setShowCreate(false);
            await load();
        } catch (err) {
            setCreateError(err instanceof Error ? err.message : 'Error al crear la cita.');
        } finally {
            setCreating(false);
        }
    };

    // Load note when appointment is selected
    const handleSelectAppt = async (appt: AgendaAppointment) => {
        setSelectedAppt(appt);
        setNoteContent('');
        setNoteOriginal('');
        setNoteSaved(false);
        setPreviousNotes([]);
        setShowPreviousNotes(false);
        setStatusError(null);
        setConfirmCancelId(null);
        setNoteLoading(true);
        try {
            const { note, previousNotes: history } = await fetchAgendaNoteWithHistory(appt.id);
            const content = note?.content ?? '';
            setNoteContent(content);
            setNoteOriginal(content);
            setPreviousNotes(history);
        } catch {
            // Mantener nota vacía si falla la carga sin bloquear el modal
        } finally {
            setNoteLoading(false);
        }
    };

    const handleSaveNote = async () => {
        if (!selectedAppt) return;
        setNoteSaving(true);
        setStatusError(null);
        try {
            await saveAgendaNote(selectedAppt.id, noteContent);
            setNoteOriginal(noteContent);
            setNoteSaved(true);
            setTimeout(() => setNoteSaved(false), 2000);
        } catch (err) {
            setStatusError(err instanceof Error ? err.message : 'No se pudo guardar la nota.');
        } finally {
            setNoteSaving(false);
        }
    };

    const handleOpenEdit = () => {
        if (!selectedAppt) return;
        const targetTz = profile?.timezone ?? 'America/Santiago';
        const localStr = toDatetimeLocalValue(selectedAppt.startsAt, targetTz);
        setEditForm({
            startsAt: localStr,
            durationMinutes: selectedAppt.durationMinutes,
            price: selectedAppt.price ?? '',
            internalNotes: selectedAppt.internalNotes ?? '',
            clientEmail: selectedAppt.clientEmail ?? selectedAppt.client?.email ?? '',
            clientPhone: selectedAppt.clientPhone ?? selectedAppt.client?.whatsapp ?? selectedAppt.client?.phone ?? '',
            bookingPaymentMethod: (selectedAppt.bookingPaymentMethod === 'mp' || selectedAppt.bookingPaymentMethod === 'transfer' || selectedAppt.bookingPaymentMethod === 'link' || selectedAppt.bookingPaymentMethod === 'cash')
                ? selectedAppt.bookingPaymentMethod
                : defaultManualPaymentMethod(profile),
        });
        setShowEdit(true);
    };

    const handleSaveEdit = async () => {
        if (!selectedAppt) return;
        if (!Number.isFinite(editForm.durationMinutes) || editForm.durationMinutes < 15) {
            setStatusError('La duración mínima es de 15 minutos.');
            return;
        }
        const trimmedEditEmail = editForm.clientEmail.trim();
        if (trimmedEditEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEditEmail)) {
            setStatusError('Ingresa un correo electrónico válido.');
            return;
        }
        setEditSaving(true);
        setStatusError(null);
        try {
            const targetTz = profile?.timezone ?? 'America/Santiago';
            const parsedStartsAt = parseDateTimeInTimezone(editForm.startsAt, targetTz);
            const startsAtIso = Number.isNaN(parsedStartsAt.getTime()) ? editForm.startsAt : parsedStartsAt.toISOString();
            const result = await updateAgendaAppointment(selectedAppt.id, {
                startsAt: startsAtIso,
                durationMinutes: editForm.durationMinutes,
                price: editForm.price || null,
                internalNotes: editForm.internalNotes || null,
                clientEmail: trimmedEditEmail || null,
                clientPhone: editForm.clientPhone.trim() || null,
                ...(selectedAppt.paymentStatus !== 'paid' && selectedAppt.paymentStatus !== 'partial' && Number(editForm.price) > 0 && editForm.bookingPaymentMethod
                    ? { bookingPaymentMethod: editForm.bookingPaymentMethod }
                    : {}),
            } as Partial<AgendaAppointment>);
            if (result.ok && result.appointment) {
                setSelectedAppt((prev) => prev ? { ...prev, ...result.appointment } : result.appointment!);
                setShowEdit(false);
                await load();
            } else {
                setStatusError(result.error ?? 'No se pudo guardar los cambios.');
            }
        } catch (err) {
            setStatusError(err instanceof Error ? err.message : 'No se pudo guardar los cambios.');
        } finally {
            setEditSaving(false);
        }
    };

    const handleResendReminderEmail = async (appt: AgendaAppointment, emailOverride?: string) => {
        const candidateEmail = (emailOverride ?? appt.clientEmail ?? appt.client?.email ?? '').trim();
        if (!candidateEmail) {
            setResendEmailInput('');
            setResendEmailPromptOpen(true);
            setResendFeedback(null);
            return;
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(candidateEmail)) {
            setResendFeedback({ kind: 'error', text: 'Ingresa un correo electrónico válido.' });
            return;
        }
        setResendingEmail(true);
        setResendFeedback(null);
        try {
            const res = await resendAppointmentReminderEmail(appt.id, emailOverride ? candidateEmail : null);
            if (!res.ok) {
                setResendFeedback({ kind: 'error', text: res.error ?? 'No pudimos enviar el recordatorio por correo.' });
                return;
            }
            const savedEmail = res.email ?? candidateEmail;
            if (res.appointment) {
                setSelectedAppt((prev) => prev && prev.id === appt.id ? { ...prev, ...res.appointment, clientEmail: savedEmail } : prev);
                setAppointments((prev) => prev.map((a) => (a.id === appt.id ? { ...a, ...res.appointment, clientEmail: savedEmail } : a)));
            }
            if (appt.clientId && savedEmail) {
                setClients((prev) => prev.map((c) => (c.id === appt.clientId && !c.email ? { ...c, email: savedEmail } : c)));
            }
            setResendEmailPromptOpen(false);
            setResendEmailInput('');
            setResendFeedback({ kind: 'success', text: `Recordatorio enviado por correo a ${savedEmail}.` });
        } catch (err) {
            setResendFeedback({ kind: 'error', text: err instanceof Error ? err.message : 'No pudimos enviar el recordatorio por correo.' });
        } finally {
            setResendingEmail(false);
        }
    };

    const handleStatusChange = async (appt: AgendaAppointment, status: string) => {
        const prevStatus = appt.status;
        // Optimistic update
        setSelectedAppt((prev) => prev ? { ...prev, status } : null);
        setAppointments((prev) => prev.map((a) => a.id === appt.id ? { ...a, status } : a));
        setConfirmCancelId(null);
        setSavingStatus(status);
        setStatusError(null);

        try {
            const result = await patchAppointmentStatus(appt.id, status);
            if (!result.ok) {
                setSelectedAppt((prev) => prev ? { ...prev, status: prevStatus } : null);
                setAppointments((prev) => prev.map((a) => a.id === appt.id ? { ...a, status: prevStatus } : a));
                setStatusError(result.error ?? 'No se pudo guardar el cambio.');
            } else if (status === 'cancelled') {
                announceFreedSlot(appt);
            }
        } catch (err) {
            setSelectedAppt((prev) => prev ? { ...prev, status: prevStatus } : null);
            setAppointments((prev) => prev.map((a) => a.id === appt.id ? { ...a, status: prevStatus } : a));
            setStatusError(err instanceof Error ? err.message : 'No se pudo guardar el cambio.');
        } finally {
            setSavingStatus(null);
        }
    };

    const handleCancelSeries = async (appt: AgendaAppointment, scope: 'future' | 'all') => {
        setSavingStatus('cancelled');
        setStatusError(null);
        try {
            const result = await cancelAppointmentSeries(appt.id, scope);
            setConfirmCancelId(null);
            if (!result.ok || !appt.seriesId) {
                if (!result.ok) setStatusError(result.error ?? 'No se pudo cancelar la serie.');
                return;
            }
            const anchorTime = new Date(appt.startsAt).getTime();
            setAppointments((prev) => prev.map((a) => {
                if (a.seriesId !== appt.seriesId) return a;
                if (a.status !== 'confirmed' && a.status !== 'pending') return a;
                if (scope === 'future' && new Date(a.startsAt).getTime() < anchorTime) return a;
                return { ...a, status: 'cancelled' };
            }));
            setSelectedAppt((prev) => prev ? { ...prev, status: 'cancelled' } : null);
            announceFreedSlot(appt);
        } catch (err) {
            setStatusError(err instanceof Error ? err.message : 'No se pudo cancelar la serie.');
        } finally {
            setSavingStatus(null);
        }
    };

    const handleMarkPaid = async (appt: AgendaAppointment, method: 'cash' | 'transfer') => {
        if (markingPaidMethod) return;
        setMarkingPaidMethod(method);
        setStatusError(null);
        try {
            const res = await markAppointmentPaid(appt.id, { method });
            if (!res.ok) {
                setStatusError(res.error ?? 'No pudimos registrar el pago.');
                return;
            }
            // Con abono: la API decide si quedó con abono pagado o pagada completa.
            const nextPaymentStatus = res.appointment?.paymentStatus ?? 'paid';
            setAppointments((prev) => prev.map((a) => (a.id === appt.id ? { ...a, paymentStatus: nextPaymentStatus } : a)));
            setSelectedAppt((prev) => (prev && prev.id === appt.id ? { ...prev, paymentStatus: nextPaymentStatus } : prev));
        } catch (err) {
            setStatusError(err instanceof Error ? err.message : 'No pudimos registrar el pago.');
        } finally {
            setMarkingPaidMethod(null);
        }
    };

    const weekEnd = addDays(weekStart, 6);
    const todayKey = tzDateKey(new Date());
    const weekLabel = `${weekStart.toLocaleDateString('es-CL', { day: 'numeric', month: 'short' })} — ${weekEnd.toLocaleDateString('es-CL', { day: 'numeric', month: 'short', year: 'numeric' })}`;
    const monthLabel = monthDate.toLocaleDateString('es-CL', { month: 'long', year: 'numeric' });
    const dayLabel = dayDate.toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const headerLabel = view === 'day' ? dayLabel : view === 'month' ? monthLabel : weekLabel;
    const dayHeaders = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

    // Day view computations
    const dayKey = localKey(dayDate);
    const dayAppts = (byDay[dayKey] ?? []).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    const dayGroups = (groupByDay[dayKey] ?? []).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    const dayHours = Array.from({ length: DAY_VIEW_HOUR_END - DAY_VIEW_HOUR_START + 1 }, (_, i) => DAY_VIEW_HOUR_START + i);
    const isDayToday = dayKey === todayKey;
    const nowMinutes = isDayToday ? tzMinutes(new Date()) : null;
    const appointmentTime = (iso: string) => profile ? formatTimeTz(iso, profile.timezone) : formatTime(iso);
    const selectedDateLabel = selectedAppt
        ? profile
            ? fmtDateTz(selectedAppt.startsAt, profile.timezone)
            : formatDate(new Date(selectedAppt.startsAt))
        : null;

    return (
        <div className="container-app panel-page py-4 lg:py-8">
            {/* Header */}
            <div className="flex flex-col gap-3 mb-5 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:mb-6">
                {/* shrink-0: son los controles los que pasan a otra línea, no el rango de fechas el que se corta. */}
                <div className="min-w-0 flex items-center justify-between gap-3 sm:block sm:shrink-0">
                    <div className="min-w-0">
                        <h1 className="text-2xl font-bold agenda-panel-fg">Agenda</h1>
                        <p className="text-sm mt-0.5 truncate agenda-panel-muted">
                            {/* Solo la primera letra en mayúscula: "sábado, 5 de diciembre", no "Sábado, 5 De Diciembre". */}
                            {headerLabel.charAt(0).toUpperCase() + headerLabel.slice(1)}
                        </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2 sm:hidden">
                    <button
                        type="button"
                        onClick={() => openWaitlist(null)}
                        aria-label={`Lista de espera${waitlist.length > 0 ? ` (${waitlist.length})` : ''}`}
                        className="agenda-panel-search-btn relative flex h-10 w-10 shrink-0 items-center justify-center rounded-button border transition-colors active:bg-(--bg-subtle)"
                    >
                        <IconHourglass size={18} aria-hidden />
                        {waitlist.length > 0 && (
                            <span className="absolute -right-1 -top-1 min-w-4 rounded-full bg-(--accent) px-1 text-[10px] font-bold leading-4 text-(--accent-contrast)">{waitlist.length}</span>
                        )}
                    </button>
                    {/* Mobile search (collapses to icon-only inline with title) */}
                    <button
                        type="button"
                        onClick={() => setSearchOpen((v) => !v)}
                        aria-pressed={searchOpen}
                        aria-label="Buscar y filtrar"
                        className={`sm:hidden relative w-10 h-10 rounded-xl flex items-center justify-center border transition-colors active:bg-(--bg-subtle) shrink-0 ${searchOpen || filtersActive ? 'agenda-panel-search-btn--active' : 'agenda-panel-search-btn'}`}
                    >
                        <IconSearch size={18} />
                        {filtersActive && !searchOpen && (
                            <span className="agenda-panel-accent-dot absolute top-1.5 right-1.5 w-2 h-2 rounded-full" />
                        )}
                    </button>
                    </div>
                </div>
                <div className="flex items-center gap-2 flex-wrap sm:justify-end">
                    <button
                        type="button"
                        onClick={() => openWaitlist(null)}
                        aria-label={`Lista de espera${waitlist.length > 0 ? ` (${waitlist.length})` : ''}`}
                        title="Lista de espera"
                        className="agenda-panel-btn-outline hidden items-center gap-1.5 border px-3 sm:inline-flex justify-center h-9 rounded-button text-sm font-medium"
                    >
                        <IconHourglass size={14} aria-hidden />
                        <span>Lista de espera</span>
                        {waitlist.length > 0 && (
                            <span className="rounded-full bg-(--accent-soft) px-1.5 text-[10px] font-bold text-(--accent-ink)">{waitlist.length}</span>
                        )}
                    </button>
                    <Link
                        href="/panel/configuracion/integraciones"
                        aria-label="Calendarios"
                        title="Calendarios"
                        className="agenda-panel-btn-outline inline-flex items-center gap-1.5 border px-3 justify-center h-9 rounded-button text-sm font-medium"
                    >
                        {/* En móvil solo el ícono, para que la fila de controles quepa en una línea. */}
                        <IconCalendarEvent size={14} aria-hidden /> <span className="hidden sm:inline">Calendarios</span>
                    </Link>
                    {/* View toggle — icono + texto en todos los tamaños */}
                    <div className="agenda-panel-view-toggle flex rounded-lg border overflow-hidden">
                        <button
                            onClick={() => changeView('day')}
                            aria-pressed={view === 'day'}
                            aria-label="Vista día"
                            className={`px-3 py-2 sm:py-1.5 text-xs flex items-center gap-1.5 transition-colors ${view === 'day' ? 'agenda-panel-view-btn--active' : 'agenda-panel-view-btn'}`}
                        >
                            <IconLayoutList size={14} /> <span>Día</span>
                        </button>
                        <button
                            onClick={() => changeView('week')}
                            aria-pressed={view === 'week'}
                            aria-label="Vista semana"
                            className={`hidden sm:flex px-3 py-1.5 text-xs items-center gap-1.5 transition-colors ${view === 'week' ? 'agenda-panel-view-btn--active' : 'agenda-panel-view-btn'}`}
                        >
                            <IconLayoutColumns size={13} /> Semana
                        </button>
                        <button
                            onClick={() => changeView('month')}
                            aria-pressed={view === 'month'}
                            aria-label="Vista mes"
                            className={`px-3 py-2 sm:py-1.5 text-xs flex items-center gap-1.5 transition-colors ${view === 'month' ? 'agenda-panel-view-btn--active' : 'agenda-panel-view-btn'}`}
                        >
                            <IconLayoutGrid size={14} /> <span>Mes</span>
                        </button>
                    </div>
                    {/* Desktop search */}
                    <button
                        type="button"
                        onClick={() => setSearchOpen((v) => !v)}
                        aria-pressed={searchOpen}
                        aria-label="Buscar y filtrar"
                        className={`hidden sm:flex relative w-8 h-8 rounded-lg items-center justify-center border transition-colors hover:bg-(--bg-subtle) ${searchOpen || filtersActive ? 'agenda-panel-search-btn--active' : 'agenda-panel-search-btn'}`}
                    >
                        <IconSearch size={14} />
                        {filtersActive && !searchOpen && (
                            <span className="agenda-panel-accent-dot absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full" />
                        )}
                    </button>
                    {seriesCount > 0 && (
                        <button
                            type="button"
                            onClick={() => setOnlySeries((v) => !v)}
                            aria-pressed={onlySeries}
                            title={onlySeries ? 'Mostrar todas' : 'Ver solo series recurrentes'}
                            aria-label={onlySeries ? 'Mostrar todas las citas' : 'Ver solo series recurrentes'}
                            className={`px-3 py-2 sm:py-1.5 rounded-button text-xs border flex items-center gap-1.5 transition-colors ${onlySeries ? 'agenda-panel-chip--active' : 'agenda-panel-chip'}`}
                        >
                            <IconRepeat size={14} />
                            <span className="hidden sm:inline">{onlySeries ? 'Solo series' : 'Series'}</span>
                        </button>
                    )}
                    <button onClick={handleToday} className="agenda-panel-btn-outline px-3 border transition-colors hover:bg-(--bg-subtle) inline-flex items-center justify-center h-9 rounded-button text-sm font-medium">
                        Hoy
                    </button>
                    <button
                        onClick={handlePrev}
                        aria-label="Anterior"
                        className="agenda-panel-btn-muted w-9 h-9 sm:w-8 sm:h-8 rounded-button flex items-center justify-center border transition-colors hover:bg-(--bg-subtle)"
                    >
                        <IconChevronLeft size={16} />
                    </button>
                    <button
                        onClick={handleNext}
                        aria-label="Siguiente"
                        className="agenda-panel-btn-muted w-9 h-9 sm:w-8 sm:h-8 rounded-button flex items-center justify-center border transition-colors hover:bg-(--bg-subtle)"
                    >
                        <IconChevronRight size={16} />
                    </button>
                    {/* "Nueva cita" vive en el header (≥ lg) y en la barra inferior (< lg). */}
                </div>
            </div>

            {loadError && (
                <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-800 dark:text-red-100">
                    <span>No se pudo cargar la agenda: {loadError}</span>
                    <button type="button" className="font-semibold underline" onClick={() => void load()}>Reintentar</button>
                </div>
            )}

            {freedSlotNotice && (() => {
                const matching = waitlist.filter((entry) => waitlistEntryMatchesSlot(entry, freedSlotNotice)).length;
                return (
                    <div role="status" className="mb-4 flex flex-col gap-2 rounded-xl border border-(--accent-border) bg-(--accent-soft) px-4 py-3 text-sm text-(--accent-ink) sm:flex-row sm:items-center sm:justify-between">
                        <span>
                            Se liberó el {freedSlotNotice.label}.{' '}
                            {matching > 0
                                ? <strong>{matching === 1 ? 'Hay 1 persona esperando' : `Hay ${matching} personas esperando`} un horario así.</strong>
                                : <>Tienes {waitlist.length} {waitlist.length === 1 ? 'persona' : 'personas'} en lista de espera.</>}
                        </span>
                        <span className="flex shrink-0 items-center gap-2">
                            <button type="button" onClick={() => openWaitlist(freedSlotNotice)} className="agenda-panel-btn-accent inline-flex items-center gap-1.5 px-3 justify-center h-9 rounded-button text-sm font-medium">
                                <IconBrandWhatsapp size={14} aria-hidden /> Avisarles
                            </button>
                            <button type="button" onClick={() => setFreedSlotNotice(null)} aria-label="Cerrar aviso" className="rounded-lg p-1.5 hover:bg-(--bg-subtle)">
                                <IconX size={14} aria-hidden />
                            </button>
                        </span>
                    </div>
                );
            })()}

            <AgendaSetupTip className="mb-4" />

            {/* Search & filters bar */}
            {searchOpen && (
                <div
                    className="agenda-panel-surface rounded-2xl border p-3 mb-3 flex flex-col sm:flex-row gap-2"
                >
                    <div className="relative flex-1">
                        <IconSearch
                            size={14}
                            className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                        />
                        <input
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder={`Buscar por ${vocab.client}, email, teléfono o servicio...`}
                            className="field-input field-input-with-leading-icon field-input-with-trailing-icon"
                            autoFocus
                        />
                        {searchQuery && (
                            <button
                                type="button"
                                onClick={() => setSearchQuery('')}
                                aria-label="Limpiar búsqueda"
                                className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 rounded-md flex items-center justify-center transition-colors hover:bg-(--bg-subtle)"
                            >
                                <IconX size={13} />
                            </button>
                        )}
                    </div>
                    <select
                        value={statusFilter}
                        onChange={(e) => setStatusFilter(e.target.value)}
                        className="field-input sm:w-44"
                        aria-label="Filtrar por estado"
                    >
                        <option value="all">Todos los estados</option>
                        <option value="pending">Pendiente</option>
                        <option value="confirmed">Confirmada</option>
                        <option value="completed">Completada</option>
                        <option value="cancelled">Cancelada</option>
                        <option value="no_show">No asistió</option>
                    </select>
                    {filtersActive && (
                        <button
                            type="button"
                            onClick={() => { setSearchQuery(''); setStatusFilter('all'); }}
                            className="px-3 border transition-colors hover:bg-(--bg-subtle) self-stretch sm:self-auto agenda-panel-btn-outline inline-flex items-center justify-center h-9 rounded-button text-sm font-medium"
                        >
                            Limpiar
                        </button>
                    )}
                </div>
            )}

            {/* Active-filter summary */}
            {!searchOpen && filtersActive && (
                <div
                    className="rounded-xl border px-3 py-2 mb-3 flex items-center justify-between gap-2 text-xs agenda-panel-accent-soft"
                >
                    <span className="truncate">
                        {visibleAppointments.length} {visibleAppointments.length === 1 ? 'cita' : 'citas'} con filtros activos
                    </span>
                    <button
                        type="button"
                        onClick={() => { setSearchQuery(''); setStatusFilter('all'); }}
                        className="px-2 py-0.5 rounded-button text-xs font-medium transition-opacity hover:opacity-70"
                    >
                        Limpiar
                    </button>
                </div>
            )}

            {/* Day view — vertical timeline */}
            {view === 'day' && (
                <div
                    className="rounded-2xl border overflow-hidden agenda-panel-surface"
                >
                    <div className="relative" style={{ height: dayHours.length * DAY_VIEW_HOUR_HEIGHT }}>
                        {/* Hour grid */}
                        {dayHours.map((h, i) => (
                            <div
                                key={h}
                                className="absolute left-0 right-0 flex items-start"
                                style={{ top: i * DAY_VIEW_HOUR_HEIGHT, height: DAY_VIEW_HOUR_HEIGHT, borderTop: i === 0 ? 'none' : '1px solid var(--border)' }}
                            >
                                <span
                                    className="w-14 sm:w-16 shrink-0 text-[10px] font-medium pt-1 pl-3 tabular-nums"
                                >
                                    {String(h).padStart(2, '0')}:00
                                </span>
                                <button
                                    type="button"
                                    onClick={() => openSlotMenu(dayDate, h)}
                                    className="flex-1 h-full transition-colors hover:bg-(--accent-soft) focus-visible:bg-(--accent-soft)"
                                    aria-label={`Agendar o bloquear a las ${h}:00`}
                                />
                            </div>
                        ))}

                        {/* Horarios bloqueados */}
                        {!loading && blocksForDay(dayKey).map(({ slot, startMin, endMin }) => {
                            const visibleStart = Math.max(startMin, DAY_VIEW_HOUR_START * 60);
                            const visibleEnd = Math.min(endMin, (DAY_VIEW_HOUR_END + 1) * 60);
                            if (visibleEnd <= visibleStart) return null;
                            const top = ((visibleStart - DAY_VIEW_HOUR_START * 60) / 60) * DAY_VIEW_HOUR_HEIGHT;
                            const height = Math.max(((visibleEnd - visibleStart) / 60) * DAY_VIEW_HOUR_HEIGHT - 2, 22);
                            return (
                                <button
                                    key={`block-${slot.id}`}
                                    type="button"
                                    onClick={() => { setBlockDeleteError(''); setSelectedBlock(slot); }}
                                    className="agenda-calendar-block absolute left-14 sm:left-16 right-2 z-10 overflow-hidden rounded-lg px-2.5 py-1.5 text-left"
                                    style={{ top, height }}
                                >
                                    <p className="flex items-center gap-1 truncate text-xs font-semibold">
                                        <IconBan size={11} aria-hidden /> Bloqueado · {blockRangeLabel(startMin, endMin)}
                                    </p>
                                    {slot.reason && height > 36 ? <p className="truncate text-[10px] opacity-80">{slot.reason}</p> : null}
                                </button>
                            );
                        })}

                        {/* Now line */}
                        {nowMinutes !== null && nowMinutes >= DAY_VIEW_HOUR_START * 60 && nowMinutes <= DAY_VIEW_HOUR_END * 60 && (
                            <div
                                className="absolute left-14 sm:left-16 right-0 pointer-events-none z-10"
                                style={{ top: ((nowMinutes - DAY_VIEW_HOUR_START * 60) / 60) * DAY_VIEW_HOUR_HEIGHT }}
                                role="img"
                                aria-label="Hora actual"
                            >
                                <div className="flex items-center">
                                    <div className="agenda-panel-now-dot -ml-1 h-2 w-2 shrink-0 rounded-full" />
                                    <div className="agenda-panel-now-line h-px flex-1" />
                                </div>
                            </div>
                        )}

                        {/* Group sessions */}
                        {!loading && dayGroups.map(({ service: gs, startsAt }) => {
                            const startMin = tzMinutes(startsAt);
                            const top = ((startMin - DAY_VIEW_HOUR_START * 60) / 60) * DAY_VIEW_HOUR_HEIGHT;
                            const height = Math.max((gs.durationMinutes / 60) * DAY_VIEW_HOUR_HEIGHT - 2, 24);
                            if (top < -DAY_VIEW_HOUR_HEIGHT || top > dayHours.length * DAY_VIEW_HOUR_HEIGHT) return null;
                            return (
                                <button
                                    key={`${gs.id}-${startsAt}`}
                                    onClick={(e) => { e.stopPropagation(); router.push(`/panel/mis-servicios/${gs.id}?fecha=${encodeURIComponent(startsAt)}`); }}
                                    className="absolute left-14 sm:left-16 right-2 rounded-lg px-2.5 py-1.5 text-left transition-opacity hover:opacity-90 z-20 overflow-hidden"
                                    style={{
                                        top,
                                        height,
                                        background: 'var(--agenda-status-group)',
                                        color: '#fff',
                                        boxShadow: '0 1px 2px rgba(0,0,0,0.08)',
                                    }}
                                >
                                    <p className="text-xs font-semibold truncate flex items-center gap-1">
                                        <IconUsersGroup size={11} /> {appointmentTime(startsAt)} · {gs.name}
                                    </p>
                                    {height > 36 && (
                                        <p className="text-[10px] opacity-90 truncate">
                                            {groupBookings(gs.id, startsAt)} en línea · cupo {gs.capacity}
                                        </p>
                                    )}
                                </button>
                            );
                        })}

                        {/* Appointments */}
                        {!loading && dayAppts.map((appt) => {
                            const startMin = tzMinutes(appt.startsAt);
                            const top = ((startMin - DAY_VIEW_HOUR_START * 60) / 60) * DAY_VIEW_HOUR_HEIGHT;
                            const height = Math.max((appt.durationMinutes / 60) * DAY_VIEW_HOUR_HEIGHT - 2, 24);
                            if (top < -DAY_VIEW_HOUR_HEIGHT || top > dayHours.length * DAY_VIEW_HOUR_HEIGHT) return null;
                            const color = STATUS_COLORS[appt.status] ?? 'var(--agenda-status-confirmed)';
                            const svcName = appt.service?.name ?? (appt.serviceId ? (services.find((s) => s.id === appt.serviceId)?.name ?? null) : null);
                            const hasPrice = Number(appt.price ?? 0) > 0;
                            const payLabel = !hasPrice
                                ? null
                                : appt.paymentStatus === 'paid'
                                    ? 'Pagado'
                                    : appt.paymentStatus === 'partial'
                                        ? 'Abono'
                                        : appt.paymentStatus === 'pending'
                                            ? 'Por pagar'
                                            : null;
                            return (
                                <button
                                    key={appt.id}
                                    onClick={() => void handleSelectAppt(appt)}
                                    className="absolute left-14 sm:left-16 right-2 rounded-lg px-2.5 py-1.5 text-left transition-opacity hover:opacity-90 z-20 overflow-hidden flex flex-col justify-center"
                                    style={{
                                        top,
                                        height,
                                        background: color,
                                        color: '#fff',
                                        boxShadow: '0 1px 2px rgba(0,0,0,0.08)',
                                    }}
                                >
                                    <div className="flex items-center justify-between gap-2 text-xs font-semibold" style={{ color: '#fff' }}>
                                        <span className="inline-flex items-center gap-1 min-w-0 truncate">
                                            {appt.clientConfirmedAt && <IconCheck size={11} className="shrink-0" title="Confirmó asistencia" aria-label="Confirmó asistencia" />}
                                            <span className="shrink-0">{appointmentTime(appt.startsAt)}</span>
                                            <span className="truncate">{' · '}{appt.clientName ?? `${vocab.client} sin nombre`}</span>
                                        </span>
                                        <span className="inline-flex items-center gap-1.5 shrink-0">
                                            {appt.modality === 'online' ? (
                                                <IconVideo size={12} title="Online" aria-label="Online" className="opacity-90" />
                                            ) : appt.modality === 'presential' ? (
                                                <IconMapPin size={12} title="Presencial" aria-label="Presencial" className="opacity-90" />
                                            ) : null}
                                            {payLabel && (
                                                <span
                                                    className="rounded px-1.5 py-0.5 text-[10px] font-semibold leading-none"
                                                    style={{
                                                        background: appt.paymentStatus === 'paid'
                                                            ? 'rgba(255,255,255,0.22)'
                                                            : 'rgba(0,0,0,0.28)',
                                                        color: '#fff',
                                                    }}
                                                >
                                                    {payLabel}
                                                </span>
                                            )}
                                        </span>
                                    </div>
                                    {height > 36 && (svcName || appt.durationMinutes) && (
                                        <p className="text-[11px] opacity-90 truncate leading-tight mt-0.5">
                                            {[svcName, appt.durationMinutes ? `${appt.durationMinutes} min` : null].filter(Boolean).join(' · ')}
                                        </p>
                                    )}
                                </button>
                            );
                        })}

                    </div>

                    {/* Empty state for day */}
                    {!loading && dayAppts.length === 0 && (
                        <div
                            className="text-center py-6 text-xs border-t agenda-panel-btn-muted"
                        >
                            {services.every((s) => s.isActive === false) || services.length === 0
                                ? 'Todavía no pueden reservarte online. Crea un servicio y publica tu link.'
                                : 'Sin citas este día. Toca un horario para agendar o bloquearlo.'}
                        </div>
                    )}
                </div>
            )}

            {/* Month view */}
            {view === 'month' && (
                <div className="agenda-panel-border rounded-2xl border overflow-hidden">
                    <div className="agenda-panel-surface grid grid-cols-7 border-b">
                        {dayHeaders.map((d) => (
                            <div key={d} className="p-2 text-center text-[10px] uppercase tracking-widest font-medium">{d}</div>
                        ))}
                    </div>
                    <div className="grid grid-cols-7">
                        {monthGridDays.map((day) => {
                            const key = localKey(day);
                            const isToday = key === todayKey;
                            const isCurrentMonth = day.getMonth() === monthDate.getMonth();
                            const dayAppts = (byDay[key] ?? []).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
                            const dayGroups = (groupByDay[key] ?? []).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
                            const combined = [
                                ...dayGroups.map((g) => ({ kind: 'group' as const, data: g, sortKey: g.startsAt })),
                                ...dayAppts.map((a) => ({ kind: 'appt' as const, data: a, sortKey: a.startsAt })),
                            ].sort((a, b) => a.sortKey.localeCompare(b.sortKey));
                            return (
                                <div
                                    key={key}
                                    className="border-r border-b last:border-r-0 p-1 sm:p-1.5 min-h-[72px] sm:min-h-[90px] cursor-pointer hover:bg-(--bg-subtle) active:bg-(--bg-subtle) transition-colors"
                                    style={{ borderColor: 'var(--border)', background: isToday ? 'var(--accent-soft)' : 'transparent' }}
                                    onClick={() => openSlotMenu(day)}
                                >
                                    <div
                                        className="agenda-calendar-today mb-1 flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold"
                                        aria-current={isToday ? 'date' : undefined}
                                        style={{
                                            color: isToday ? undefined : isCurrentMonth ? 'var(--fg)' : 'var(--fg-muted)',
                                            opacity: isCurrentMonth ? 1 : 0.4,
                                        }}
                                    >
                                        {day.getDate()}
                                    </div>
                                    {loading ? null : combined.slice(0, 3).map((item) => item.kind === 'group' ? (
                                        <button
                                            key={`g-${item.data.service.id}-${item.data.startsAt}`}
                                            onClick={(e) => { e.stopPropagation(); router.push(`/panel/mis-servicios/${item.data.service.id}?fecha=${encodeURIComponent(item.data.startsAt)}`); }}
                                            className="w-full text-left px-1.5 py-0.5 rounded text-[10px] font-medium truncate mb-0.5 transition-opacity hover:opacity-80 flex items-center gap-1"
                                            style={{ background: 'var(--agenda-status-group)', color: '#fff' }}
                                        >
                                            <IconUsersGroup size={10} />
                                            {profile ? formatTimeTz(item.data.startsAt, profile.timezone) : formatTime(item.data.startsAt)} {item.data.service.name}
                                        </button>
                                    ) : (() => {
                                        const appt = item.data;
                                        const svcName = appt.service?.name ?? (appt.serviceId ? (services.find((s) => s.id === appt.serviceId)?.name ?? null) : null);
                                        const hasPrice = Number(appt.price ?? 0) > 0;
                                        const payLabel = !hasPrice
                                            ? null
                                            : appt.paymentStatus === 'paid'
                                                ? 'Pagado'
                                                : appt.paymentStatus === 'partial'
                                                    ? 'Abono'
                                                    : appt.paymentStatus === 'pending'
                                                        ? 'Por pagar'
                                                        : null;
                                        const tooltip = [
                                            appointmentTime(appt.startsAt),
                                            appt.clientName ?? appt.client?.firstName ?? '—',
                                            svcName,
                                            appt.modality === 'online' ? 'Online' : appt.modality === 'presential' ? 'Presencial' : null,
                                            payLabel,
                                        ].filter(Boolean).join(' · ');
                                        return (
                                        <button
                                            key={appt.id}
                                            title={tooltip}
                                            onClick={(e) => { e.stopPropagation(); void handleSelectAppt(appt); }}
                                            className="w-full text-left px-1.5 py-0.5 rounded text-[10px] font-medium mb-0.5 transition-opacity hover:opacity-90 flex items-center justify-between gap-1"
                                            style={{ background: STATUS_COLORS[appt.status] ?? 'var(--agenda-status-confirmed)', color: '#fff' }}
                                        >
                                            <span className="inline-flex items-center gap-1 min-w-0 truncate" style={{ color: '#fff' }}>
                                                {appt.clientConfirmedAt && <IconCheck size={10} className="shrink-0" title="Confirmó asistencia" aria-label="Confirmó asistencia" />}
                                                <span className="shrink-0 font-semibold">{appointmentTime(appt.startsAt)}</span>
                                                <span className="truncate">{appt.clientName ?? appt.client?.firstName ?? '—'}</span>
                                            </span>
                                            <span className="inline-flex items-center gap-0.5 shrink-0 opacity-90">
                                                {appt.modality === 'online' ? (
                                                    <IconVideo size={10} aria-hidden />
                                                ) : appt.modality === 'presential' ? (
                                                    <IconMapPin size={10} aria-hidden />
                                                ) : null}
                                                {payLabel && appt.paymentStatus !== 'paid' && (
                                                    <span className="h-1.5 w-1.5 rounded-full bg-amber-300" aria-label={payLabel} />
                                                )}
                                            </span>
                                        </button>
                                        );
                                    })())}
                                    {!loading && combined.length > 3 && (
                                        <p className="text-[10px] pl-1">+{combined.length - 3} más</p>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}

            {/* Week view */}
            {view === 'week' && (
            <div className="agenda-panel-border rounded-2xl border overflow-hidden">
                {/* Day headers */}
                <div className="agenda-panel-surface grid grid-cols-7 border-b">
                    {weekDays.map((day) => {
                        const key = localKey(day);
                        const isToday = key === todayKey;
                        return (
                            <div
                                key={key}
                                className="p-3 text-center cursor-pointer hover:bg-(--bg-subtle) transition-colors"
                                onClick={() => openSlotMenu(day)}
                            >
                                <p className="text-[10px] uppercase tracking-widest font-medium">
                                    {day.toLocaleDateString('es-CL', { weekday: 'short' })}
                                </p>
                                <div
                                    className="agenda-calendar-today mx-auto mt-1 flex h-7 w-7 items-center justify-center rounded-full text-sm font-semibold"
                                    aria-current={isToday ? 'date' : undefined}
                                >
                                    {day.getDate()}
                                </div>
                            </div>
                        );
                    })}
                </div>

                {!loading && weekDays.every((day) => (byDay[localKey(day)] ?? []).length === 0 && !groupByDay[localKey(day)]) && (
                    <p className="agenda-panel-muted border-b px-4 py-2.5 text-center text-xs" style={{ borderColor: 'var(--border)' }}>
                        No hay citas esta semana. Haz clic en un día para agendar o bloquear un horario.
                    </p>
                )}

                {/* Day columns */}
                <div className="grid grid-cols-7 min-h-80">
                    {weekDays.map((day) => {
                        const key = localKey(day);
                        const dayAppts = (byDay[key] ?? []).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
                        const isToday = key === todayKey;
                        return (
                            <div
                                key={key}
                                className="group border-r last:border-r-0 p-1.5 flex flex-col gap-1 cursor-pointer min-h-80 transition-colors hover:bg-(--bg-subtle)"
                                style={{
                                    borderColor: 'var(--border)',
                                    background: isToday ? 'var(--accent-soft)' : 'transparent',
                                }}
                                onClick={() => openSlotMenu(day)}
                            >
                                {!loading && blocksForDay(key).map(({ slot, startMin, endMin }) => (
                                    <button
                                        key={`block-${slot.id}`}
                                        type="button"
                                        onClick={(e) => { e.stopPropagation(); setBlockDeleteError(''); setSelectedBlock(slot); }}
                                        className="agenda-calendar-block w-full rounded-lg p-1.5 text-left text-xs"
                                    >
                                        <p className="flex items-center gap-1 truncate font-semibold leading-tight"><IconBan size={10} aria-hidden /> {blockRangeLabel(startMin, endMin)}</p>
                                        <p className="truncate leading-tight opacity-80">{slot.reason ?? 'Bloqueado'}</p>
                                    </button>
                                ))}
                                {!loading && (groupByDay[key] ?? []).map(({ service, startsAt }) => (
                                    <button
                                        key={`g-${service.id}-${startsAt}`}
                                        type="button"
                                        onClick={(e) => { e.stopPropagation(); router.push(`/panel/mis-servicios/${service.id}?fecha=${encodeURIComponent(startsAt)}`); }}
                                        className="w-full rounded-lg bg-(--agenda-status-group) p-1.5 text-left text-xs text-white transition-opacity hover:opacity-80"
                                    >
                                        <p className="truncate font-semibold leading-tight">{appointmentTime(startsAt)}</p>
                                        <p className="truncate leading-tight opacity-90">{service.name}</p>
                                        <p className="truncate leading-tight opacity-90">{groupBookings(service.id, startsAt)}/{service.capacity} en línea</p>
                                    </button>
                                ))}
                                {!loading && dayAppts.map((appt) => {
                                    const svcName = appt.service?.name ?? (appt.serviceId ? (services.find((s) => s.id === appt.serviceId)?.name ?? null) : null);
                                    const hasPrice = Number(appt.price ?? 0) > 0;
                                    const payLabel = !hasPrice
                                        ? null
                                        : appt.paymentStatus === 'paid'
                                            ? 'Pagado'
                                            : appt.paymentStatus === 'partial'
                                                ? 'Abono'
                                                : appt.paymentStatus === 'pending'
                                                    ? 'Por pagar'
                                                    : null;
                                    return (
                                    <button
                                        key={appt.id}
                                        onClick={(e) => { e.stopPropagation(); void handleSelectAppt(appt); }}
                                        className="w-full text-left p-2 rounded-lg text-xs transition-opacity hover:opacity-90 flex flex-col gap-0.5"
                                        style={{
                                            background: STATUS_COLORS[appt.status] ?? 'var(--agenda-status-confirmed)',
                                            color: '#fff',
                                        }}
                                    >
                                        <div className="flex items-center justify-between gap-1 text-[11px] font-semibold leading-tight" style={{ color: '#fff' }}>
                                            <span className="inline-flex items-center gap-1 min-w-0 truncate">
                                                {appt.clientConfirmedAt && <IconCheck size={11} className="shrink-0" title="Confirmó asistencia" aria-label="Confirmó asistencia" />}
                                                <span className="truncate">{appointmentTime(appt.startsAt)}</span>
                                            </span>
                                            <span className="inline-flex items-center gap-1 shrink-0 opacity-90">
                                                {appt.modality === 'online' ? (
                                                    <IconVideo size={11} title="Online" aria-label="Online" />
                                                ) : appt.modality === 'presential' ? (
                                                    <IconMapPin size={11} title="Presencial" aria-label="Presencial" />
                                                ) : null}
                                            </span>
                                        </div>
                                        <p className="font-semibold leading-tight truncate text-[12px]">
                                            {appt.clientName ?? appt.client?.firstName ?? '—'}
                                        </p>
                                        {(svcName || payLabel) && (
                                            <div className="flex items-center justify-between gap-1 text-[10px] leading-tight opacity-90">
                                                <span className="truncate">{svcName ?? ''}</span>
                                                {payLabel && (
                                                    <span
                                                        className="shrink-0 rounded px-1 py-0.5 text-[9px] font-semibold"
                                                        style={{
                                                            background: appt.paymentStatus === 'paid'
                                                                ? 'rgba(255,255,255,0.22)'
                                                                : 'rgba(0,0,0,0.28)',
                                                            color: '#fff',
                                                        }}
                                                    >
                                                        {payLabel}
                                                    </span>
                                                )}
                                            </div>
                                        )}
                                    </button>
                                    );
                                })}
                                {/* Pista al pasar el mouse: solo en hoy o días futuros. */}
                                {key >= todayKey && (
                                    <span
                                        aria-hidden
                                        className="agenda-panel-muted mt-auto flex items-center justify-center gap-1 rounded-lg py-1.5 text-xs font-medium opacity-0 transition-opacity group-hover:opacity-100"
                                    >
                                        <IconPlus size={12} /> Agendar
                                    </span>
                                )}
                            </div>
                        );
                    })}
                </div>
            </div>
            )}

            {/* Appointment detail modal
                Orden: quién y cuándo arriba, datos en dos columnas, estado de WhatsApp en una línea,
                nota de sesión y acciones fijas abajo. Lo secundario vive en el menú "Más acciones". */}
            {selectedAppt && !showEdit && (() => {
                const appt = selectedAppt;
                const isOpenStatus = appt.status !== 'cancelled' && appt.status !== 'completed';
                const clientLabel = appt.clientName ?? appt.client?.firstName ?? 'Cita';
                const serviceLabel = appt.service?.name ?? null;
                // El teal de "confirmada" casi no se ve en tema oscuro: en el chip usamos el color de marca.
                const statusColor = appt.status === 'confirmed' ? 'var(--signal)' : (STATUS_COLORS[appt.status] ?? 'var(--agenda-status-confirmed)');
                const dateTitle = selectedDateLabel
                    ? selectedDateLabel.charAt(0).toUpperCase() + selectedDateLabel.slice(1)
                    : null;
                const priceLabel = appt.price
                    ? new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', minimumFractionDigits: 0 }).format(parseFloat(appt.price))
                    : null;
                const modalityLabel = appt.modality === 'online'
                    ? 'Online'
                    : appt.modality === 'presential'
                        ? (appt.location ?? 'Presencial')
                        : null;

                // WhatsApp manual (click-to-chat): queda en el menú hasta que el envío automático esté activo.
                const waPhone = resolveClientWhatsAppPhone(appt.client?.whatsapp, appt.clientPhone ?? appt.client?.phone);
                const tz = profile?.timezone ?? 'America/Santiago';
                const whenLabel = formatAppointmentWhenLabel(appt.startsAt, tz);
                const clientFirstName = appt.client?.firstName ?? appt.clientName?.split(/\s+/)[0] ?? 'hola';
                const professionalName = profile?.displayName ?? 'tu profesional';
                const appOrigin = typeof window !== 'undefined' ? window.location.origin : 'https://simpleagenda.app';
                const cancelUrl = profile?.slug
                    ? `${appOrigin}/mi-cita?appt=${encodeURIComponent(appt.id)}&slug=${encodeURIComponent(profile.slug)}`
                    : null;
                const rebookUrl = profile?.slug ? `${appOrigin}/${profile.slug}` : null;
                const baseMsg = {
                    clientFirstName,
                    professionalName,
                    whenLabel,
                    modality: appt.modality,
                    meetingUrl: appt.meetingUrl,
                    location: appt.location,
                    cancelUrl,
                };
                const apptEmail = (appt.clientEmail ?? appt.client?.email ?? '').trim() || null;
                const reminderWaUrl = buildWhatsAppClickUrl(waPhone, buildAppointmentReminderWaMessage({
                    ...baseMsg,
                    paymentInstructions: buildPendingPaymentWaInstructions(appt, profile),
                }));
                const waItems = waPhone ? [
                    ...(isOpenStatus ? [
                        { label: 'Confirmar por WhatsApp', message: buildAppointmentConfirmationWaMessage(baseMsg) },
                    ] : []),
                    ...(appt.status !== 'cancelled' ? [{
                        label: 'Avisar cancelación por WhatsApp',
                        message: buildAppointmentCancellationWaMessage({
                            clientFirstName,
                            professionalName,
                            whenLabel,
                            reason: appt.cancellationReason,
                            rebookUrl,
                        }),
                    }] : []),
                ] : [];
                const waStatus = appt.clientConfirmedVia === 'whatsapp'
                    ? 'Confirmada por WhatsApp'
                    : appt.whatsappReminderSentAt
                        ? 'Recordatorio enviado por WhatsApp'
                        : waPhone
                            ? 'Sin recordatorio enviado por WhatsApp'
                            : `Sin WhatsApp: agrégalo en la ficha del ${vocab.client}`;

                const canMarkPaid = appt.status !== 'cancelled' && appt.paymentStatus !== 'paid';
                const menuItemClass = 'flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm transition-colors hover:bg-(--bg-subtle) disabled:opacity-60';
                const closeMenu = () => setDetailMenuOpen(false);

                const footer = (
                    <div className="relative flex items-center gap-2">
                        {isOpenStatus ? (
                            <>
                                <button
                                    type="button"
                                    onClick={() => void handleStatusChange(appt, 'completed')}
                                    disabled={!!savingStatus}
                                    className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-xl text-sm font-semibold transition-opacity hover:opacity-90 disabled:opacity-60"
                                    style={{ background: 'var(--button-primary-bg)', color: 'var(--button-primary-color)' }}
                                >
                                    {savingStatus === 'completed' ? <IconLoader2 size={15} className="animate-spin" /> : <IconCheck size={15} />}
                                    Completada
                                </button>
                                {appt.status !== 'no_show' && (
                                    <button
                                        type="button"
                                        onClick={() => void handleStatusChange(appt, 'no_show')}
                                        disabled={!!savingStatus}
                                        className="agenda-panel-btn-outline inline-flex flex-1 items-center justify-center gap-2 border transition-colors hover:bg-(--bg-subtle) disabled:opacity-60 h-10 rounded-button text-sm font-medium"
                                    >
                                        {savingStatus === 'no_show' ? <IconLoader2 size={15} className="animate-spin" /> : null}
                                        No asistió
                                    </button>
                                )}
                            </>
                        ) : (
                            <p className="flex-1 text-sm" style={{ color: 'var(--fg-muted)' }}>
                                Cita {(STATUS_LABELS[appt.status] ?? appt.status).toLowerCase()}
                            </p>
                        )}
                        <button
                            type="button"
                            aria-label="Más acciones"
                            aria-haspopup="menu"
                            aria-expanded={detailMenuOpen}
                            onClick={() => setDetailMenuOpen((open) => !open)}
                            className="agenda-panel-btn-outline inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-button border transition-colors hover:bg-(--bg-subtle)"
                        >
                            <IconDots size={18} />
                        </button>

                        {detailMenuOpen && (
                            <>
                                <button type="button" aria-label="Cerrar menú" className="fixed inset-0 z-10 cursor-default" onClick={closeMenu} />
                                <div
                                    role="menu"
                                    className="absolute bottom-full right-0 z-20 mb-2 w-72 max-w-[calc(100vw-2.5rem)] rounded-2xl border p-1.5 shadow-xl"
                                    style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                                >
                                    <button type="button" role="menuitem" className={menuItemClass} onClick={() => { closeMenu(); handleOpenEdit(); }}>
                                        <IconEdit size={16} /> Editar cita
                                    </button>
                                    <Link
                                        role="menuitem"
                                        href={`/panel/mensajes?contextType=agenda_appointment&contextId=${encodeURIComponent(appt.id)}`}
                                        className={menuItemClass}
                                        onClick={closeMenu}
                                    >
                                        <IconMessage size={16} /> Mensajes de la cita
                                    </Link>
                                    <a
                                        role="menuitem"
                                        href={`/comprobante/${encodeURIComponent(appt.id)}`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className={menuItemClass}
                                        onClick={closeMenu}
                                    >
                                        <IconReceipt size={16} /> Comprobante PDF
                                    </a>
                                    {appt.status !== 'cancelled' && (
                                        <a
                                            role="menuitem"
                                            href={`/certificado/${encodeURIComponent(appt.id)}`}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className={menuItemClass}
                                            onClick={closeMenu}
                                        >
                                            <IconCertificate size={16} /> Certificado de atención
                                        </a>
                                    )}

                                    {canMarkPaid && (
                                        <>
                                            <div className="my-1 border-t" style={{ borderColor: 'var(--border)' }} />
                                            <button type="button" role="menuitem" className={menuItemClass} disabled={!!markingPaidMethod} onClick={() => { closeMenu(); void handleMarkPaid(appt, 'cash'); }}>
                                                <IconCash size={16} /> {appt.paymentStatus === 'pending' && appt.depositAmount ? 'Abono recibido en efectivo' : appt.paymentStatus === 'partial' ? 'Saldo pagado en efectivo' : 'Marcar pagada en efectivo'}
                                            </button>
                                            <button type="button" role="menuitem" className={menuItemClass} disabled={!!markingPaidMethod} onClick={() => { closeMenu(); void handleMarkPaid(appt, 'transfer'); }}>
                                                <IconBuildingBank size={16} /> {appt.paymentStatus === 'pending' && appt.depositAmount ? 'Abono recibido por transferencia' : appt.paymentStatus === 'partial' ? 'Saldo pagado por transferencia' : 'Marcar pagada por transferencia'}
                                            </button>
                                        </>
                                    )}

                                    {isOpenStatus && (() => {
                                        const hasPendingPaymentAction = appt.paymentStatus === 'pending' && Number(appt.price ?? 0) > 0;
                                        return (
                                        <>
                                            <div className="my-1 border-t" style={{ borderColor: 'var(--border)' }} />
                                            <button
                                                type="button"
                                                role="menuitem"
                                                disabled={resendingEmail}
                                                className={menuItemClass}
                                                onClick={() => { closeMenu(); void handleResendReminderEmail(appt); }}
                                            >
                                                {resendingEmail ? <IconLoader2 size={16} className="animate-spin" /> : <IconMail size={16} />}
                                                {hasPendingPaymentAction ? 'Enviar cobro y recordatorio por correo' : 'Reenviar recordatorio por correo'}
                                            </button>
                                            <a
                                                role="menuitem"
                                                href={reminderWaUrl}
                                                target="_blank"
                                                rel="noreferrer"
                                                className={menuItemClass}
                                                onClick={closeMenu}
                                            >
                                                <IconBrandWhatsapp size={16} style={{ color: 'var(--brand-whatsapp)' }} />
                                                {hasPendingPaymentAction ? 'Enviar cobro por WhatsApp' : 'Reenviar recordatorio por WhatsApp'}
                                            </a>
                                        </>
                                        );
                                    })()}

                                    {waItems.length > 0 && (
                                        <>
                                            <div className="my-1 border-t" style={{ borderColor: 'var(--border)' }} />
                                            {waItems.map((item) => (
                                                <a
                                                    key={item.label}
                                                    role="menuitem"
                                                    href={buildWhatsAppClickUrl(waPhone, item.message)}
                                                    target="_blank"
                                                    rel="noreferrer"
                                                    className={menuItemClass}
                                                    onClick={closeMenu}
                                                >
                                                    <IconBrandWhatsapp size={16} style={{ color: 'var(--brand-whatsapp)' }} /> {item.label}
                                                </a>
                                            ))}
                                        </>
                                    )}

                                    {isOpenStatus && (
                                        <>
                                            <div className="my-1 border-t" style={{ borderColor: 'var(--border)' }} />
                                            <button
                                                type="button"
                                                role="menuitem"
                                                className={menuItemClass}
                                                style={{ color: 'var(--color-error)' }}
                                                onClick={() => { closeMenu(); setConfirmCancelId(appt.id); }}
                                            >
                                                <IconBan size={16} /> Cancelar cita
                                            </button>
                                        </>
                                    )}
                                </div>
                            </>
                        )}
                    </div>
                );

                return (
                <Modal title="Detalle de cita" onClose={() => { setSelectedAppt(null); setStatusError(null); setDetailMenuOpen(false); }} footer={footer}>
                    <div className="flex flex-col gap-5">
                        {/* Quién */}
                        <div>
                            <div className="flex flex-wrap items-center gap-2">
                                <span
                                    className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold"
                                    style={{ background: `color-mix(in srgb, ${statusColor} 16%, transparent)`, color: 'var(--fg)' }}
                                >
                                    <span className="h-2 w-2 rounded-full" style={{ background: statusColor }} aria-hidden />
                                    {STATUS_LABELS[appt.status] ?? appt.status}
                                </span>
                                {appt.seriesId && (
                                    <span className="agenda-panel-series-badge rounded-full px-2.5 py-1 text-xs font-medium">
                                        {appt.recurrenceFrequency === 'biweekly' ? 'Serie quincenal' : appt.recurrenceFrequency === 'monthly' ? 'Serie mensual' : 'Serie semanal'}
                                    </span>
                                )}
                            </div>
                            <p className="mt-3 text-xl font-bold leading-tight agenda-panel-fg">{clientLabel}</p>
                            <p className="mt-1 text-sm" style={{ color: 'var(--fg-muted)' }}>
                                {[serviceLabel, `${appt.durationMinutes} min`].filter(Boolean).join(' · ')}
                            </p>
                        </div>

                        {/* Cuándo */}
                        <div className="flex flex-wrap items-center gap-3 rounded-2xl p-3.5" style={{ background: 'var(--bg-subtle)' }}>
                            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl" style={{ background: 'var(--surface)', color: 'var(--fg-secondary)' }}>
                                <IconCalendarEvent size={18} />
                            </span>
                            <div className="min-w-0 flex-1">
                                {dateTitle && <p className="text-sm font-semibold agenda-panel-fg">{dateTitle}</p>}
                                <p className="text-sm" style={{ color: 'var(--fg-muted)' }}>
                                    {appointmentTime(appt.startsAt)} – {appointmentTime(appt.endsAt)}
                                </p>
                            </div>
                            {appt.modality === 'online' && !appt.meetingUrl && isOpenStatus && (
                                <AppointmentMeetingLink
                                    key={appt.id}
                                    appointmentId={appt.id}
                                    onSaved={(meetingUrl) => {
                                        setSelectedAppt((prev) => prev?.id === appt.id ? { ...prev, meetingUrl } : prev);
                                        setAppointments((prev) => prev.map((a) => a.id === appt.id ? { ...a, meetingUrl } : a));
                                    }}
                                />
                            )}
                            {appt.modality === 'online' && appt.meetingUrl && (
                                <a
                                    href={appt.meetingUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="agenda-panel-btn-outline inline-flex items-center gap-1.5 border px-3 transition-colors hover:bg-(--surface) justify-center h-9 rounded-button text-sm font-medium"
                                >
                                    <IconVideo size={14} /> {meetingProviderLabel(appt.meetingUrl) === 'Videollamada' ? 'Unirse' : `Unirse a ${meetingProviderLabel(appt.meetingUrl)}`}
                                </a>
                            )}
                        </div>

                        {/* Datos */}
                        {(modalityLabel || priceLabel || appt.paymentStatus === 'paid' || appt.paymentStatus === 'pending' || appt.paymentStatus === 'partial') && (
                            <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
                                {modalityLabel && (
                                    <div className="min-w-0">
                                        <dt className="text-xs" style={{ color: 'var(--fg-muted)' }}>Modalidad</dt>
                                        <dd className="mt-0.5 flex items-center gap-1.5 text-sm agenda-panel-fg">
                                            {appt.modality === 'online' ? <IconVideo size={14} /> : <IconMapPin size={14} />}
                                            <span className="truncate">{modalityLabel}</span>
                                        </dd>
                                    </div>
                                )}
                                {(priceLabel || appt.paymentStatus === 'paid' || appt.paymentStatus === 'pending' || appt.paymentStatus === 'partial') && (
                                    <div className="min-w-0">
                                        <dt className="text-xs" style={{ color: 'var(--fg-muted)' }}>Pago</dt>
                                        <dd className="mt-0.5 text-sm agenda-panel-fg">
                                            {priceLabel ?? '—'}
                                            {appt.paymentStatus === 'paid' ? (
                                                <span style={{ color: 'var(--accent-ink)' }}> · pagada</span>
                                            ) : appt.paymentStatus === 'partial' ? (
                                                <span style={{ color: 'var(--accent-ink)' }}> · abono pagado, falta el saldo</span>
                                            ) : appt.paymentStatus === 'pending' ? (
                                                <span style={{ color: 'var(--color-warning, #b45309)' }}>
                                                    {appt.depositAmount ? ` · abono de ${fmtCLP(appt.depositAmount)} pendiente` : ' · pendiente'}
                                                </span>
                                            ) : appt.paymentStatus === 'waived' ? (
                                                <span style={{ color: 'var(--fg-muted)' }}> · no se cobra</span>
                                            ) : null}
                                        </dd>
                                    </div>
                                )}
                            </dl>
                        )}

                        {appt.status === 'no_show' && (() => {
                            const paid = appt.paymentStatus === 'paid'
                                ? Number(appt.price ?? 0)
                                : appt.paymentStatus === 'partial' ? Number(appt.depositAmount ?? 0) : 0;
                            if (!(paid > 0)) return null;
                            const settlement = agendaNoShowSettlement(profile?.depositNoShowPolicy ?? 'forfeit', paid);
                            return (
                                <div className="rounded-xl border p-3 text-sm leading-relaxed" style={{ borderColor: 'var(--border)', background: 'var(--bg-subtle)' }}>
                                    <p className="font-semibold agenda-panel-fg">Según tu regla de inasistencia</p>
                                    <p className="mt-0.5" style={{ color: 'var(--fg-secondary)' }}>
                                        {settlement.credit > 0
                                            ? `Pagó ${fmtCLPExact(paid)}: queda como saldo a favor para otra cita.`
                                            : settlement.refund > 0
                                                ? `Pagó ${fmtCLPExact(paid)}: devuélvele ${fmtCLPExact(settlement.refund)}${settlement.kept > 0 ? ` y conservas ${fmtCLPExact(settlement.kept)}` : ''}.`
                                                : `Pagó ${fmtCLPExact(paid)}: lo conservas completo.`}
                                    </p>
                                    {settlement.refund > 0 ? (
                                        <p className="mt-1 text-xs" style={{ color: 'var(--fg-muted)' }}>
                                            La devolución la haces tú desde Mercado Pago o por transferencia. Puedes cambiar la regla en Reglas de reserva.
                                        </p>
                                    ) : null}
                                </div>
                            );
                        })()}

                        {appt.internalNotes && (
                            <div className="rounded-xl p-3 text-sm" style={{ background: 'var(--bg-subtle)', color: 'var(--fg-muted)' }}>
                                {appt.internalNotes}
                            </div>
                        )}

                        {appt.preconsultResponses && appt.preconsultResponses.length > 0 && (
                            <div>
                                <p className="mb-2 text-xs font-semibold agenda-panel-fg">Pre-consulta</p>
                                <div className="flex flex-col gap-2">
                                    {appt.preconsultResponses.map((r, i) => (
                                        <div key={i} className="rounded-lg p-2.5" style={{ background: 'var(--bg-subtle)' }}>
                                            <p className="mb-0.5 text-[11px] font-medium">{r.label}</p>
                                            <p className="whitespace-pre-wrap text-sm">{r.value || <span>—</span>}</p>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}

                        {/* Avisos al paciente: correo (gratis por defecto) y WhatsApp */}
                        <div className="flex flex-col gap-2.5 border-t pt-4 agenda-panel-border">
                            <div className="flex flex-col gap-1.5 text-sm" style={{ color: 'var(--fg-muted)' }}>
                                <p className="flex items-center gap-2">
                                    <IconMail size={16} className="shrink-0" />
                                    <span className="truncate">
                                        {apptEmail
                                            ? `Correo: ${apptEmail}`
                                            : `Sin correo: agrégalo para enviar avisos gratis`}
                                    </span>
                                </p>
                                <p className="flex items-center gap-2">
                                    <IconBrandWhatsapp size={16} style={{ color: 'var(--brand-whatsapp)' }} className="shrink-0" />
                                    <span>{waStatus}</span>
                                </p>
                            </div>

                            {isOpenStatus && (() => {
                                const hasPendingPaymentAction = appt.paymentStatus === 'pending' && Number(appt.price ?? 0) > 0;
                                return (
                                <div className="flex flex-wrap gap-2">
                                    <button
                                        type="button"
                                        disabled={resendingEmail}
                                        onClick={() => void handleResendReminderEmail(appt)}
                                        className="agenda-panel-btn-outline inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-button border px-3 text-xs font-medium transition-colors hover:bg-(--bg-subtle) disabled:opacity-60"
                                    >
                                        {resendingEmail ? <IconLoader2 size={14} className="animate-spin" /> : <IconMail size={14} />}
                                        {resendingEmail ? 'Enviando...' : hasPendingPaymentAction ? 'Enviar cobro por correo' : 'Reenviar por correo'}
                                    </button>
                                    <a
                                        href={reminderWaUrl}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="agenda-panel-btn-outline inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-button border px-3 text-xs font-medium transition-colors hover:bg-(--bg-subtle)"
                                    >
                                        <IconBrandWhatsapp size={14} style={{ color: 'var(--brand-whatsapp)' }} />
                                        {hasPendingPaymentAction ? 'Enviar cobro por WhatsApp' : 'Reenviar por WhatsApp'}
                                    </a>
                                </div>
                                );
                            })()}

                            {resendEmailPromptOpen && isOpenStatus && (
                                <div className="flex flex-col gap-2 rounded-xl border p-3" style={{ borderColor: 'var(--border)', background: 'var(--bg-subtle)' }}>
                                    <p className="text-xs font-medium agenda-panel-fg">
                                        Ingresa el correo del {vocab.client} para enviarle el recordatorio gratis:
                                    </p>
                                    <div className="flex flex-col gap-2 sm:flex-row">
                                        <input
                                            type="email"
                                            value={resendEmailInput}
                                            onChange={(e) => setResendEmailInput(e.target.value)}
                                            placeholder="correo@ejemplo.com"
                                            className="field-input flex-1"
                                            autoComplete="off"
                                        />
                                        <button
                                            type="button"
                                            disabled={resendingEmail || !resendEmailInput.trim()}
                                            onClick={() => void handleResendReminderEmail(appt, resendEmailInput)}
                                            className="agenda-panel-btn-accent inline-flex h-10 items-center justify-center gap-1.5 rounded-button px-3.5 text-xs font-semibold disabled:opacity-60"
                                        >
                                            {resendingEmail && <IconLoader2 size={13} className="animate-spin" />}
                                            Enviar
                                        </button>
                                    </div>
                                </div>
                            )}

                            {resendFeedback && (
                                <div
                                    role={resendFeedback.kind === 'error' ? 'alert' : 'status'}
                                    className="rounded-xl border px-3 py-2 text-xs"
                                    style={resendFeedback.kind === 'error'
                                        ? { borderColor: 'var(--color-error-border)', background: 'var(--color-error-bg)', color: 'var(--color-error)' }
                                        : { borderColor: 'var(--border)', background: 'var(--bg-subtle)', color: 'var(--accent-ink)' }}
                                >
                                    {resendFeedback.text}
                                </div>
                            )}
                        </div>

                        {/* Nota de sesión */}
                        <div>
                            <div className="mb-2 flex items-center justify-between">
                                <p className="flex items-center gap-1.5 text-xs font-semibold agenda-panel-fg">
                                    <IconNotes size={13} /> Nota de sesión
                                </p>
                                <div className="flex items-center gap-1.5">
                                <button
                                    type="button"
                                    onClick={() => setSessionDocOpen(true)}
                                    title="Generar indicaciones o certificado PDF"
                                    className="inline-flex items-center gap-1 border px-2.5 transition-colors hover:bg-(--bg-subtle) agenda-panel-btn-outline justify-center h-9 rounded-button text-xs font-medium"
                                    style={{ borderColor: 'var(--border)', color: 'var(--fg-secondary)' }}
                                >
                                    <IconFileText size={13} />
                                    PDF
                                </button>
                                <NoteTemplatePicker
                                    value={noteContent}
                                    onApply={(next) => { setNoteContent(next); setNoteSaved(false); }}
                                    disabled={noteLoading || noteSaving}
                                />
                                <button
                                    onClick={() => void handleSaveNote()}
                                    disabled={noteSaving || noteLoading || noteContent === noteOriginal}
                                    className="inline-flex items-center gap-1 border px-2.5 transition-colors hover:bg-(--bg-subtle) disabled:opacity-60 agenda-panel-btn-outline justify-center h-9 rounded-button text-sm font-medium"
                                    style={{ borderColor: 'var(--border)', color: noteSaved ? 'var(--accent-ink)' : 'var(--fg-secondary)' }}
                                >
                                    {noteSaving ? <IconLoader2 size={11} className="animate-spin" /> : noteSaved ? <IconCheck size={11} /> : null}
                                    {noteSaved ? 'Guardado' : 'Guardar'}
                                </button>
                                </div>
                            </div>
                            {noteLoading ? (
                                <div className="flex items-center gap-1.5 py-2 text-xs">
                                    <IconLoader2 size={12} className="animate-spin" /> Cargando...
                                </div>
                            ) : (
                                <textarea
                                    value={noteContent}
                                    onChange={(e) => setNoteContent(e.target.value)}
                                    rows={Math.min(14, Math.max(3, noteContent.split('\n').length + 1))}
                                    placeholder="Observaciones clínicas, evolución, temas tratados..."
                                    className="field-input resize-none"
                                />
                            )}
                            {previousNotes.length > 0 && (
                                <div className="mt-2.5 rounded-xl border" style={{ borderColor: 'var(--border)' }}>
                                    <button
                                        type="button"
                                        onClick={() => setShowPreviousNotes((open) => !open)}
                                        aria-expanded={showPreviousNotes}
                                        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs font-medium transition-colors hover:bg-(--bg-subtle)"
                                    >
                                        <span>Sesiones anteriores ({previousNotes.length})</span>
                                        <IconChevronDown size={14} className={`shrink-0 transition-transform ${showPreviousNotes ? 'rotate-180' : ''}`} aria-hidden />
                                    </button>
                                    {showPreviousNotes && (
                                        <div className="flex flex-col gap-2 border-t p-2.5" style={{ borderColor: 'var(--border)' }}>
                                            {previousNotes.map((prev) => (
                                                <div key={prev.appointmentId} className="rounded-lg p-2.5" style={{ background: 'var(--bg-subtle)' }}>
                                                    <p className="mb-1 text-[11px] font-semibold capitalize" style={{ color: 'var(--fg-muted)' }}>
                                                        {new Date(prev.startsAt).toLocaleDateString('es-CL', {
                                                            weekday: 'short',
                                                            day: 'numeric',
                                                            month: 'short',
                                                            year: 'numeric',
                                                            timeZone: profile?.timezone ?? 'America/Santiago',
                                                        })}
                                                    </p>
                                                    <p className="whitespace-pre-wrap text-xs" style={{ color: 'var(--fg)' }}>
                                                        {prev.content}
                                                    </p>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>

                        {/* Inline error from optimistic revert */}
                        {statusError && (
                            <div
                                role="alert"
                                className="rounded-xl border px-3 py-2 text-xs"
                                style={{ borderColor: 'var(--color-error-border)', background: 'var(--color-error-bg)', color: 'var(--color-error)' }}
                            >
                                {statusError}
                            </div>
                        )}

                        {confirmCancelId === appt.id && !appt.seriesId && (
                            <div className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs" style={{ background: 'var(--color-error-bg)', border: '1px solid var(--color-error-border)' }}>
                                <span className="flex-1">¿Cancelar esta cita?</span>
                                <button
                                    onClick={() => { setConfirmCancelId(null); void handleStatusChange(appt, 'cancelled'); }}
                                    disabled={savingStatus === 'cancelled'}
                                    className="rounded-button px-2.5 py-1 text-xs font-semibold transition-opacity hover:opacity-90"
                                    style={{ background: 'var(--color-error-solid)', color: '#fff' }}
                                >
                                    {savingStatus === 'cancelled' ? <IconLoader2 size={11} className="animate-spin" /> : 'Sí, cancelar'}
                                </button>
                                <button
                                    onClick={() => setConfirmCancelId(null)}
                                    className="agenda-panel-btn-outline border px-2.5 transition-colors inline-flex items-center justify-center h-9 rounded-button text-sm font-medium"
                                >
                                    No
                                </button>
                            </div>
                        )}

                        {confirmCancelId === appt.id && appt.seriesId && (
                            <div className="flex flex-col gap-2 rounded-xl px-3 py-3 text-xs" style={{ background: 'var(--color-error-bg)', border: '1px solid var(--color-error-border)' }}>
                                <p>Esta cita es parte de una serie. ¿Qué quieres cancelar?</p>
                                <div className="flex flex-col gap-1.5">
                                    <button
                                        onClick={() => { void handleStatusChange(appt, 'cancelled'); }}
                                        disabled={!!savingStatus}
                                        className="w-full rounded-lg px-3 py-2 text-left text-xs font-semibold transition-colors hover:bg-red-500/10"
                                        style={{ border: '1px solid var(--border)', color: 'var(--fg)' }}
                                    >
                                        Solo esta cita
                                    </button>
                                    <button
                                        onClick={() => { void handleCancelSeries(appt, 'future'); }}
                                        disabled={!!savingStatus}
                                        className="w-full rounded-lg px-3 py-2 text-left text-xs font-semibold transition-colors hover:bg-red-500/10"
                                        style={{ border: '1px solid var(--border)', color: 'var(--fg)' }}
                                    >
                                        Esta y todas las futuras
                                    </button>
                                    <button
                                        onClick={() => { void handleCancelSeries(appt, 'all'); }}
                                        disabled={!!savingStatus}
                                        className="w-full rounded-lg px-3 py-2 text-left text-xs font-semibold transition-colors hover:bg-red-500/10"
                                        style={{ border: '1px solid var(--color-error)', color: 'var(--color-error)' }}
                                    >
                                        Toda la serie
                                    </button>
                                    <button
                                        onClick={() => setConfirmCancelId(null)}
                                        className="w-full rounded-lg px-3 py-1.5 text-center text-xs transition-colors hover:bg-(--bg-subtle)"
                                    >
                                        Volver
                                    </button>
                                </div>
                            </div>
                        )}

                        {/* NPS — share post-visit survey link (solo si completada) */}
                        {selectedAppt.status === 'completed' && (
                            <div className="flex flex-col gap-2 pt-3 border-t">
                                <div className="flex items-center gap-2">
                                    <span
                                        className="w-7 h-7 rounded-lg border flex items-center justify-center agenda-panel-btn-muted"
                                    >
                                        <IconHeart size={13} />
                                    </span>
                                    <div className="flex-1 min-w-0">
                                        <p className="text-sm font-semibold">Encuesta de satisfacción</p>
                                        <p className="text-xs">
                                            Comparte el enlace para que tu {vocab.client} responda.
                                        </p>
                                    </div>
                                </div>
                                {!npsToken ? (
                                    <button
                                        type="button"
                                        onClick={() => void handleGenerateNpsLink()}
                                        disabled={npsLoading}
                                        className="inline-flex items-center justify-center gap-2 px-3 border transition-colors hover:bg-(--bg-subtle) disabled:opacity-60 agenda-panel-btn-outline h-10 rounded-button text-sm font-medium"
                                        style={{ borderColor: 'var(--border)', color: 'var(--fg)' }}
                                    >
                                        {npsLoading ? <IconLoader2 size={13} className="animate-spin" /> : <IconHeart size={13} />}
                                        Generar enlace NPS
                                    </button>
                                ) : (
                                    <div className="flex flex-col gap-2">
                                        <div
                                            className="px-3 py-2 rounded-xl border text-xs break-all font-mono"
                                            style={{ borderColor: 'var(--border)', background: 'var(--bg-subtle)', color: 'var(--fg-secondary)' }}
                                        >
                                            {npsShareUrl}
                                        </div>
                                        <div className="flex gap-2">
                                            <button
                                                type="button"
                                                onClick={() => void handleCopyNps()}
                                                className="flex-1 inline-flex items-center justify-center gap-2 px-3 border transition-colors hover:bg-(--bg-subtle) agenda-panel-btn-outline h-10 rounded-button text-sm font-medium"
                                                style={{ borderColor: 'var(--border)', color: 'var(--fg)' }}
                                                aria-label="Copiar enlace NPS"
                                            >
                                                {npsCopied ? <IconCheck size={13} /> : <IconCopy size={13} />}
                                                {npsCopied ? 'Copiado' : 'Copiar enlace'}
                                            </button>
                                            {(() => {
                                                const npsPhone = resolveClientWhatsAppPhone(
                                                    selectedAppt.client?.whatsapp,
                                                    selectedAppt.clientPhone ?? selectedAppt.client?.phone,
                                                );
                                                return npsPhone ? (
                                                    <WhatsAppClickButton
                                                        phone={npsPhone}
                                                        message={buildNpsSurveyWaMessage({ surveyUrl: npsShareUrl })}
                                                        iconOnly
                                                        className="w-10 h-10"
                                                        aria-label="Enviar encuesta por WhatsApp"
                                                    />
                                                ) : null;
                                            })()}
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                </Modal>
                );
            })()}

            {selectedAppt && (
                <SessionDocumentModal
                    open={sessionDocOpen}
                    onClose={() => setSessionDocOpen(false)}
                    appointment={selectedAppt}
                    profile={profile}
                    noteContent={noteContent}
                    serviceName={selectedAppt.serviceId ? (services.find((s) => s.id === selectedAppt.serviceId)?.name ?? null) : null}
                />
            )}

            {/* Edit appointment modal */}
            {showEdit && selectedAppt && (() => {
                const { date: editDate, time: editTime } = splitDateTimeParts(editForm.startsAt);
                const editTimeOptions = getTimeSlotOptions(editTime);
                return (
                    <Modal title="Editar cita" onClose={() => setShowEdit(false)}>
                        <div className="flex flex-col gap-4">
                            <div className="flex flex-col gap-3">
                                <div className="flex flex-col gap-1.5">
                                    <label className="text-xs font-medium">Fecha</label>
                                    <ModernDateInput
                                        value={editDate}
                                        onChange={(newDate) => {
                                            setEditForm((p) => ({ ...p, startsAt: mergeDateTimeParts(newDate, editTime) }));
                                        }}
                                        placeholder="Seleccionar fecha"
                                    />
                                </div>
                                <div className="grid grid-cols-2 gap-3">
                                    <div className="flex flex-col gap-1.5">
                                        <label className="text-xs font-medium">Hora</label>
                                        <ModernTimeSelect
                                            value={editTime}
                                            onChange={(newTime) => {
                                                setEditForm((p) => ({ ...p, startsAt: mergeDateTimeParts(editDate, newTime) }));
                                            }}
                                            options={editTimeOptions}
                                            placeholder="Seleccionar hora"
                                        />
                                    </div>
                                    <div className="flex flex-col gap-1.5">
                                        <label className="text-xs font-medium">Duración (min)</label>
                                        <input
                                            type="number"
                                            min={15}
                                            step={5}
                                            value={editForm.durationMinutes}
                                            onChange={(e) => setEditForm((p) => ({ ...p, durationMinutes: Number(e.target.value) }))}
                                            className="field-input"
                                        />
                                    </div>
                                </div>
                            </div>
                        <div className="grid gap-3 sm:grid-cols-2">
                            <div className="flex flex-col gap-1.5">
                                <label className="text-xs font-medium">Correo electrónico</label>
                                <input
                                    type="email"
                                    placeholder="Para avisos gratis"
                                    value={editForm.clientEmail}
                                    onChange={(e) => setEditForm((p) => ({ ...p, clientEmail: e.target.value }))}
                                    className="field-input"
                                    autoComplete="off"
                                />
                            </div>
                            <div className="flex flex-col gap-1.5">
                                <label className="text-xs font-medium">Teléfono / WhatsApp</label>
                                <input
                                    type="tel"
                                    placeholder="Opcional"
                                    value={editForm.clientPhone}
                                    onChange={(e) => setEditForm((p) => ({ ...p, clientPhone: e.target.value }))}
                                    className="field-input"
                                    autoComplete="off"
                                />
                            </div>
                        </div>
                        <div className="flex flex-col gap-1.5">
                            <label className="text-xs font-medium">Precio (CLP)</label>
                            <input
                                type="number"
                                min={0}
                                placeholder="Opcional"
                                value={editForm.price}
                                onChange={(e) => setEditForm((p) => ({ ...p, price: e.target.value }))}
                                className="field-input"
                            />
                        </div>
                        {Number(editForm.price) > 0 && selectedAppt.paymentStatus !== 'paid' && selectedAppt.paymentStatus !== 'partial' && (() => {
                            const hasMp = Boolean(profile?.acceptsMp && profile?.mpConnected);
                            const hasTransfer = Boolean(profile?.acceptsTransfer && profile?.bankTransferData);
                            const hasLink = Boolean(profile?.acceptsPaymentLink && profile?.paymentLinkUrl);
                            return (
                                <div className="flex flex-col gap-1.5">
                                    <label className="text-xs font-medium">Método de pago</label>
                                    <select
                                        value={editForm.bookingPaymentMethod}
                                        onChange={(e) => setEditForm((p) => ({ ...p, bookingPaymentMethod: e.target.value as '' | ManualPaymentMethod }))}
                                        className="field-input"
                                    >
                                        {hasMp && <option value="mp">Mercado Pago</option>}
                                        {hasTransfer && <option value="transfer">Transferencia bancaria</option>}
                                        {hasLink && <option value="link">Link de pago</option>}
                                        <option value="cash">Efectivo / en consulta</option>
                                    </select>
                                    {editForm.bookingPaymentMethod === 'mp' ? (
                                        <p className="text-xs agenda-panel-muted">
                                            Quedará pendiente de pago y al reenviar el recordatorio incluirá el enlace de Mercado Pago.
                                        </p>
                                    ) : editForm.bookingPaymentMethod === 'transfer' ? (
                                        <p className="text-xs agenda-panel-muted">
                                            Quedará pendiente de pago e incluirá tus datos de transferencia al reenviar el recordatorio.
                                        </p>
                                    ) : null}
                                </div>
                            );
                        })()}
                        <div className="flex flex-col gap-1.5">
                            <label className="text-xs font-medium">Notas internas</label>
                            <textarea
                                value={editForm.internalNotes}
                                onChange={(e) => setEditForm((p) => ({ ...p, internalNotes: e.target.value }))}
                                rows={3}
                                placeholder="Opcional"
                                className="field-input resize-none"
                            />
                        </div>
                        <div className="flex gap-3 pt-2 border-t">
                            <button
                                onClick={() => void handleSaveEdit()}
                                disabled={editSaving}
                                className="flex-1 inline-flex items-center justify-center gap-2 disabled:opacity-60 agenda-panel-btn-accent h-10 rounded-button text-sm font-medium"
                            >
                                {editSaving && <IconLoader2 size={14} className="animate-spin" />}
                                {editSaving ? 'Guardando...' : 'Guardar cambios'}
                            </button>
                            <button
                                onClick={() => setShowEdit(false)}
                                className="px-4 border transition-colors hover:bg-(--bg-subtle) agenda-panel-btn-outline inline-flex items-center justify-center h-10 rounded-button text-sm font-medium"
                            >
                                Cancelar
                            </button>
                        </div>
                    </div>
                </Modal>
                );
            })()}

            {/* Create appointment modal */}
            {showCreate && (() => {
                const { date: createDate, time: createTime } = splitDateTimeParts(form.startsAt);
                const createTimeOptions = getTimeSlotOptions(createTime);
                const createPack = activeClientPacks.find((pack) => pack.id === form.clientPackId);
                const selectedExistingClient = form.clientId ? clients.find((c) => c.id === form.clientId) : null;
                const targetTz = profile?.timezone ?? 'America/Santiago';
                const parsedCreateStart = parseDateTimeInTimezone(form.startsAt, targetTz);
                const parsedCreateEnd = Number.isNaN(parsedCreateStart.getTime())
                    ? null
                    : new Date(parsedCreateStart.getTime() + Math.max(15, Number(form.durationMinutes) || 50) * 60_000);
                const overlappingAppt = parsedCreateEnd
                    ? appointments.find((a) => {
                        if (a.status === 'cancelled') return false;
                        const aStart = new Date(a.startsAt).getTime();
                        const aEnd = new Date(a.endsAt).getTime();
                        return aStart < parsedCreateEnd.getTime() && aEnd > parsedCreateStart.getTime();
                    })
                    : null;
                const overlappingBlock = !overlappingAppt && parsedCreateEnd
                    ? blockedSlots.find((b) => {
                        const bStart = new Date(b.startsAt).getTime();
                        const bEnd = new Date(b.endsAt).getTime();
                        return bStart < parsedCreateEnd.getTime() && bEnd > parsedCreateStart.getTime();
                    })
                    : null;
                const hasMp = Boolean(profile?.acceptsMp && profile?.mpConnected);
                const hasTransfer = Boolean(profile?.acceptsTransfer && profile?.bankTransferData);
                const hasLink = Boolean(profile?.acceptsPaymentLink && profile?.paymentLinkUrl);
                const createOptionsSummary = [
                    `${form.durationMinutes} min`,
                    form.modality === 'presential' ? (form.location ? 'Presencial' : 'Presencial · sin lugar') : 'Online',
                    form.recurrenceFrequency !== 'none' ? `Se repite (${form.recurrenceCount})` : null,
                    form.internalNotes.trim() ? 'Con nota' : null,
                ].filter(Boolean).join(' · ');
                const createFooter = (
                    <div className="flex gap-3">
                        <button
                            type="button"
                            onClick={() => void handleCreate()}
                            disabled={creating}
                            className="flex-1 inline-flex items-center justify-center gap-2 disabled:opacity-60 agenda-panel-btn-accent h-10 rounded-button text-sm font-medium"
                        >
                            {creating && <IconLoader2 size={14} className="animate-spin" />}
                            {creating ? 'Guardando...' : 'Crear cita'}
                        </button>
                        <button
                            type="button"
                            onClick={() => { setShowCreate(false); setClientSearch(''); setClientDropOpen(false); }}
                            className="px-4 border transition-colors hover:bg-(--bg-subtle) agenda-panel-btn-outline inline-flex items-center justify-center h-10 rounded-button text-sm font-medium"
                        >
                            Cancelar
                        </button>
                    </div>
                );
                return (
                    <Modal
                        title="Nueva cita"
                        onClose={() => { setShowCreate(false); setClientSearch(''); setClientDropOpen(false); }}
                        footer={createFooter}
                    >
                        <div className="flex flex-col gap-4">
                        {/* Client — modo Existente / Nuevo limpio sin campos duplicados */}
                        <div className="flex flex-col gap-2">
                            <div className="flex items-center justify-between gap-2">
                                <label className="text-xs font-medium">{vocab.Client}</label>
                                {clients.length > 0 && (
                                    <div className="inline-flex rounded-lg border p-0.5 text-xs" style={{ borderColor: 'var(--border)', background: 'var(--bg-subtle)' }}>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setClientMode('existing');
                                                setClientDropOpen(false);
                                            }}
                                            className="rounded-md px-2.5 py-1 font-medium transition-colors"
                                            style={clientMode === 'existing'
                                                ? { background: 'var(--surface)', color: 'var(--fg)', boxShadow: 'var(--shadow-sm)' }
                                                : { color: 'var(--fg-muted)' }}
                                        >
                                            Existente
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                handleClientChange('');
                                                setClientMode('new');
                                                setClientDropOpen(false);
                                                if (clientSearch.trim()) {
                                                    setForm((p) => ({ ...p, clientName: clientSearch.trim() }));
                                                }
                                                setClientSearch('');
                                            }}
                                            className="rounded-md px-2.5 py-1 font-medium transition-colors"
                                            style={clientMode === 'new'
                                                ? { background: 'var(--surface)', color: 'var(--fg)', boxShadow: 'var(--shadow-sm)' }
                                                : { color: 'var(--fg-muted)' }}
                                        >
                                            + Nuevo
                                        </button>
                                    </div>
                                )}
                            </div>

                            {clientMode === 'existing' && clients.length > 0 ? (
                                <div ref={clientDropRef} className="relative flex flex-col gap-2">
                                    {selectedExistingClient ? (
                                        <div className="rounded-xl border px-3 py-2.5 flex items-center justify-between gap-2" style={{ borderColor: 'var(--border)', background: 'var(--bg-subtle)' }}>
                                            <div className="min-w-0">
                                                <p className="text-sm font-medium truncate agenda-panel-fg">
                                                    {selectedExistingClient.firstName} {selectedExistingClient.lastName ?? ''}
                                                </p>
                                                <p className="text-xs truncate agenda-panel-muted">
                                                    {[selectedExistingClient.email, selectedExistingClient.whatsapp || selectedExistingClient.phone].filter(Boolean).join(' · ') || 'Sin datos de contacto'}
                                                </p>
                                            </div>
                                            <button
                                                type="button"
                                                aria-label={`Cambiar ${vocab.client}`}
                                                onClick={() => { handleClientChange(''); setClientSearch(''); setClientDropOpen(true); }}
                                                className="shrink-0 rounded-lg p-1 text-xs hover:bg-(--surface) transition-colors"
                                            >
                                                <IconX size={14} />
                                            </button>
                                        </div>
                                    ) : (
                                        <div className="relative">
                                            <IconSearch size={13} className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                                            <input
                                                type="text"
                                                value={clientSearch}
                                                onChange={(e) => { setClientSearch(e.target.value); setClientDropOpen(true); }}
                                                onFocus={() => setClientDropOpen(true)}
                                                placeholder={`Buscar ${vocab.client} por nombre, correo o teléfono...`}
                                                className="field-input field-input-with-leading-icon"
                                                autoComplete="off"
                                            />
                                        </div>
                                    )}

                                    {clientDropOpen && !form.clientId && (
                                        <div
                                            className="absolute top-full left-0 right-0 z-50 mt-1 rounded-xl border max-h-52 overflow-y-auto"
                                            style={{ background: 'var(--surface)', borderColor: 'var(--border)', boxShadow: 'var(--shadow-md)' }}
                                        >
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    const typed = clientSearch.trim();
                                                    handleClientChange('');
                                                    setClientMode('new');
                                                    setClientDropOpen(false);
                                                    setClientSearch('');
                                                    if (typed) setForm((p) => ({ ...p, clientName: typed }));
                                                }}
                                                className="w-full text-left px-3 py-2 text-xs font-medium hover:bg-(--bg-subtle) transition-colors border-b"
                                                style={{ borderColor: 'var(--border)', color: 'var(--accent-ink)' }}
                                            >
                                                {clientSearch.trim() ? `+ Crear "${clientSearch.trim()}" como ${vocab.client} nuevo` : `+ Crear ${vocab.client} nuevo`}
                                            </button>
                                            {filteredClients.length === 0 ? (
                                                <p className="px-3 py-2 text-xs agenda-panel-muted">Sin resultados</p>
                                            ) : filteredClients.map((c) => (
                                                <button
                                                    key={c.id}
                                                    type="button"
                                                    onClick={() => { handleClientChange(c.id); setClientDropOpen(false); setClientSearch(''); }}
                                                    className="w-full text-left px-3 py-2 text-xs hover:bg-(--bg-subtle) transition-colors flex items-center justify-between gap-2"
                                                >
                                                    <span className="font-medium truncate">{c.firstName} {c.lastName ?? ''}</span>
                                                    {(c.email || c.phone) && (
                                                        <span className="truncate agenda-panel-muted">{c.email ?? c.phone}</span>
                                                    )}
                                                </button>
                                            ))}
                                        </div>
                                    )}

                                    {selectedExistingClient && (
                                        selectedExistingClient.email ? (
                                            <p className="flex items-center gap-1.5 text-xs agenda-panel-muted">
                                                <IconMail size={13} className="shrink-0" />
                                                Confirmación y recordatorios gratis a <span className="font-medium agenda-panel-fg">{selectedExistingClient.email}</span>
                                            </p>
                                        ) : (
                                            <div className="flex flex-col gap-1.5">
                                                <input
                                                    type="email"
                                                    placeholder="Correo electrónico (para aviso gratis)"
                                                    value={form.clientEmail}
                                                    onChange={(e) => setForm((p) => ({ ...p, clientEmail: e.target.value }))}
                                                    className="field-input"
                                                    autoComplete="off"
                                                />
                                                <p className="text-xs agenda-panel-muted">
                                                    Este {vocab.client} no tiene correo guardado. Agrégalo para enviarle confirmación y recordatorios gratis.
                                                </p>
                                            </div>
                                        )
                                    )}
                                </div>
                            ) : (
                                <div className="grid gap-2 sm:grid-cols-2">
                                    <input
                                        type="text"
                                        placeholder={`Nombre del ${vocab.client} *`}
                                        value={form.clientName}
                                        onChange={(e) => setForm((p) => ({ ...p, clientName: e.target.value }))}
                                        className="field-input sm:col-span-2"
                                        autoComplete="off"
                                    />
                                    <input
                                        type="email"
                                        placeholder="Correo electrónico (aviso gratis)"
                                        value={form.clientEmail}
                                        onChange={(e) => setForm((p) => ({ ...p, clientEmail: e.target.value }))}
                                        className="field-input"
                                        autoComplete="off"
                                    />
                                    <input
                                        type="tel"
                                        placeholder="Teléfono / WhatsApp (opcional)"
                                        value={form.clientPhone}
                                        onChange={(e) => setForm((p) => ({ ...p, clientPhone: e.target.value }))}
                                        className="field-input"
                                        autoComplete="off"
                                    />
                                    <p className="text-xs agenda-panel-muted sm:col-span-2">
                                        {form.clientEmail.trim()
                                            ? 'Le enviaremos confirmación y recordatorios gratis a este correo. Creamos su ficha automáticamente.'
                                            : 'Agrega su correo para enviarle confirmación y recordatorios gratis (opcional: suma teléfono/WhatsApp).'}
                                    </p>
                                </div>
                            )}
                            {Boolean(form.clientPhone.trim() || selectedExistingClient?.whatsapp || selectedExistingClient?.phone) && profile?.whatsappRemindersEnabled !== false && (() => {
                                const hasWaCredits = (profile?.whatsappQuota?.remaining ?? 0) > 0;
                                return (
                                    <label className="flex items-start gap-2 rounded-xl border px-3 py-2 text-xs cursor-pointer" style={{ borderColor: 'var(--border)', background: 'var(--bg-subtle)' }}>
                                        <input
                                            type="checkbox"
                                            checked={hasWaCredits ? form.whatsappReminderOptIn : false}
                                            disabled={!hasWaCredits}
                                            onChange={(e) => setForm((p) => ({ ...p, whatsappReminderOptIn: e.target.checked }))}
                                            className="mt-0.5 rounded"
                                        />
                                        <span className="leading-snug agenda-panel-fg">
                                            Enviar recordatorio automático por WhatsApp 24 h antes
                                            {!hasWaCredits && (
                                                <span className="block agenda-panel-muted">Sin créditos de WhatsApp disponibles este mes.</span>
                                            )}
                                        </span>
                                    </label>
                                );
                            })()}
                        </div>

                        {/* Service */}
                        {bookableServices.length > 0 && (
                            <div className="flex flex-col gap-1.5">
                                <label className="text-xs font-medium">Servicio</label>
                                <select value={form.serviceId} onChange={(e) => handleServiceChange(e.target.value)} className="field-input">
                                    <option value="">— Sin servicio —</option>
                                    {bookableServices.map((s) => (
                                        <option key={s.id} value={s.id}>{s.name} ({s.durationMinutes} min)</option>
                                    ))}
                                </select>
                            </div>
                        )}

                        {/* Fecha y hora */}
                        <div className="flex flex-col gap-2">
                            <div className="grid grid-cols-2 gap-3">
                                <div className="flex flex-col gap-1.5">
                                    <label className="text-xs font-medium">Fecha</label>
                                    <ModernDateInput
                                        value={createDate}
                                        onChange={(newDate) => {
                                            setForm((p) => ({ ...p, startsAt: mergeDateTimeParts(newDate, createTime) }));
                                        }}
                                        placeholder="Seleccionar fecha"
                                    />
                                </div>
                                <div className="flex flex-col gap-1.5">
                                    <label className="text-xs font-medium">Hora</label>
                                    <ModernTimeSelect
                                        value={createTime}
                                        onChange={(newTime) => {
                                            setForm((p) => ({ ...p, startsAt: mergeDateTimeParts(createDate, newTime) }));
                                        }}
                                        options={createTimeOptions}
                                        placeholder="Seleccionar hora"
                                    />
                                </div>
                            </div>
                            {(overlappingAppt || overlappingBlock) && (
                                <p className="rounded-xl border px-3 py-2 text-xs" style={{ borderColor: 'var(--color-warning, #d97706)', background: 'color-mix(in srgb, var(--color-warning, #d97706) 10%, transparent)', color: 'var(--fg)' }}>
                                    {overlappingAppt
                                        ? `Aviso: ya tienes una cita con ${overlappingAppt.clientName || vocab.client} en este horario. Puedes agendar igual si es sobrecupo.`
                                        : 'Aviso: tienes un bloqueo en este horario. Puedes agendar igual si lo necesitas.'}
                                </p>
                            )}
                            {Boolean(form.clientPhone.trim() || selectedExistingClient?.whatsapp || selectedExistingClient?.phone) && profile?.whatsappRemindersEnabled !== false && (() => {
                                const hasWaCredits = (profile?.whatsappQuota?.remaining ?? 0) > 0;
                                return (
                                    <label className="flex items-start gap-2 rounded-xl border px-3 py-2 text-xs cursor-pointer" style={{ borderColor: 'var(--border)', background: 'var(--bg-subtle)' }}>
                                        <input
                                            type="checkbox"
                                            checked={hasWaCredits ? form.whatsappReminderOptIn : false}
                                            disabled={!hasWaCredits}
                                            onChange={(e) => setForm((p) => ({ ...p, whatsappReminderOptIn: e.target.checked }))}
                                            className="mt-0.5 rounded"
                                        />
                                        <span className="leading-snug agenda-panel-fg">
                                            Enviar recordatorio automático por WhatsApp 24 h antes
                                            {!hasWaCredits && (
                                                <span className="block agenda-panel-muted">Sin créditos de WhatsApp disponibles este mes.</span>
                                            )}
                                        </span>
                                    </label>
                                );
                            })()}
                        </div>

                        {/* Bono activo del paciente (visible directo para evitar cobrar por error) */}
                        {form.clientId && activeClientPacks.length > 0 && (
                            <div className="flex flex-col gap-1.5 rounded-xl border p-3" style={{ borderColor: 'var(--border)', background: 'var(--bg-subtle)' }}>
                                <label className="text-xs font-medium">Usar bono del {vocab.client}</label>
                                <select
                                    value={form.clientPackId}
                                    onChange={(e) => setForm((p) => ({ ...p, clientPackId: e.target.value }))}
                                    className="field-input"
                                >
                                    <option value="">No usar bono</option>
                                    {activeClientPacks.map((cp) => {
                                        const remaining = cp.sessionsTotal - cp.sessionsUsed;
                                        return (
                                            <option key={cp.id} value={cp.id}>
                                                {cp.name} — {remaining} sesión(es) disponibles
                                            </option>
                                        );
                                    })}
                                </select>
                                {form.clientPackId && (
                                    <p className="text-xs agenda-panel-muted">
                                        Se descontará una sesión del bono{form.recurrenceFrequency !== 'none' ? ` por cada cita de la serie (${form.recurrenceCount} en total)` : ''}. No se cobrará precio.
                                    </p>
                                )}
                            </div>
                        )}

                        {/* Precio + Método de pago (cuando no usa bono) */}
                        {!form.clientPackId && (
                            <div className="flex flex-col gap-1.5">
                                <div className="grid gap-3 sm:grid-cols-2">
                                    <div className="flex flex-col gap-1.5">
                                        <label className="text-xs font-medium">Precio (CLP)</label>
                                        <input
                                            type="number"
                                            min={0}
                                            placeholder="Ej: 35000"
                                            value={form.price}
                                            onChange={(e) => setForm((p) => ({ ...p, price: e.target.value }))}
                                            className="field-input"
                                        />
                                    </div>
                                    {Number(form.price) > 0 && (
                                        <div className="flex flex-col gap-1.5">
                                            <label className="text-xs font-medium">Método de pago</label>
                                            <select
                                                value={form.bookingPaymentMethod}
                                                onChange={(e) => setForm((p) => ({ ...p, bookingPaymentMethod: e.target.value as ManualPaymentMethod }))}
                                                className="field-input"
                                            >
                                                {hasMp && <option value="mp">Mercado Pago</option>}
                                                {hasTransfer && <option value="transfer">Transferencia bancaria</option>}
                                                {hasLink && <option value="link">Link de pago</option>}
                                                <option value="cash">Efectivo / en consulta</option>
                                            </select>
                                        </div>
                                    )}
                                </div>
                                {Number(form.price) > 0 && (
                                    form.bookingPaymentMethod === 'mp' ? (
                                        <p className="text-xs agenda-panel-muted">
                                            Generaremos el botón de pago de Mercado Pago en el correo de la cita y quedará pendiente en Cobros.
                                        </p>
                                    ) : form.bookingPaymentMethod === 'transfer' ? (
                                        <p className="text-xs agenda-panel-muted">
                                            Enviaremos tus datos de transferencia en el correo de la cita y quedará pendiente en Cobros.
                                        </p>
                                    ) : form.bookingPaymentMethod === 'link' ? (
                                        <p className="text-xs agenda-panel-muted">
                                            Enviaremos tu link de pago en el correo de la cita y quedará pendiente en Cobros.
                                        </p>
                                    ) : !hasTransfer && !hasMp ? (
                                        <p className="text-xs agenda-panel-muted">
                                            ¿Quieres cobrar por transferencia o Mercado Pago?{' '}
                                            <Link href="/panel/cobros/como-te-pagan" className="underline">
                                                Configúralo en Cómo te pagan
                                            </Link>.
                                        </p>
                                    ) : null
                                )}
                            </div>
                        )}

                        {/* Más opciones: duración, modalidad, ubicación, repetición y notas internas */}
                        <div className="rounded-xl border" style={{ borderColor: 'var(--border)' }}>
                            <button
                                type="button"
                                onClick={() => setShowMoreOptions((open) => !open)}
                                aria-expanded={showMoreOptions}
                                className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-(--bg-subtle)"
                            >
                                <span className="text-sm font-medium">Más opciones</span>
                                <span className="flex min-w-0 items-center gap-2">
                                    <span className="truncate text-xs agenda-panel-muted">{createOptionsSummary}</span>
                                    <IconChevronDown size={15} className={`shrink-0 transition-transform ${showMoreOptions ? 'rotate-180' : ''}`} aria-hidden />
                                </span>
                            </button>
                            {showMoreOptions && (
                        <div className="flex flex-col gap-4 border-t p-3" style={{ borderColor: 'var(--border)' }}>
                        <div className="flex flex-col gap-1.5">
                            <label className="text-xs font-medium">Duración (min)</label>
                            <input
                                type="number"
                                min={15}
                                step={5}
                                value={form.durationMinutes}
                                onChange={(e) => setForm((p) => ({ ...p, durationMinutes: Number(e.target.value) }))}
                                className="field-input"
                            />
                        </div>

                        {/* Modality */}
                        {(() => {
                            const selectedService = bookableServices.find((s) => s.id === form.serviceId);
                            const modalityOptions = appointmentModalityOptions(selectedService);
                            if (modalityOptions.length <= 1) return null;
                            return (
                        <div className="flex flex-col gap-1.5">
                            <label className="text-xs font-medium">Modalidad</label>
                            <div className="flex gap-2">
                                {modalityOptions.map((m) => (
                                    <button
                                        key={m}
                                        type="button"
                                        onClick={() => setForm((p) => ({
                                            ...p,
                                            modality: m,
                                            location: m === 'presential' ? (p.location || defaultPresentialLocation(locations)) : '',
                                        }))}
                                        className="flex-1 py-2 rounded-xl border text-sm transition-colors"
                                        style={{
                                            borderColor: form.modality === m ? 'var(--signal)' : 'var(--border)',
                                            background: form.modality === m ? 'color-mix(in srgb, var(--signal) 14%, var(--surface))' : 'transparent',
                                            color: form.modality === m ? 'var(--accent-ink)' : 'var(--fg-secondary)',
                                            fontWeight: form.modality === m ? 600 : 400,
                                        }}
                                    >
                                        {m === 'online' ? 'Online' : 'Presencial'}
                                    </button>
                                ))}
                            </div>
                        </div>
                            );
                        })()}

                        {createDayModality && form.modality !== createDayModality ? (
                            <p className="text-xs text-fg-muted">
                                Según tu horario, ese día atiendes solo {createDayModality === 'online' ? 'online' : 'presencial'}. Puedes agendar igual si lo acordaron.
                            </p>
                        ) : null}

                        {/* Location (presential only) */}
                        {form.modality === 'presential' && (
                            <div className="flex flex-col gap-1.5">
                                <label className="text-xs font-medium">Ubicación</label>
                                {locations.filter((l) => l.isActive).length > 0 ? (
                                    <select
                                        value={form.location}
                                        onChange={(e) => setForm((p) => ({ ...p, location: e.target.value }))}
                                        className="field-input"
                                    >
                                        <option value="">— Sin especificar —</option>
                                        {locations.filter((l) => l.isActive).map((l) => (
                                            <option key={l.id} value={l.addressLine || l.name}>
                                                {l.name}{l.addressLine ? ` — ${l.addressLine}` : ''}
                                            </option>
                                        ))}
                                    </select>
                                ) : (
                                    <input
                                        type="text"
                                        placeholder="Dirección o nombre del lugar"
                                        value={form.location}
                                        onChange={(e) => setForm((p) => ({ ...p, location: e.target.value }))}
                                        className="field-input"
                                    />
                                )}
                            </div>
                        )}

                        {/* Recurrence */}
                        <div className="flex flex-col gap-1.5">
                            <label className="text-xs font-medium">¿Se repite?</label>
                            <div className="flex items-center gap-2 flex-wrap">
                                <select
                                    value={form.recurrenceFrequency}
                                    onChange={(e) => setForm((p) => ({ ...p, recurrenceFrequency: e.target.value as typeof p.recurrenceFrequency, recurrenceCount: e.target.value === 'none' ? 1 : Math.max(2, p.recurrenceCount) }))}
                                    className="field-input"
                                >
                                    <option value="none">No se repite</option>
                                    <option value="weekly">Cada semana</option>
                                    <option value="biweekly">Cada dos semanas</option>
                                    <option value="monthly">Cada mes</option>
                                </select>
                                {form.recurrenceFrequency !== 'none' && (
                                    <>
                                        <input
                                            type="number"
                                            min={2}
                                            max={52}
                                            value={form.recurrenceCount}
                                            onChange={(e) => {
                                                const v = Math.max(2, Math.min(52, Number(e.target.value) || 2));
                                                setForm((p) => ({ ...p, recurrenceCount: v }));
                                            }}
                                            className="field-input w-16 text-center"
                                        />
                                        <span className="text-xs whitespace-nowrap">
                                            sesiones en total
                                        </span>
                                    </>
                                )}
                            </div>
                        </div>

                        {/* Notas internas */}
                        <div className="flex flex-col gap-1.5">
                            <label className="text-xs font-medium">Notas internas</label>
                            <textarea
                                value={form.internalNotes}
                                onChange={(e) => setForm((p) => ({ ...p, internalNotes: e.target.value }))}
                                rows={2}
                                placeholder="Solo visibles para ti (opcional)"
                                className="field-input resize-none"
                            />
                        </div>

                        </div>
                            )}
                            {Boolean(form.clientPhone.trim() || selectedExistingClient?.whatsapp || selectedExistingClient?.phone) && profile?.whatsappRemindersEnabled !== false && (() => {
                                const hasWaCredits = (profile?.whatsappQuota?.remaining ?? 0) > 0;
                                return (
                                    <label className="flex items-start gap-2 rounded-xl border px-3 py-2 text-xs cursor-pointer" style={{ borderColor: 'var(--border)', background: 'var(--bg-subtle)' }}>
                                        <input
                                            type="checkbox"
                                            checked={hasWaCredits ? form.whatsappReminderOptIn : false}
                                            disabled={!hasWaCredits}
                                            onChange={(e) => setForm((p) => ({ ...p, whatsappReminderOptIn: e.target.checked }))}
                                            className="mt-0.5 rounded"
                                        />
                                        <span className="leading-snug agenda-panel-fg">
                                            Enviar recordatorio automático por WhatsApp 24 h antes
                                            {!hasWaCredits && (
                                                <span className="block agenda-panel-muted">Sin créditos de WhatsApp disponibles este mes.</span>
                                            )}
                                        </span>
                                    </label>
                                );
                            })()}
                        </div>

                        {createError && (
                            <p className="text-sm" style={{ color: 'var(--color-error)' }}>{createError}</p>
                        )}
                    </div>
                </Modal>
                );
            })()}

            {/* Menú al tocar un espacio vacío */}
            {slotMenuAt && (
                <Modal title={formatSlotMenuTitle(slotMenuAt, slotMenuHasTime)} onClose={() => setSlotMenuAt(null)}>
                    <div className="grid gap-2">
                        <button
                            type="button"
                            onClick={() => { const at = slotMenuAt; setSlotMenuAt(null); handleCreateOpen(at); }}
                            className="agenda-panel-btn-outline flex items-center gap-3 rounded-xl border p-3 text-left transition-colors hover:bg-(--bg-subtle)"
                        >
                            <span className="agenda-panel-btn-accent flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"><IconPlus size={18} aria-hidden /></span>
                            <span>
                                <span className="block text-sm font-semibold">Nueva cita</span>
                                <span className="block text-xs agenda-panel-muted">Agenda a un {vocab.client} en este horario.</span>
                            </span>
                        </button>
                        <button
                            type="button"
                            onClick={() => { const at = slotMenuAt; setSlotMenuAt(null); setBlockAt(at); }}
                            className="agenda-panel-btn-outline flex items-center gap-3 rounded-xl border p-3 text-left transition-colors hover:bg-(--bg-subtle)"
                        >
                            <span className="agenda-calendar-block flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"><IconBan size={18} aria-hidden /></span>
                            <span>
                                <span className="block text-sm font-semibold">Bloquear horario</span>
                                <span className="block text-xs agenda-panel-muted">Nadie podrá reservar online en ese rango.</span>
                            </span>
                        </button>
                    </div>
                </Modal>
            )}

            {waitlistOpen && (
                <AgendaWaitlistModal
                    entries={waitlist}
                    onEntriesChange={setWaitlist}
                    clients={clients}
                    services={bookableServices}
                    vocab={vocab}
                    freedSlot={waitlistSlot}
                    onSchedule={scheduleFromWaitlist}
                    onClose={() => setWaitlistOpen(false)}
                />
            )}

            {blockAt && (
                <AgendaBlockSlotModal
                    start={blockAt}
                    onClose={() => setBlockAt(null)}
                    onCreated={(slot) => {
                        setBlockAt(null);
                        setBlockedSlots((prev) => [...prev, slot].sort((x, y) => x.startsAt.localeCompare(y.startsAt)));
                    }}
                />
            )}

            {selectedBlock && (() => {
                const startKey = tzDateKey(selectedBlock.startsAt);
                const range = blocksForDay(startKey)[0];
                const dayLabelText = fmtDateTz(selectedBlock.startsAt, activeTz);
                return (
                    <Modal title="Horario bloqueado" onClose={() => setSelectedBlock(null)}>
                        <div className="flex flex-col gap-3">
                            <p className="text-sm">
                                <span className="font-semibold">{dayLabelText.charAt(0).toUpperCase() + dayLabelText.slice(1)}</span>
                                {range ? <> · {blockRangeLabel(range.startMin, range.endMin)}</> : null}
                            </p>
                            {selectedBlock.reason ? <p className="text-sm agenda-panel-muted">{selectedBlock.reason}</p> : null}
                            {blockDeleteError ? <p role="alert" className="text-sm" style={{ color: 'var(--color-error)' }}>{blockDeleteError}</p> : null}
                            <div className="flex gap-3 border-t pt-3">
                                <button
                                    type="button"
                                    onClick={handleRemoveBlock}
                                    className="agenda-panel-btn-accent inline-flex flex-1 items-center justify-center gap-2 disabled:opacity-60 h-10 rounded-button text-sm font-medium"
                                >
                                    <IconX size={14} aria-hidden /> Quitar bloqueo
                                </button>
                                <button type="button" onClick={() => setSelectedBlock(null)} className="agenda-panel-btn-outline border px-4 transition-colors hover:bg-(--bg-subtle) inline-flex items-center justify-center h-10 rounded-button text-sm font-medium">
                                    Cerrar
                                </button>
                            </div>
                        </div>
                    </Modal>
                );
            })()}

        </div>
    );
}

function formatSlotMenuTitle(date: Date, withTime: boolean): string {
    const day = date.toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long' });
    const time = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
    const label = `${day.charAt(0).toUpperCase()}${day.slice(1)}`;
    return withTime ? `${label} · ${time}` : label;
}

// ── Sub-components ────────────────────────────────────────────────────────────

function Modal({ title, children, onClose, footer }: { title: string; children: React.ReactNode; onClose: () => void; footer?: React.ReactNode }) {
    return (
        <AgendaScrollModal title={title} onClose={onClose} size="md" footer={footer}>
            {children}
        </AgendaScrollModal>
    );
}

