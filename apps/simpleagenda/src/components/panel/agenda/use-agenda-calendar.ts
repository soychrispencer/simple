import { useMemo } from 'react';
import { dateKey, parseDateTimeInTimezone } from '@simple/utils';
import type { AgendaAppointment, AgendaProfile, AgendaService, BlockedSlot } from '@/lib/agenda-api';
import { fmtTime } from '@/lib/format';
import { addDays, DEFAULT_TIMEZONE, formatTimeTz } from './agenda-helpers';

export type GroupSession = { service: AgendaService; startsAt: string };
export type DayBlock = { slot: BlockedSlot; startMin: number; endMin: number };

type Options = {
    appointments: AgendaAppointment[];
    visibleAppointments: AgendaAppointment[];
    services: AgendaService[];
    blockedSlots: BlockedSlot[];
    profile: AgendaProfile | null;
    from: string;
    to: string;
    /** Con filtros activos, las inscripciones a sesiones grupales se muestran una por una. */
    showGroupBookings: boolean;
};

/** Ordena citas, sesiones grupales y bloqueos por día, en la zona horaria del negocio. */
export function useAgendaCalendar({
    appointments, visibleAppointments, services, blockedSlots, profile, from, to, showGroupBookings,
}: Options) {
    const timezone = profile?.timezone ?? DEFAULT_TIMEZONE;
    const tzDateKey = (value: string | Date) => dateKey(new Date(value), timezone);
    const tzMinutes = (value: string | Date) => {
        const parts = new Intl.DateTimeFormat('en-US', { timeZone: timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(value));
        const part = (type: string) => Number(parts.find((item) => item.type === type)?.value ?? 0);
        return (part('hour') % 24) * 60 + part('minute');
    };

    const groupServiceIds = new Set(services.filter((service) => service.kind === 'group_event').map((service) => service.id));
    const appointmentsByDay: Record<string, AgendaAppointment[]> = {};
    for (const appt of visibleAppointments) {
        if (!showGroupBookings && appt.serviceId && groupServiceIds.has(appt.serviceId)) continue;
        (appointmentsByDay[tzDateKey(appt.startsAt)] ??= []).push(appt);
    }

    const groupSessions = useMemo(() => {
        const fromMs = new Date(from).getTime();
        const toMs = new Date(to).getTime();
        // Una entrada por fecha: las semanales se repiten dentro del rango visible.
        const found: GroupSession[] = [];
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
    }, [services, timezone, from, to]);

    const groupsByDay: Record<string, GroupSession[]> = {};
    for (const session of groupSessions) (groupsByDay[tzDateKey(session.startsAt)] ??= []).push(session);

    const byStart = (a: { startsAt: string }, b: { startsAt: string }) => a.startsAt.localeCompare(b.startsAt);

    return {
        timezone,
        todayKey: tzDateKey(new Date()),
        tzDateKey,
        tzMinutes,
        appointmentsOn: (key: string) => [...(appointmentsByDay[key] ?? [])].sort(byStart),
        /** Citas y sesiones de grupo de ese día. */
        countOn: (key: string) => (appointmentsByDay[key]?.length ?? 0) + (groupsByDay[key]?.length ?? 0),
        groupsOn: (key: string) => [...(groupsByDay[key] ?? [])].sort(byStart),
        /** Un bloqueo puede abarcar varios días. */
        blocksOn: (key: string): DayBlock[] => blockedSlots.flatMap((slot) => {
            const startKey = tzDateKey(slot.startsAt);
            const endKey = tzDateKey(slot.endsAt);
            if (key < startKey || key > endKey) return [];
            const startMin = startKey === key ? tzMinutes(slot.startsAt) : 0;
            const endMin = endKey === key ? tzMinutes(slot.endsAt) : 24 * 60;
            return endMin <= startMin ? [] : [{ slot, startMin, endMin }];
        }),
        groupBookings: (serviceId: string, startsAt: string) => appointments.filter((appt) => (
            appt.serviceId === serviceId && appt.status !== 'cancelled' && appt.status !== 'no_show'
            && new Date(appt.startsAt).getTime() === new Date(startsAt).getTime()
        )).length,
        timeLabel: (iso: string) => (profile ? formatTimeTz(iso, profile.timezone) : fmtTime(iso)),
    };
}

export type AgendaCalendar = ReturnType<typeof useAgendaCalendar>;

/** Lo que comparten las vistas de día, semana y mes. */
export type AgendaViewProps = {
    calendar: AgendaCalendar;
    services: AgendaService[];
    loading: boolean;
    onOpenDay: (date: Date) => void;
    onOpenSlot: (date: Date, hour?: number) => void;
    onSelectAppointment: (appt: AgendaAppointment) => void;
    onSelectBlock: (slot: BlockedSlot) => void;
    onOpenGroup: (session: GroupSession) => void;
    onAttended: (appt: AgendaAppointment) => void;
};
