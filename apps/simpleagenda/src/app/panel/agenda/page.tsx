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
    IconUser,
    IconClock,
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
    IconUsersGroup,
} from '@tabler/icons-react';
import {
    fetchAgendaAppointments,
    createAgendaAppointment,
    patchAppointmentStatus,
    cancelAppointmentSeries,
    markAppointmentPaid,
    updateAgendaAppointment,
    fetchAgendaServices,
    fetchAgendaClients,
    fetchAgendaLocations,
    fetchAgendaNote,
    saveAgendaNote,
    fetchAgendaProfile,
    createNpsTokenForAppointment,
    fetchClientPacks,
    type AgendaAppointment,
    type AgendaService,
    type AgendaClient,
    type AgendaLocation,
    type AgendaProfile,
    type AgendaClientPack,
} from '@/lib/agenda-api';
import { fmtDateShort as formatDate, fmtTime as formatTime, fmtDateTz } from '@/lib/format';
import { useAgendaVocab } from '@/components/panel/agenda-vocab-context';
import { AgendaScrollModal } from '@/components/panel/agenda-scroll-modal';
import { ContextMessagesLink } from '@simple/ui/panel';
import { ModernDateInput, ModernTimeSelect, buildTimeSlotOptions } from '@simple/ui';
import { resolveBookingModality, parseDateTimeInTimezone } from '@simple/utils';
import { WhatsAppClickButton } from '@/components/whatsapp-click-button';
import { AgendaSetupTip } from '@/components/panel/agenda-setup-tip';
import { ReservationTicket } from '@/components/agenda/reservation-ticket';
import {
    buildAppointmentCancellationWaMessage,
    buildAppointmentConfirmationWaMessage,
    buildAppointmentReminderWaMessage,
    buildNpsSurveyWaMessage,
    formatAppointmentWhenLabel,
    resolveClientWhatsAppPhone,
} from '@/lib/whatsapp-click';

// ── Helpers ──────────────────────────────────────────────────────────────────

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

    // Edit appointment
    const [showEdit, setShowEdit] = useState(false);
    const [editForm, setEditForm] = useState({ startsAt: '', durationMinutes: 60, price: '', internalNotes: '' });
    const [editSaving, setEditSaving] = useState(false);

    // Cancel confirmation
    const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);

    // NPS share link (per appointment, lazy)
    const [npsToken, setNpsToken] = useState<string | null>(null);
    const [npsLoading, setNpsLoading] = useState(false);
    const [npsCopied, setNpsCopied] = useState(false);

    useEffect(() => {
        setNpsToken(null);
        setNpsCopied(false);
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

    // Create form
    const [form, setForm] = useState({
        clientId: '',
        clientName: '',
        clientEmail: '',
        serviceId: '',
        startsAt: isoDateInput(new Date()),
        durationMinutes: 50,
        modality: 'online',
        location: '',
        price: '',
        internalNotes: '',
        recurrenceFrequency: 'none' as 'none' | 'weekly' | 'biweekly' | 'monthly',
        recurrenceCount: 1,
        clientPackId: '',
    });
    const [activeClientPacks, setActiveClientPacks] = useState<AgendaClientPack[]>([]);
    const [creating, setCreating] = useState(false);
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
            const [appts, svcs] = await Promise.all([
                fetchAgendaAppointments(from, to),
                fetchAgendaServices(),
            ]);
            setAppointments(appts);
            setServices(svcs);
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
    useEffect(() => {
        if (searchParams.get('nueva') === '1' && !loading) {
            handleCreateOpen();
            router.replace('/panel/agenda');
        }
    }, [loading, searchParams]);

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
    const byDay: AppointmentsByDay = {};
    for (const appt of visibleAppointments) {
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
        return services.filter((s) => {
            if (s.kind !== 'group_event' || !s.startsAt || s.sessionStatus === 'cancelled') return false;
            const t = new Date(s.startsAt).getTime();
            return t >= fromMs && t <= toMs;
        });
    }, [services, view, weekStart, monthDate, dayDate]);

    const groupByDay: Record<string, AgendaService[]> = {};
    for (const gs of groupEventsInView) {
        if (!gs.startsAt) continue;
        const key = tzDateKey(gs.startsAt);
        if (!groupByDay[key]) groupByDay[key] = [];
        groupByDay[key].push(gs);
    }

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
        const defaultService = bookableServices[0];
        setForm({
            clientId: '',
            clientName: '',
            clientEmail: '',
            serviceId: defaultService?.id ?? '',
            startsAt: date ? isoDateInput(date) : isoDateInput(new Date()),
            durationMinutes: defaultService?.durationMinutes ?? 50,
            modality: defaultAppointmentModality(defaultService),
            location: '',
            price: defaultService?.price ?? '',
            internalNotes: '',
            recurrenceFrequency: 'none',
            recurrenceCount: 1,
            clientPackId: '',
        });
        setActiveClientPacks([]);
        setClientSearch('');
        setClientDropOpen(false);
        setShowCreate(true);
    };

    const handleServiceChange = (serviceId: string) => {
        const svc = bookableServices.find((s) => s.id === serviceId);
        setForm((prev) => ({
            ...prev,
            serviceId,
            durationMinutes: svc?.durationMinutes ?? prev.durationMinutes,
            price: svc?.price ?? prev.price,
            modality: defaultAppointmentModality(svc),
            location: svc && !svc.isPresential ? '' : prev.location,
        }));
    };

    const handleClientChange = (clientId: string) => {
        const client = clients.find((c) => c.id === clientId);
        setForm((prev) => ({
            ...prev,
            clientId,
            clientName: client ? `${client.firstName} ${client.lastName ?? ''}`.trim() : prev.clientName,
            clientEmail: client?.email ?? prev.clientEmail,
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
        if (!Number.isFinite(form.durationMinutes) || form.durationMinutes < 5) {
            setCreateError('La duración debe ser de al menos 5 minutos.');
            return;
        }
        setCreating(true);
        try {
            const { recurrenceFrequency, recurrenceCount, startsAt, ...restForm } = form;
            const recurring = recurrenceFrequency !== 'none';
            const targetTz = profile?.timezone ?? 'America/Santiago';
            const parsedStartsAt = parseDateTimeInTimezone(startsAt, targetTz);
            const startsAtIso = Number.isNaN(parsedStartsAt.getTime()) ? startsAt : parsedStartsAt.toISOString();
            const result = await createAgendaAppointment({
                ...restForm,
                startsAt: startsAtIso,
                clientId: form.clientId || null,
                clientName: form.clientName || null,
                clientEmail: form.clientEmail || null,
                serviceId: form.serviceId || null,
                location: form.modality === 'presential' ? (form.location || null) : null,
                price: form.clientPackId ? null : (form.price || null),
                recurrenceFrequency: recurring ? recurrenceFrequency : undefined,
                recurrenceCount: recurring ? Math.max(2, Math.min(52, recurrenceCount)) : undefined,
                clientPackId: form.clientPackId || null,
            });
            if (!result.ok) { setCreateError(result.error ?? 'Error al crear la cita.'); return; }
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
        setStatusError(null);
        setConfirmCancelId(null);
        setNoteLoading(true);
        try {
            const note = await fetchAgendaNote(appt.id);
            const content = note?.content ?? '';
            setNoteContent(content);
            setNoteOriginal(content);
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
        });
        setShowEdit(true);
    };

    const handleSaveEdit = async () => {
        if (!selectedAppt) return;
        if (!Number.isFinite(editForm.durationMinutes) || editForm.durationMinutes < 5) {
            setStatusError('La duración debe ser de al menos 5 minutos.');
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
            } as Partial<AgendaAppointment>);
            if (result.ok && result.appointment) {
                setSelectedAppt(result.appointment);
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
            setAppointments((prev) => prev.map((a) => (a.id === appt.id ? { ...a, paymentStatus: 'paid' } : a)));
            setSelectedAppt((prev) => (prev && prev.id === appt.id ? { ...prev, paymentStatus: 'paid' } : prev));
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
    const dayGroups = (groupByDay[dayKey] ?? []).sort((a, b) => (a.startsAt ?? '').localeCompare(b.startsAt ?? ''));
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
                        <h1 className="text-2xl font-bold agenda-panel-fg">Mi Agenda</h1>
                        <p className="text-sm mt-0.5 truncate agenda-panel-muted">
                            {/* Solo la primera letra en mayúscula: "sábado, 5 de diciembre", no "Sábado, 5 De Diciembre". */}
                            {headerLabel.charAt(0).toUpperCase() + headerLabel.slice(1)}
                        </p>
                    </div>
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
                <div className="flex items-center gap-2 flex-wrap sm:justify-end">
                    <Link
                        href="/panel/agenda/calendarios"
                        aria-label="Calendarios"
                        title="Calendarios"
                        className="agenda-panel-btn-outline inline-flex min-h-9 items-center gap-1.5 rounded-button border px-3 text-xs font-semibold"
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
                            className={`px-3 py-2 sm:py-1.5 rounded-lg text-xs border flex items-center gap-1.5 transition-colors ${onlySeries ? 'agenda-panel-chip--active' : 'agenda-panel-chip'}`}
                        >
                            <IconRepeat size={14} />
                            <span className="hidden sm:inline">{onlySeries ? 'Solo series' : 'Series'}</span>
                        </button>
                    )}
                    <button onClick={handleToday} className="agenda-panel-btn-outline px-3 py-2 sm:py-1.5 rounded-button text-xs border transition-colors hover:bg-(--bg-subtle)">
                        Hoy
                    </button>
                    <button
                        onClick={handlePrev}
                        aria-label="Anterior"
                        className="agenda-panel-btn-muted w-9 h-9 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center border transition-colors hover:bg-(--bg-subtle)"
                    >
                        <IconChevronLeft size={16} />
                    </button>
                    <button
                        onClick={handleNext}
                        aria-label="Siguiente"
                        className="agenda-panel-btn-muted w-9 h-9 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center border transition-colors hover:bg-(--bg-subtle)"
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
                            className="px-3 py-1.5 rounded-lg text-xs border transition-colors hover:bg-(--bg-subtle) self-stretch sm:self-auto agenda-panel-btn-outline"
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
                        className="px-2 py-0.5 rounded-md text-xs font-medium transition-opacity hover:opacity-70"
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
                                    onClick={() => {
                                        const slot = new Date(dayDate);
                                        slot.setHours(h, 0, 0, 0);
                                        handleCreateOpen(slot);
                                    }}
                                    className="flex-1 h-full transition-colors hover:bg-(--accent-soft) focus-visible:bg-(--accent-soft)"
                                    aria-label={`Crear cita a las ${h}:00`}
                                />
                            </div>
                        ))}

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
                        {!loading && dayGroups.map((gs) => {
                            const startMin = tzMinutes(gs.startsAt!);
                            const top = ((startMin - DAY_VIEW_HOUR_START * 60) / 60) * DAY_VIEW_HOUR_HEIGHT;
                            const height = Math.max((gs.durationMinutes / 60) * DAY_VIEW_HOUR_HEIGHT - 2, 24);
                            if (top < -DAY_VIEW_HOUR_HEIGHT || top > dayHours.length * DAY_VIEW_HOUR_HEIGHT) return null;
                            return (
                                <button
                                    key={gs.id}
                                    onClick={(e) => { e.stopPropagation(); router.push(`/panel/mis-servicios/${gs.id}`); }}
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
                                        <IconUsersGroup size={11} /> {appointmentTime(gs.startsAt!)} · {gs.name}
                                    </p>
                                    {height > 36 && (
                                        <p className="text-[10px] opacity-90 truncate">
                                            {(gs.attendeeCount ?? 0)}/{gs.capacity} asistentes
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
                            return (
                                <button
                                    key={appt.id}
                                    onClick={() => void handleSelectAppt(appt)}
                                    className="absolute left-14 sm:left-16 right-2 rounded-lg px-2.5 py-1.5 text-left transition-opacity hover:opacity-90 z-20 overflow-hidden"
                                    style={{
                                        top,
                                        height,
                                        background: color,
                                        color: '#fff',
                                        boxShadow: '0 1px 2px rgba(0,0,0,0.08)',
                                    }}
                                >
                                    <p className="text-xs font-semibold truncate">
                                        <span className="agenda-calendar-time" data-status={appt.status}>
                                            {appointmentTime(appt.startsAt)}
                                        </span>
                                        {' · '}{appt.clientName ?? `${vocab.client} sin nombre`}
                                    </p>
                                    {height > 36 && (() => {
                                        const svc = services.find((s) => s.id === appt.serviceId);
                                        return svc ? <p className="text-[10px] opacity-90 truncate">{svc.name}</p> : null;
                                    })()}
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
                                : 'Sin citas este día. Toca un horario para crear una.'}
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
                            const dayGroups = (groupByDay[key] ?? []).sort((a, b) => (a.startsAt ?? '').localeCompare(b.startsAt ?? ''));
                            const combined = [
                                ...dayGroups.map((g) => ({ kind: 'group' as const, data: g, sortKey: g.startsAt ?? '' })),
                                ...dayAppts.map((a) => ({ kind: 'appt' as const, data: a, sortKey: a.startsAt })),
                            ].sort((a, b) => a.sortKey.localeCompare(b.sortKey));
                            return (
                                <div
                                    key={key}
                                    className="border-r border-b last:border-r-0 p-1 sm:p-1.5 min-h-[72px] sm:min-h-[90px] cursor-pointer hover:bg-(--bg-subtle) active:bg-(--bg-subtle) transition-colors"
                                    style={{ borderColor: 'var(--border)', background: isToday ? 'var(--accent-soft)' : 'transparent' }}
                                    onClick={() => handleCreateOpen(day)}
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
                                            key={`g-${item.data.id}`}
                                            onClick={(e) => { e.stopPropagation(); router.push(`/panel/mis-servicios/${item.data.id}`); }}
                                            className="w-full text-left px-1.5 py-0.5 rounded text-[10px] font-medium truncate mb-0.5 transition-opacity hover:opacity-80 flex items-center gap-1"
                                            style={{ background: 'var(--agenda-status-group)', color: '#fff' }}
                                        >
                                            <IconUsersGroup size={10} />
                                            {profile ? formatTimeTz(item.data.startsAt!, profile.timezone) : formatTime(item.data.startsAt!)} {item.data.name}
                                        </button>
                                    ) : (() => {
                                        const appt = item.data;
                                        return (
                                        <button
                                            key={appt.id}
                                            onClick={(e) => { e.stopPropagation(); void handleSelectAppt(appt); }}
                                            className="w-full text-left px-1.5 py-0.5 rounded text-[10px] font-medium truncate mb-0.5 transition-opacity hover:opacity-80"
                                            style={{ background: STATUS_COLORS[appt.status] ?? 'var(--agenda-status-confirmed)', color: '#fff' }}
                                        >
                                            <span className="agenda-calendar-time" data-status={appt.status}>
                                                {appointmentTime(appt.startsAt)}
                                            </span>
                                            {' '}{appt.clientName ?? appt.client?.firstName ?? '—'}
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
                                onClick={() => handleCreateOpen(day)}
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

                {!loading && weekDays.every((day) => (byDay[localKey(day)] ?? []).length === 0) && (
                    <p className="agenda-panel-muted border-b px-4 py-2.5 text-center text-xs" style={{ borderColor: 'var(--border)' }}>
                        No hay citas esta semana. Haz clic en un día para agendar una.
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
                                onClick={() => handleCreateOpen(day)}
                            >
                                {!loading && dayAppts.map((appt) => (
                                    <button
                                        key={appt.id}
                                        onClick={(e) => { e.stopPropagation(); void handleSelectAppt(appt); }}
                                        className="w-full text-left p-1.5 rounded-lg text-xs transition-opacity hover:opacity-80"
                                        style={{
                                            background: STATUS_COLORS[appt.status] ?? 'var(--agenda-status-confirmed)',
                                            color: '#fff',
                                        }}
                                    >
                                        <p className="agenda-calendar-time font-semibold leading-tight truncate" data-status={appt.status}>
                                            {appointmentTime(appt.startsAt)}
                                        </p>
                                        <p className="leading-tight truncate opacity-90">
                                            {appt.clientName ?? appt.client?.firstName ?? '—'}
                                        </p>
                                    </button>
                                ))}
                                {/* Pista al pasar el mouse: el día entero es clickeable para crear una cita. */}
                                <span
                                    aria-hidden
                                    className="agenda-panel-muted mt-auto flex items-center justify-center gap-1 rounded-lg py-1.5 text-xs font-medium opacity-0 transition-opacity group-hover:opacity-100"
                                >
                                    <IconPlus size={12} /> Agendar
                                </span>
                            </div>
                        );
                    })}
                </div>
            </div>
            )}

            {/* Appointment detail modal */}
            {selectedAppt && !showEdit && (
                <Modal title="Detalle de cita" onClose={() => { setSelectedAppt(null); setStatusError(null); }}>
                    <div className="flex flex-col gap-4">
                        {selectedAppt.status === 'confirmed' && (
                            <ReservationTicket
                                label={selectedDateLabel ?? 'Detalle de cita'}
                                time={appointmentTime(selectedAppt.startsAt)}
                                status="Cita confirmada"
                                className="agenda-ticket--compact agenda-ticket--wide"
                            />
                        )}
                        {(selectedAppt.status !== 'confirmed' || selectedAppt.seriesId) && (
                            <div className="flex items-center gap-2 flex-wrap">
                                {selectedAppt.status !== 'confirmed' && (
                                    <span
                                        className="px-2.5 py-1 rounded-full text-xs font-semibold text-white"
                                        style={{ background: STATUS_COLORS[selectedAppt.status] ?? 'var(--agenda-status-confirmed)' }}
                                    >
                                        {STATUS_LABELS[selectedAppt.status] ?? selectedAppt.status}
                                    </span>
                                )}
                                {selectedAppt.seriesId && (
                                    <span className="agenda-panel-series-badge px-2.5 py-1 rounded-full text-xs font-medium">
                                        {selectedAppt.recurrenceFrequency === 'biweekly' ? 'Serie quincenal' : selectedAppt.recurrenceFrequency === 'monthly' ? 'Serie mensual' : 'Serie semanal'}
                                    </span>
                                )}
                            </div>
                        )}

                        <div className="flex flex-col gap-2">
                            <InfoRow icon={<IconUser size={14} />} label={selectedAppt.clientName ?? selectedAppt.client?.firstName ?? '—'} />
                            <InfoRow
                                icon={<IconClock size={14} />}
                                label={selectedAppt.status === 'confirmed'
                                    ? `Hasta las ${appointmentTime(selectedAppt.endsAt)} (${selectedAppt.durationMinutes} min)`
                                    : `${appointmentTime(selectedAppt.startsAt)} — ${appointmentTime(selectedAppt.endsAt)} (${selectedAppt.durationMinutes} min)`}
                            />
                            {selectedAppt.status !== 'confirmed' && selectedDateLabel && (
                                <InfoRow icon={<IconCalendarEvent size={14} />} label={selectedDateLabel} />
                            )}
                            {selectedAppt.modality === 'online' && (
                                <>
                                    <InfoRow icon={<IconVideo size={14} />} label="Online" />
                                    {selectedAppt.meetingUrl && (
                                        <a
                                            href={selectedAppt.meetingUrl}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition-colors hover:bg-(--bg-subtle)"
                                            style={{ borderColor: 'var(--signal)', color: 'var(--accent-ink)' }}
                                        >
                                            <IconVideo size={12} /> Unirse a Google Meet
                                        </a>
                                    )}
                                </>
                            )}
                            {selectedAppt.modality === 'presential' && <InfoRow icon={<IconMapPin size={14} />} label={selectedAppt.location ?? 'Presencial'} />}
                            {(selectedAppt.price || selectedAppt.paymentStatus === 'paid' || selectedAppt.paymentStatus === 'pending') && (
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    {selectedAppt.price ? (
                                        <InfoRow icon={<span className="text-[11px] font-bold">$</span>} label={new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', minimumFractionDigits: 0 }).format(parseFloat(selectedAppt.price))} />
                                    ) : <span />}
                                    {selectedAppt.paymentStatus === 'paid' ? (
                                        <span className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold" style={{ background: 'var(--accent-soft)', color: 'var(--accent-ink)' }}>
                                            Pagada
                                        </span>
                                    ) : selectedAppt.paymentStatus === 'pending' ? (
                                        <span className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold" style={{ background: 'var(--color-warning-subtle, rgba(245,158,11,0.12))', color: 'var(--color-warning, #b45309)' }}>
                                            Pago pendiente
                                        </span>
                                    ) : null}
                                </div>
                            )}
                        </div>

                        {selectedAppt.internalNotes && (
                            <div className="p-3 rounded-xl text-sm" style={{ background: 'var(--bg-subtle)', color: 'var(--fg-muted)' }}>
                                {selectedAppt.internalNotes}
                            </div>
                        )}

                        {selectedAppt.preconsultResponses && selectedAppt.preconsultResponses.length > 0 && (
                            <div className="agenda-panel-border border-t pt-4">
                                <p className="text-xs font-semibold mb-2">Pre-consulta</p>
                                <div className="flex flex-col gap-2">
                                    {selectedAppt.preconsultResponses.map((r, i) => (
                                        <div key={i} className="p-2.5 rounded-lg" style={{ background: 'var(--bg-subtle)' }}>
                                            <p className="text-[11px] font-medium mb-0.5">{r.label}</p>
                                            <p className="text-sm whitespace-pre-wrap">{r.value || <span>—</span>}</p>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}

                        {/* Edit button */}
                        <button
                            onClick={handleOpenEdit}
                            className="self-start inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs border transition-colors hover:bg-(--bg-subtle) agenda-panel-btn-outline"
                        >
                            <IconEdit size={12} /> Editar cita
                        </button>

                        <ContextMessagesLink
                            vertical="agenda"
                            contextType="agenda_appointment"
                            contextId={selectedAppt.id}
                            className="self-start"
                        />

                        {/* WhatsApp click-to-chat (costo cero — sin API de Meta) */}
                        {(() => {
                            const phone = resolveClientWhatsAppPhone(
                                selectedAppt.client?.whatsapp,
                                selectedAppt.clientPhone ?? selectedAppt.client?.phone,
                            );
                            const tz = profile?.timezone ?? 'America/Santiago';
                            const whenLabel = formatAppointmentWhenLabel(selectedAppt.startsAt, tz);
                            const clientFirstName = (
                                selectedAppt.client?.firstName
                                ?? selectedAppt.clientName?.split(/\s+/)[0]
                                ?? 'hola'
                            );
                            const professionalName = profile?.displayName ?? 'tu profesional';
                            const appOrigin = typeof window !== 'undefined' ? window.location.origin : 'https://simpleagenda.app';
                            const cancelUrl = profile?.slug
                                ? `${appOrigin}/cancelar?appt=${encodeURIComponent(selectedAppt.id)}&slug=${encodeURIComponent(profile.slug)}`
                                : null;
                            const rebookUrl = profile?.slug ? `${appOrigin}/${profile.slug}` : null;
                            const baseMsg = {
                                clientFirstName,
                                professionalName,
                                whenLabel,
                                modality: selectedAppt.modality,
                                meetingUrl: selectedAppt.meetingUrl,
                                location: selectedAppt.location,
                                cancelUrl,
                            };
                            const isActive = selectedAppt.status !== 'cancelled' && selectedAppt.status !== 'completed';
                            return (
                                <div className="agenda-panel-border border-t pt-4 flex flex-col gap-2">
                                    <p className="text-xs font-semibold flex items-center gap-1.5 flex-wrap">
                                        <IconBrandWhatsapp size={13} className="text-[var(--brand-whatsapp)]" />
                                        Avisar por WhatsApp
                                        {selectedAppt.clientConfirmedVia === 'whatsapp' ? (
                                            <span className="text-[10px] font-medium px-2 py-0.5 rounded-full" style={{ background: 'var(--color-success-subtle)', color: 'var(--brand-whatsapp)' }}>
                                                Confirmada por WhatsApp
                                            </span>
                                        ) : selectedAppt.whatsappReminderSentAt ? (
                                            <span className="text-[10px] font-medium px-2 py-0.5 rounded-full border border-[var(--border)]" style={{ color: 'var(--fg-muted)' }}>
                                                Recordatorio enviado
                                            </span>
                                        ) : null}
                                    </p>
                                    <p className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                                        Abre WhatsApp con el mensaje listo. Tú envías; no usa la API de pago de Meta.
                                    </p>
                                    {!phone ? (
                                        <p className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                                            Agrega teléfono o WhatsApp en la ficha del {vocab.client} para enviar directo.
                                        </p>
                                    ) : null}
                                    <div className="flex flex-wrap gap-2">
                                        {isActive ? (
                                            <>
                                                <WhatsAppClickButton
                                                    phone={phone}
                                                    message={buildAppointmentConfirmationWaMessage(baseMsg)}
                                                    label="Confirmar"
                                                    className="px-3 py-2"
                                                />
                                                <WhatsAppClickButton
                                                    phone={phone}
                                                    message={buildAppointmentReminderWaMessage(baseMsg)}
                                                    label="Recordar"
                                                    className="px-3 py-2"
                                                />
                                            </>
                                        ) : null}
                                        {selectedAppt.status !== 'cancelled' ? (
                                            <WhatsAppClickButton
                                                phone={phone}
                                                message={buildAppointmentCancellationWaMessage({
                                                    clientFirstName,
                                                    professionalName,
                                                    whenLabel,
                                                    reason: selectedAppt.cancellationReason,
                                                    rebookUrl,
                                                })}
                                                label="Avisar cancelación"
                                                className="px-3 py-2"
                                            />
                                        ) : null}
                                    </div>
                                </div>
                            );
                        })()}

                        {/* Comprobante PDF */}
                        <div className="agenda-panel-border border-t pt-4 flex items-center justify-between gap-2">
                            <span className="text-xs" style={{ color: 'var(--fg-muted)' }}>Comprobante de atención / pago</span>
                            <a
                                href={`/comprobante/${encodeURIComponent(selectedAppt.id)}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-xs font-semibold hover:underline"
                                style={{ color: 'var(--accent-ink)' }}
                            >
                                Ver / Imprimir PDF →
                            </a>
                        </div>

                        {/* Session notes */}
                        <div className="agenda-panel-border border-t pt-4">
                            <div className="flex items-center justify-between mb-2">
                                <p className="text-xs font-semibold flex items-center gap-1.5">
                                    <IconNotes size={13} /> Nota de sesión
                                </p>
                                <button
                                    onClick={() => void handleSaveNote()}
                                    disabled={noteSaving || noteLoading || noteContent === noteOriginal}
                                    className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg border transition-colors hover:bg-(--bg-subtle) disabled:opacity-60"
                                    style={{ borderColor: 'var(--border)', color: noteSaved ? 'var(--accent-ink)' : 'var(--fg-secondary)' }}
                                >
                                    {noteSaving ? <IconLoader2 size={11} className="animate-spin" /> : noteSaved ? <IconCheck size={11} /> : null}
                                    {noteSaved ? 'Guardado' : 'Guardar'}
                                </button>
                            </div>
                            {noteLoading ? (
                                <div className="flex items-center gap-1.5 text-xs py-2">
                                    <IconLoader2 size={12} className="animate-spin" /> Cargando...
                                </div>
                            ) : (
                                <textarea
                                    value={noteContent}
                                    onChange={(e) => setNoteContent(e.target.value)}
                                    rows={4}
                                    placeholder="Observaciones clínicas, evolución, temas tratados..."
                                    className="field-input resize-none"
                                />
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

                        {selectedAppt.status !== 'cancelled' && selectedAppt.paymentStatus !== 'paid' && (
                            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-2.5" style={{ borderColor: 'var(--border)', background: 'var(--bg-subtle)' }}>
                                <span className="text-xs font-medium" style={{ color: 'var(--fg-secondary)' }}>Marcar pagada:</span>
                                <div className="flex items-center gap-1.5">
                                    <button
                                        type="button"
                                        disabled={!!markingPaidMethod}
                                        onClick={() => void handleMarkPaid(selectedAppt, 'cash')}
                                        className="inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-semibold transition-colors hover:bg-(--bg) disabled:opacity-60"
                                        style={{ borderColor: 'var(--border)', color: 'var(--fg)' }}
                                    >
                                        {markingPaidMethod === 'cash' ? <IconLoader2 size={12} className="animate-spin" /> : <IconCheck size={12} />}
                                        Efectivo
                                    </button>
                                    <button
                                        type="button"
                                        disabled={!!markingPaidMethod}
                                        onClick={() => void handleMarkPaid(selectedAppt, 'transfer')}
                                        className="inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-semibold transition-colors hover:bg-(--bg) disabled:opacity-60"
                                        style={{ borderColor: 'var(--border)', color: 'var(--fg)' }}
                                    >
                                        {markingPaidMethod === 'transfer' ? <IconLoader2 size={12} className="animate-spin" /> : <IconCheck size={12} />}
                                        Transferencia
                                    </button>
                                </div>
                            </div>
                        )}

                        {/* Status actions */}
                        {selectedAppt.status !== 'cancelled' && selectedAppt.status !== 'completed' && (
                            <div className="flex flex-col gap-2 pt-2 border-t">
                                <div className="flex gap-2">
                                    {selectedAppt.status !== 'completed' && (
                                        <button
                                            onClick={() => void handleStatusChange(selectedAppt, 'completed')}
                                            disabled={savingStatus === 'completed'}
                                            className="flex-1 inline-flex items-center justify-center gap-2 py-2 rounded-xl text-sm font-semibold transition-opacity hover:opacity-90 disabled:opacity-60"
                                            style={{ background: 'var(--agenda-status-completed)', color: '#fff' }}
                                        >
                                            {savingStatus === 'completed' ? <IconLoader2 size={13} className="animate-spin" /> : <IconCheck size={13} />}
                                            Completada
                                        </button>
                                    )}
                                    {selectedAppt.status !== 'no_show' && (
                                        <button
                                            onClick={() => void handleStatusChange(selectedAppt, 'no_show')}
                                            disabled={savingStatus === 'no_show'}
                                            className="flex-1 inline-flex items-center justify-center gap-2 py-2 rounded-xl text-sm font-semibold transition-opacity hover:opacity-90 disabled:opacity-60"
                                            style={{ background: 'var(--bg-subtle)', color: 'var(--fg-secondary)', border: '1px solid var(--border)' }}
                                        >
                                            No asistió
                                        </button>
                                    )}
                                    <button
                                        type="button"
                                        aria-label="Cancelar cita"
                                        onClick={() => setConfirmCancelId(selectedAppt.id)}
                                        disabled={!!savingStatus}
                                        className="w-9 h-9 rounded-xl flex items-center justify-center border transition-colors hover:bg-red-500/10 hover:border-red-500/40 disabled:opacity-50"
                                        style={{ borderColor: 'var(--border)', color: 'var(--color-error)' }}
                                        title="Cancelar cita"
                                    >
                                        <IconBan size={14} />
                                    </button>
                                </div>
                                {confirmCancelId === selectedAppt.id && !selectedAppt.seriesId && (
                                    <div className="flex items-center gap-2 px-3 py-2 rounded-xl text-xs" style={{ background: 'var(--color-error-bg)', border: '1px solid var(--color-error-border)' }}>
                                        <span className="flex-1">¿Cancelar esta cita?</span>
                                        <button
                                            onClick={() => { setConfirmCancelId(null); void handleStatusChange(selectedAppt, 'cancelled'); }}
                                            disabled={savingStatus === 'cancelled'}
                                            className="px-2.5 py-1 rounded-lg text-xs font-semibold transition-opacity hover:opacity-90"
                                            style={{ background: 'var(--color-error-solid)', color: '#fff' }}
                                        >
                                            {savingStatus === 'cancelled' ? <IconLoader2 size={11} className="animate-spin" /> : 'Sí, cancelar'}
                                        </button>
                                        <button
                                            onClick={() => setConfirmCancelId(null)}
                                            className="px-2.5 py-1 rounded-lg text-xs border transition-colors agenda-panel-btn-outline"
                                        >
                                            No
                                        </button>
                                    </div>
                                )}

                                {confirmCancelId === selectedAppt.id && selectedAppt.seriesId && (
                                    <div className="flex flex-col gap-2 px-3 py-3 rounded-xl text-xs" style={{ background: 'var(--color-error-bg)', border: '1px solid var(--color-error-border)' }}>
                                        <p>Esta cita es parte de una serie. ¿Qué quieres cancelar?</p>
                                        <div className="flex flex-col gap-1.5">
                                            <button
                                                onClick={() => { void handleStatusChange(selectedAppt, 'cancelled'); }}
                                                disabled={!!savingStatus}
                                                className="w-full text-left px-3 py-2 rounded-lg text-xs font-semibold transition-colors hover:bg-red-500/10"
                                                style={{ border: '1px solid var(--border)', color: 'var(--fg)' }}
                                            >
                                                Solo esta cita
                                            </button>
                                            <button
                                                onClick={() => { void handleCancelSeries(selectedAppt, 'future'); }}
                                                disabled={!!savingStatus}
                                                className="w-full text-left px-3 py-2 rounded-lg text-xs font-semibold transition-colors hover:bg-red-500/10"
                                                style={{ border: '1px solid var(--border)', color: 'var(--fg)' }}
                                            >
                                                Esta y todas las futuras
                                            </button>
                                            <button
                                                onClick={() => { void handleCancelSeries(selectedAppt, 'all'); }}
                                                disabled={!!savingStatus}
                                                className="w-full text-left px-3 py-2 rounded-lg text-xs font-semibold transition-colors hover:bg-red-500/10"
                                                style={{ border: '1px solid var(--color-error)', color: 'var(--color-error)' }}
                                            >
                                                Toda la serie
                                            </button>
                                            <button
                                                onClick={() => setConfirmCancelId(null)}
                                                className="w-full text-center px-3 py-1.5 rounded-lg text-xs transition-colors hover:bg-(--bg-subtle)"
                                            >
                                                Volver
                                            </button>
                                        </div>
                                    </div>
                                )}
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
                                        className="inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl border text-sm transition-colors hover:bg-(--bg-subtle) disabled:opacity-60"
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
                                                className="flex-1 inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl border text-sm transition-colors hover:bg-(--bg-subtle)"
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
                                className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-semibold transition-opacity hover:opacity-90 disabled:opacity-60 agenda-panel-btn-accent"
                            >
                                {editSaving && <IconLoader2 size={14} className="animate-spin" />}
                                {editSaving ? 'Guardando...' : 'Guardar cambios'}
                            </button>
                            <button
                                onClick={() => setShowEdit(false)}
                                className="px-4 py-2.5 rounded-xl text-sm border transition-colors hover:bg-(--bg-subtle) agenda-panel-btn-outline"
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
                return (
                    <Modal title="Nueva cita" onClose={() => { setShowCreate(false); setClientSearch(''); setClientDropOpen(false); }}>
                        <div className="flex flex-col gap-4">
                        {/* Client — searchable combobox */}
                        <div className="flex flex-col gap-1.5">
                            <label className="text-xs font-medium">{vocab.Client}</label>
                            {clients.length > 0 ? (
                                <div ref={clientDropRef} className="relative">
                                    {/* Selected display or search input */}
                                    {form.clientId ? (
                                        <div className="field-input flex items-center justify-between gap-2">
                                            <span className="text-sm truncate">
                                                {clients.find((c) => c.id === form.clientId)?.firstName} {clients.find((c) => c.id === form.clientId)?.lastName ?? ''}
                                            </span>
                                            <button
                                                onClick={() => { handleClientChange(''); setClientSearch(''); }}
                                                className="shrink-0 text-xs"
                                            >
                                                <IconX size={13} />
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
                                                placeholder={`Buscar ${vocab.client} existente...`}
                                                className="field-input field-input-with-leading-icon"
                                            />
                                        </div>
                                    )}
                                    {/* Dropdown list */}
                                    {clientDropOpen && !form.clientId && (
                                        <div
                                            className="absolute top-full left-0 right-0 z-50 mt-1 rounded-xl border max-h-48 overflow-y-auto"
                                            style={{ background: 'var(--surface)', borderColor: 'var(--border)', boxShadow: 'var(--shadow-md)' }}
                                        >
                                            <button
                                                onClick={() => { handleClientChange(''); setClientDropOpen(false); setClientSearch(''); }}
                                                className="w-full text-left px-3 py-2 text-xs hover:bg-(--bg-subtle) transition-colors"
                                            >
                                                — Nuevo / sin ficha —
                                            </button>
                                            {filteredClients.length === 0 ? (
                                                <p className="px-3 py-2 text-xs">Sin resultados</p>
                                            ) : filteredClients.map((c) => (
                                                <button
                                                    key={c.id}
                                                    onClick={() => { handleClientChange(c.id); setClientDropOpen(false); setClientSearch(''); }}
                                                    className="w-full text-left px-3 py-2 text-xs hover:bg-(--bg-subtle) transition-colors"
                                                >
                                                    <span className="font-medium">{c.firstName} {c.lastName ?? ''}</span>
                                                    {(c.email || c.phone) && (
                                                        <span className="ml-1.5">{c.email ?? c.phone}</span>
                                                    )}
                                                </button>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            ) : null}
                            {!form.clientId && (
                                <input
                                    type="text"
                                    placeholder={`Nombre del ${vocab.client} *`}
                                    value={form.clientName}
                                    onChange={(e) => setForm((p) => ({ ...p, clientName: e.target.value }))}
                                    className="field-input"
                                />
                            )}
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

                        {/* Date/time */}
                        <div className="flex flex-col gap-3">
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
                            <div className="grid grid-cols-2 gap-3">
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
                            </div>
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
                                        onClick={() => setForm((p) => ({ ...p, modality: m }))}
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

                        {/* Location (presential only) */}
                        {form.modality === 'presential' && (
                            <div className="flex flex-col gap-1.5">
                                <label className="text-xs font-medium">Ubicación</label>
                                {locations.length > 0 ? (
                                    <select
                                        value={form.location}
                                        onChange={(e) => setForm((p) => ({ ...p, location: e.target.value }))}
                                        className="field-input"
                                    >
                                        <option value="">— Sin especificar —</option>
                                        {locations.filter((l) => l.isActive).map((l) => (
                                            <option key={l.id} value={l.addressLine}>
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

                        {/* Bono / pack del cliente */}
                        {form.clientId && activeClientPacks.length > 0 && (
                            <div className="flex flex-col gap-1.5">
                                <label className="text-xs font-medium">Usar bono del cliente</label>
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
                                    <p className="text-xs">
                                        Se descontará una sesión del bono{form.recurrenceFrequency !== 'none' ? ` por cada cita de la serie (${form.recurrenceCount} en total)` : ''}. No se cobrará precio.
                                    </p>
                                )}
                            </div>
                        )}

                        {/* Price */}
                        {!form.clientPackId && (
                            <div className="flex flex-col gap-1.5">
                                <label className="text-xs font-medium">Precio (CLP)</label>
                                <input
                                    type="number"
                                    min={0}
                                    placeholder="Opcional"
                                    value={form.price}
                                    onChange={(e) => setForm((p) => ({ ...p, price: e.target.value }))}
                                    className="field-input"
                                />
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

                        {createError && (
                            <p className="text-sm" style={{ color: 'var(--color-error)' }}>{createError}</p>
                        )}

                        <div className="flex gap-3 pt-2 border-t">
                            <button
                                onClick={() => void handleCreate()}
                                disabled={creating}
                                className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-semibold transition-opacity hover:opacity-90 disabled:opacity-60 agenda-panel-btn-accent"
                            >
                                {creating && <IconLoader2 size={14} className="animate-spin" />}
                                {creating ? 'Guardando...' : 'Crear cita'}
                            </button>
                            <button
                                onClick={() => { setShowCreate(false); setClientSearch(''); setClientDropOpen(false); }}
                                className="px-4 py-2.5 rounded-xl text-sm border transition-colors hover:bg-(--bg-subtle) agenda-panel-btn-outline"
                            >
                                Cancelar
                            </button>
                        </div>
                    </div>
                </Modal>
                );
            })()}

        </div>
    );
}

// ── Sub-components ────────────────────────────────────────────────────────────

function Modal({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) {
    return (
        <AgendaScrollModal title={title} onClose={onClose} size="md">
            {children}
        </AgendaScrollModal>
    );
}

function InfoRow({ icon, label }: { icon: React.ReactNode; label: string }) {
    return (
        <div className="flex items-center gap-2 text-sm">
            <span>{icon}</span>
            {label}
        </div>
    );
}
