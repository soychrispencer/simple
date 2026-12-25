'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { localDateKey } from '@simple/utils';
import { usePanelUndo } from '@simple/ui/panel';
import { AgendaSetupTip } from '@/components/panel/agenda-setup-tip';
import { useAgendaVocab } from '@/components/panel/agenda-vocab-context';
import { AgendaBlockSlotModal } from '@/components/panel/agenda/agenda-block-slot-modal';
import { AgendaDayAside } from '@/components/panel/agenda/agenda-day-aside';
import { AgendaDayList } from '@/components/panel/agenda/agenda-day-list';
import { AgendaDayView } from '@/components/panel/agenda/agenda-day-view';
import { AgendaFilters } from '@/components/panel/agenda/agenda-filters';
import { AgendaFreedSlotNotice } from '@/components/panel/agenda/agenda-freed-slot-notice';
import { addDays, capitalize, getWeekStart, minutesLabel, visibleRange, type ViewMode, type WeekRule } from '@/components/panel/agenda/agenda-helpers';
import { AgendaMobileHeader } from '@/components/panel/agenda/agenda-mobile-header';
import { AgendaMonthMobile } from '@/components/panel/agenda/agenda-month-mobile';
import { AgendaMonthView } from '@/components/panel/agenda/agenda-month-view';
import { AgendaBlockedSlotModal, AgendaSlotMenu } from '@/components/panel/agenda/agenda-slot-modals';
import { AgendaToolbar } from '@/components/panel/agenda/agenda-toolbar';
import { AgendaWaitlistModal, type FreedSlot } from '@/components/panel/agenda/agenda-waitlist-modal';
import { AgendaWeekView } from '@/components/panel/agenda/agenda-week-view';
import { AppointmentCreateModal, type CreateAppointmentRequest } from '@/components/panel/agenda/appointment-create-modal';
import { AppointmentDetailModal } from '@/components/panel/agenda/appointment-detail-modal';
import { useAgendaCalendar, type AgendaViewProps } from '@/components/panel/agenda/use-agenda-calendar';
import {
    deleteBlockedSlot,
    dueReceivables,
    fetchAgendaAppointments,
    fetchAgendaAvailability,
    fetchAgendaClients,
    fetchAgendaLocations,
    fetchAgendaProfile,
    fetchAgendaReceivables,
    fetchAgendaServices,
    fetchWaitlist,
    hasAgendaFullAccess,
    patchAppointmentStatus,
    updateWaitlistEntry,
    type AgendaAppointment,
    type AgendaClient,
    type AgendaLocation,
    type AgendaProfile,
    type AgendaReceivable,
    type AgendaService,
    type BlockedSlot,
    type WaitlistEntry,
} from '@/lib/agenda-api';

const VIEW_STORAGE_KEY = 'simpleagenda:agenda-view';

function startOfDay(date: Date): Date {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function rangeTitle(view: ViewMode, dates: { day: Date; week: Date; month: Date }): string {
    if (view === 'day') return capitalize(dates.day.toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long' }).replace(',', ''));
    if (view === 'month') return capitalize(dates.month.toLocaleDateString('es-CL', { month: 'long', year: 'numeric' }));
    const end = addDays(dates.week, 6);
    const month = (date: Date) => date.toLocaleDateString('es-CL', { month: 'long' });
    const sameMonth = dates.week.getMonth() === end.getMonth();
    return `Del ${dates.week.getDate()}${sameMonth ? '' : ` de ${month(dates.week)}`} al ${end.getDate()} de ${month(end)}`;
}

export default function AgendaPage() {
    const vocab = useAgendaVocab();
    const undo = usePanelUndo();
    const searchParams = useSearchParams();
    const router = useRouter();

    // Fechas y vista
    const [view, setView] = useState<ViewMode>('day');
    const [weekStart, setWeekStart] = useState(() => getWeekStart(new Date()));
    const [monthDate, setMonthDate] = useState(() => new Date());
    const [dayDate, setDayDate] = useState(() => startOfDay(new Date()));

    // Datos
    const [appointments, setAppointments] = useState<AgendaAppointment[]>([]);
    const [services, setServices] = useState<AgendaService[]>([]);
    const [clients, setClients] = useState<AgendaClient[]>([]);
    const [locations, setLocations] = useState<AgendaLocation[]>([]);
    const [profile, setProfile] = useState<AgendaProfile | null>(null);
    const [blockedSlots, setBlockedSlots] = useState<BlockedSlot[]>([]);
    const [weekRules, setWeekRules] = useState<WeekRule[]>([]);
    const [unpaid, setUnpaid] = useState<AgendaReceivable[]>([]);
    const [waitlist, setWaitlist] = useState<WaitlistEntry[]>([]);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState('');

    // Filtros
    const [searchOpen, setSearchOpen] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [statusFilter, setStatusFilter] = useState('all');
    const [onlySeries, setOnlySeries] = useState(false);

    // Ventanas
    const [createRequest, setCreateRequest] = useState<CreateAppointmentRequest | null>(null);
    const [selectedAppt, setSelectedAppt] = useState<AgendaAppointment | null>(null);
    const [slotMenu, setSlotMenu] = useState<{ at: Date; withTime: boolean } | null>(null);
    const [blockAt, setBlockAt] = useState<Date | null>(null);
    const [selectedBlock, setSelectedBlock] = useState<BlockedSlot | null>(null);

    // Lista de espera: se ofrece al liberarse un horario por una cancelación.
    const [waitlistOpen, setWaitlistOpen] = useState(false);
    const [waitlistSlot, setWaitlistSlot] = useState<FreedSlot | null>(null);
    const [freedSlot, setFreedSlot] = useState<{ slot: FreedSlot; start: Date } | null>(null);
    const [freedSlotNoticeOpen, setFreedSlotNoticeOpen] = useState(false);

    const bookableServices = useMemo(
        () => services.filter((service) => service.kind !== 'group_event' && service.isActive),
        [services],
    );
    // En la vista de día se carga la semana completa: cambiar de día es inmediato y la tira marca los ocupados.
    const { from, to } = view === 'day'
        ? visibleRange('week', { day: dayDate, week: getWeekStart(dayDate), month: monthDate })
        : visibleRange(view, { day: dayDate, week: weekStart, month: monthDate });

    const refreshUnpaid = useCallback(() => {
        void fetchAgendaReceivables().then(({ items }) => setUnpaid(dueReceivables(items)), () => undefined);
    }, []);

    const load = useCallback(async () => {
        refreshUnpaid();
        setLoading(true);
        setLoadError('');
        try {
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
    }, [from, to, refreshUnpaid]);

    useEffect(() => { void load(); }, [load]);

    useEffect(() => {
        void fetchAgendaClients().then(setClients, () => undefined);
        void fetchAgendaLocations().then(setLocations, () => undefined);
        void fetchAgendaProfile().then(setProfile, () => undefined);
    }, []);

    // Recupera la última vista. En celular la semana no cabe: se muestra el día sin perder la preferencia.
    useEffect(() => {
        const isMobile = window.matchMedia('(max-width: 640px)').matches;
        const stored = window.localStorage.getItem(VIEW_STORAGE_KEY);
        if (stored === 'day' || stored === 'week' || stored === 'month') {
            setView(isMobile && stored === 'week' ? 'day' : stored);
        }
    }, []);

    const changeView = (next: ViewMode) => {
        setView(next);
        window.localStorage.setItem(VIEW_STORAGE_KEY, next);
    };

    // ?nueva=1 abre una cita nueva; ?cliente=<id> la abre con ese cliente ya elegido.
    useEffect(() => {
        if (searchParams.get('nueva') !== '1' || loading) return;
        const clientId = searchParams.get('cliente') ?? undefined;
        if (clientId && clients.length === 0) return; // espera la lista de clientes
        setCreateRequest({ clientId });
        router.replace('/panel/agenda');
    }, [loading, searchParams, clients, router]);

    // ?fecha=AAAA-MM-DD abre ese día.
    useEffect(() => {
        const match = searchParams.get('fecha')?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (!match) return;
        const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
        setDayDate(date);
        setWeekStart(getWeekStart(date));
        setMonthDate(date);
        setView('day');
    }, [searchParams]);

    // ?appt=<id> abre el detalle de esa cita.
    useEffect(() => {
        const match = appointments.find((appt) => appt.id === searchParams.get('appt'));
        if (match) setSelectedAppt(match);
    }, [appointments, searchParams]);

    const normalizedQuery = searchQuery.trim().toLowerCase();
    const filtersActive = Boolean(normalizedQuery) || statusFilter !== 'all';
    const visibleAppointments = appointments.filter((appt) => {
        if (onlySeries && !appt.seriesId) return false;
        if (statusFilter !== 'all' && appt.status !== statusFilter) return false;
        if (!normalizedQuery) return true;
        const serviceName = services.find((service) => service.id === appt.serviceId)?.name;
        return [appt.clientName, appt.clientEmail, appt.clientPhone, serviceName]
            .map((value) => value ?? '').join(' ').toLowerCase().includes(normalizedQuery);
    });
    const clearFilters = () => {
        setSearchQuery('');
        setStatusFilter('all');
    };

    const calendar = useAgendaCalendar({
        appointments, visibleAppointments, services, blockedSlots, profile, from, to, showGroupBookings: filtersActive || onlySeries,
    });

    const move = (step: 1 | -1) => {
        if (view === 'day') setDayDate((date) => addDays(date, step));
        else if (view === 'month') setMonthDate((date) => new Date(date.getFullYear(), date.getMonth() + step, 1));
        else setWeekStart((date) => addDays(date, 7 * step));
    };
    const goToday = () => {
        const today = new Date();
        setWeekStart(getWeekStart(today));
        setMonthDate(today);
        setDayDate(startOfDay(today));
    };

    /** Tocar un espacio vacío: elegir entre nueva cita o bloquear (no en fechas pasadas). */
    const openSlotMenu = (date: Date, hour?: number) => {
        const at = new Date(date);
        at.setHours(Math.floor(hour ?? 10), Math.round(((hour ?? 0) % 1) * 60), 0, 0);
        const isPast = hour === undefined ? startOfDay(date) < startOfDay(new Date()) : at.getTime() < Date.now();
        if (!isPast) setSlotMenu({ at, withTime: hour !== undefined });
    };

    const openWaitlist = (slot: FreedSlot | null) => {
        setWaitlistSlot(slot);
        setWaitlistOpen(true);
    };

    /** Horario del negocio que se puede ofrecer a la lista de espera. */
    const slotAt = (dayKey: string, minutes: number, serviceId: string | null) => {
        const time = minutesLabel(minutes);
        const start = new Date(`${dayKey}T${time}:00`);
        const day = start.toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long' });
        return { slot: { weekday: start.getDay(), hour: Math.floor(minutes / 60), serviceId, label: `${day} a las ${time}` }, start };
    };

    /** Avisa del horario que dejó libre una cita cancelada. */
    const announceFreedSlot = (appt: AgendaAppointment) => {
        if (waitlist.length === 0 || new Date(appt.startsAt).getTime() <= Date.now()) return;
        setFreedSlot(slotAt(calendar.tzDateKey(appt.startsAt), calendar.tzMinutes(appt.startsAt), appt.serviceId ?? null));
        setFreedSlotNoticeOpen(true);
    };

    const offerFreeTime = (date: Date, startMinutes: number) => {
        const free = slotAt(localDateKey(date), startMinutes, null);
        setFreedSlot(free);
        setFreedSlotNoticeOpen(false);
        openWaitlist(free.slot);
    };

    const markAttended = (appt: AgendaAppointment) => {
        const setStatus = (status: string) => setAppointments((prev) => prev.map((item) => (item.id === appt.id ? { ...item, status } : item)));
        setStatus('completed');
        undo.run({
            message: `${appt.clientName || 'Cita'}: asistió`,
            commit: () => patchAppointmentStatus(appt.id, 'completed'),
            onCommitted: refreshUnpaid,
            revert: () => setStatus(appt.status),
        });
    };

    // Agendar a alguien de la lista: abre la cita con sus datos y el horario liberado (si lo hay).
    const scheduleFromWaitlist = (entry: WaitlistEntry) => {
        setWaitlistOpen(false);
        setFreedSlotNoticeOpen(false);
        setCreateRequest({ start: waitlistSlot ? freedSlot?.start : undefined, waitlistEntry: entry });
    };

    const handleCreated = (clientId: string | null) => {
        const entry = createRequest?.waitlistEntry;
        if (entry) {
            void updateWaitlistEntry(entry.id, { status: 'booked', clientId }).then((result) => {
                if (result.ok) setWaitlist((prev) => prev.filter((item) => item.id !== entry.id));
            });
        }
        setCreateRequest(null);
        void load();
    };

    const removeBlock = (block: BlockedSlot) => {
        setBlockedSlots((prev) => prev.filter((slot) => slot.id !== block.id));
        setSelectedBlock(null);
        undo.run({
            message: 'Bloqueo quitado',
            commit: () => deleteBlockedSlot(block.id),
            revert: () => setBlockedSlots((prev) => (prev.some((slot) => slot.id === block.id) ? prev : [...prev, block])),
            errorMessage: 'No pudimos quitar el bloqueo.',
        });
    };

    const openDay = (date: Date) => {
        setDayDate(startOfDay(date));
        changeView('day');
    };

    const viewProps: AgendaViewProps = {
        calendar,
        services,
        loading,
        onOpenDay: openDay,
        onAttended: markAttended,
        onOpenSlot: openSlotMenu,
        onSelectAppointment: setSelectedAppt,
        onSelectBlock: setSelectedBlock,
        onOpenGroup: ({ service, startsAt }) => router.push(`/panel/mis-servicios/${service.id}?fecha=${encodeURIComponent(startsAt)}`),
    };

    // Hoy se cuenta a quién falta atender; los otros días van con su fecha.
    const dayKey = localDateKey(dayDate);
    const isToday = dayKey === calendar.todayKey;
    const peopleLeft = appointments.filter((appt) => (
        (appt.status === 'pending' || appt.status === 'confirmed')
        && calendar.tzDateKey(appt.startsAt) === calendar.todayKey && new Date(appt.endsAt).getTime() > Date.now()
    )).length;
    const title = view !== 'day' || !isToday ? rangeTitle(view, { day: dayDate, week: weekStart, month: monthDate })
        : loading ? 'Hoy'
            : peopleLeft === 0 ? (appointments.some((appt) => appt.status !== 'cancelled' && calendar.tzDateKey(appt.startsAt) === calendar.todayKey) ? 'No te quedan citas hoy' : 'Hoy no tienes citas')
                : peopleLeft === 1 ? 'Te queda 1 persona hoy' : `Te quedan ${peopleLeft} personas hoy`;

    return (
        <div className="container-app panel-page py-4 lg:pt-0 lg:pb-8">
            <AgendaMobileHeader
                view={view}
                day={dayDate}
                month={monthDate}
                calendar={calendar}
                waitlistCount={waitlist.length}
                searchOpen={searchOpen}
                filtersActive={filtersActive}
                onViewChange={changeView}
                onDayChange={setDayDate}
                onMove={move}
                onToday={goToday}
                onToggleSearch={() => setSearchOpen((open) => !open)}
                onOpenWaitlist={() => openWaitlist(null)}
            />
            <AgendaToolbar
                title={title}
                view={view}
                waitlistCount={waitlist.length}
                seriesCount={appointments.filter((appt) => appt.seriesId).length}
                onlySeries={onlySeries}
                searchOpen={searchOpen}
                filtersActive={filtersActive}
                onViewChange={changeView}
                onCreate={() => setCreateRequest({})}
                onOpenWaitlist={() => openWaitlist(null)}
                onToggleSearch={() => setSearchOpen((open) => !open)}
                onToggleSeries={() => setOnlySeries((only) => !only)}
                onToday={goToday}
                onPrevious={() => move(-1)}
                onNext={() => move(1)}
            />

            {loadError ? (
                <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-error-border bg-error-subtle px-4 py-3 text-sm text-error">
                    <span>No se pudo cargar la agenda: {loadError}</span>
                    <button type="button" className="font-semibold underline" onClick={() => void load()}>Reintentar</button>
                </div>
            ) : null}

            {freedSlot && freedSlotNoticeOpen ? (
                <AgendaFreedSlotNotice
                    slot={freedSlot.slot}
                    waitlist={waitlist}
                    onNotify={() => openWaitlist(freedSlot.slot)}
                    onClose={() => setFreedSlotNoticeOpen(false)}
                />
            ) : null}

            <AgendaSetupTip className="mb-4" />

            <AgendaFilters
                open={searchOpen}
                query={searchQuery}
                status={statusFilter}
                filtersActive={filtersActive}
                resultCount={view === 'day' ? calendar.appointmentsOn(localDateKey(dayDate)).length : visibleAppointments.length}
                onQueryChange={setSearchQuery}
                onStatusChange={setStatusFilter}
                onClear={clearFilters}
            />

            {view === 'day' ? (
                <>
                    <div className="sm:hidden"><AgendaDayList date={dayDate} {...viewProps} /></div>
                    <div className="hidden gap-4 sm:grid xl:grid-cols-[minmax(0,1fr)_21rem]">
                        <AgendaDayView date={dayDate} waitlistCount={waitlist.length} onOfferFreeTime={offerFreeTime} {...viewProps} />
                        {loading ? null : <AgendaDayAside
                            appointments={appointments}
                            unpaid={unpaid}
                            weekStart={getWeekStart(dayDate)}
                            selectedKey={dayKey}
                            calendar={calendar}
                            services={services}
                            waitlistCount={waitlist.length}
                            showIncome={profile ? hasAgendaFullAccess(profile) : false}
                            onSelectAppointment={setSelectedAppt}
                            onOpenWaitlist={() => openWaitlist(null)}
                            onShowUnconfirmed={() => { setStatusFilter('pending'); setWeekStart(getWeekStart(dayDate)); setView('week'); }}
                        />}
                    </div>
                </>
            ) : null}
            {view === 'month' ? (
                <>
                    <div className="sm:hidden">
                        <AgendaMonthMobile month={monthDate} calendar={calendar} onPickDay={(day) => { setDayDate(day); setView('day'); }} />
                    </div>
                    <div className="hidden sm:block"><AgendaMonthView month={monthDate} {...viewProps} /></div>
                </>
            ) : null}
            {view === 'week' ? <AgendaWeekView weekStart={weekStart} {...viewProps} /> : null}

            {selectedAppt ? (
                <AppointmentDetailModal
                    key={selectedAppt.id}
                    appointment={selectedAppt}
                    profile={profile}
                    services={services}
                    timeLabel={calendar.timeLabel}
                    onChange={(changes) => {
                        const { id } = selectedAppt;
                        setSelectedAppt((prev) => (prev?.id === id ? { ...prev, ...changes } : prev));
                        setAppointments((prev) => prev.map((appt) => (appt.id === id ? { ...appt, ...changes } : appt)));
                        refreshUnpaid();
                    }}
                    onAppointmentsChange={setAppointments}
                    onClientsChange={setClients}
                    onSlotFreed={announceFreedSlot}
                    onReload={load}
                    onClose={() => setSelectedAppt(null)}
                />
            ) : null}

            {createRequest ? (
                <AppointmentCreateModal
                    request={createRequest}
                    services={bookableServices}
                    clients={clients}
                    locations={locations}
                    profile={profile}
                    weekRules={weekRules}
                    appointments={appointments}
                    blockedSlots={blockedSlots}
                    onClientsChange={setClients}
                    onCreated={handleCreated}
                    onClose={() => setCreateRequest(null)}
                />
            ) : null}

            {slotMenu ? (
                <AgendaSlotMenu
                    at={slotMenu.at}
                    withTime={slotMenu.withTime}
                    onCreate={() => { setCreateRequest({ start: slotMenu.at }); setSlotMenu(null); }}
                    onBlock={() => { setBlockAt(slotMenu.at); setSlotMenu(null); }}
                    onClose={() => setSlotMenu(null)}
                />
            ) : null}

            {waitlistOpen ? (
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
            ) : null}

            {blockAt ? (
                <AgendaBlockSlotModal
                    start={blockAt}
                    onClose={() => setBlockAt(null)}
                    onCreated={(slot) => {
                        setBlockAt(null);
                        setBlockedSlots((prev) => [...prev, slot].sort((a, b) => a.startsAt.localeCompare(b.startsAt)));
                    }}
                />
            ) : null}

            {selectedBlock ? (
                <AgendaBlockedSlotModal
                    slot={selectedBlock}
                    calendar={calendar}
                    onRemove={() => removeBlock(selectedBlock)}
                    onClose={() => setSelectedBlock(null)}
                />
            ) : null}
        </div>
    );
}
