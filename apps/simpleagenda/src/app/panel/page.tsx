'use client';

import { useCallback, useEffect, useState } from 'react';
import {
    IconTrendingUp, IconTrendingDown, IconMinus, IconChevronRight, IconChartBar, IconCalendarCheck, IconBuildingBank, IconStar,
    IconCheck, IconVideo, IconCash, IconMapPin,
} from '@tabler/icons-react';
import Link from 'next/link';
import {
    fetchAgendaAppointments,
    fetchAgendaProfile,
    fetchAgendaStats,
    fetchNpsResponses,
    hasAgendaFullAccess,
    markAppointmentPaid,
    patchAppointmentStatus,
    toggleNpsReviewVisibility,
    type AgendaAppointment,
    type AgendaProfile,
    type AgendaStats,
    type NpsResponseRow,
} from '@/lib/agenda-api';
import { AGENDA_PRICING, fmtCLP, fmtTodayLabel } from '@simple/utils';
import { usePanelFormatters } from '@simple/auth';
import { useAgendaVocab } from '@/components/panel/agenda-vocab-context';
import { PanelInstallAppCard, PanelPageHeader, usePanelUndo } from '@simple/ui/panel';
import { hasAdvancePaymentMethod } from '@/lib/online-payment';
import { AgendaOnboardingRail } from '@/components/panel/agenda-onboarding-rail';
import { MonthGoalCard } from '@/components/panel/month-goal-card';

// ── Helpers ──────────────────────────────────────────────────────────────────

function pctChange(current: number, prev: number): number | null {
    if (prev === 0) return current > 0 ? 100 : null;
    return Math.round(((current - prev) / prev) * 100);
}

function dateKeyInTimezone(value: Date, timeZone: string): string {
    try {
        const parts = new Intl.DateTimeFormat('en-CA', {
            timeZone,
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
        }).formatToParts(value);
        const part = (type: string) => parts.find((item) => item.type === type)?.value ?? '';
        return `${part('year')}-${part('month')}-${part('day')}`;
    } catch {
        return value.toISOString().slice(0, 10);
    }
}

// ── Revenue sparkline ─────────────────────────────────────────────────────────

function RevenueTrend({ current, prev, loading }: { current: number; prev: number; loading: boolean }) {
    if (loading) {
        return null;
    }
    const pct = pctChange(current, prev);
    if (pct === null) return null;
    const up = pct >= 0;
    const Icon = pct === 0 ? IconMinus : up ? IconTrendingUp : IconTrendingDown;
    const trendClass =
        pct === 0 ? 'agenda-home-trend-neutral' : up ? 'agenda-home-trend-up' : 'agenda-home-trend-down';

    return (
        <span className={`inline-flex items-center gap-1 text-xs font-medium px-2 py-1 rounded-lg ${trendClass}`}>
            <Icon size={12} />
            {pct === 0 ? 'Igual' : `${up ? '+' : ''}${pct}%`} vs mes anterior
        </span>
    );
}

// ── Main page ─────────────────────────────────────────────────────────────────

type AttentionItem = {
    key: string;
    kind: 'confirm' | 'transfer' | 'review';
    title: string;
    detail: string;
    actionLabel: string;
    action: Undoable;
    href: string;
};

/** Acción con «Deshacer»: se ve hecha al tiro y se envía al terminar el plazo. */
type Undoable = {
    message: string;
    apply: () => void;
    revert: () => void;
    commit: () => Promise<{ ok: boolean; error?: string }>;
};

const DAY_MS = 24 * 60 * 60 * 1000;

export default function PanelHomePage() {
    const vocab = useAgendaVocab();
    const [stats, setStats] = useState<AgendaStats | null>(null);
    const [profile, setProfile] = useState<AgendaProfile | null>(null);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [appointments, setAppointments] = useState<AgendaAppointment[] | null>(null);
    const [reviews, setReviews] = useState<NpsResponseRow[]>([]);
    const [actionError, setActionError] = useState('');
    const undo = usePanelUndo();
    const fmt = usePanelFormatters();

    const load = useCallback(async () => {
        setLoading(true);
        setLoadError('');
        try {
            const now = Date.now();
            const [s, p, appts, nps] = await Promise.all([
                fetchAgendaStats(),
                fetchAgendaProfile(),
                fetchAgendaAppointments(new Date(now - 30 * DAY_MS).toISOString(), new Date(now + 60 * DAY_MS).toISOString()).catch(() => null),
                fetchNpsResponses().catch(() => []),
            ]);
            setStats(s);
            setProfile(p);
            setAppointments(appts);
            setReviews(nps);
        } catch (error) {
            setLoadError(error instanceof Error ? error.message : 'Revisa tu conexión e inténtalo de nuevo.');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void load();
    }, [load]);

    const greeting = profile?.displayName ? `Hola, ${profile.displayName.split(' ')[0]}` : null;
    const activeTimezone = profile?.timezone || fmt.timezone;
    const dateLabel = fmtTodayLabel(activeTimezone);
    const hasProAccess = profile ? hasAgendaFullAccess(profile) : false;
    const monthlyBookingsUsed = profile?.monthlyBookingsUsed ?? 0;
    const monthlyBookingsLimit = profile?.monthlyBookingsLimit ?? AGENDA_PRICING.free.monthlyBookings;
    const panelDescription = greeting
        ? `${greeting} · ${dateLabel}`
        : `Resumen de agenda y ${vocab.clients} · ${dateLabel}`;

    const timeLabel = (iso: string) => new Intl.DateTimeFormat('es-CL', { timeZone: activeTimezone, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso));
    const dayLabel = (iso: string) => new Intl.DateTimeFormat('es-CL', { timeZone: activeTimezone, weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(iso));

    const replaceAppointment = (updated: AgendaAppointment) => {
        setAppointments((prev) => prev?.map((item) => (item.id === updated.id ? { ...item, ...updated } : item)) ?? prev);
    };

    const runAction = (action: Undoable) => {
        setActionError('');
        action.apply();
        undo.run({ message: action.message, commit: action.commit, revert: action.revert });
    };

    const setStatus = (appt: AgendaAppointment, status: string, message: string): Undoable => ({
        message,
        apply: () => replaceAppointment({ ...appt, status }),
        revert: () => replaceAppointment(appt),
        commit: () => patchAppointmentStatus(appt.id, status),
    });

    // ── Requiere tu atención ──
    const now = Date.now();
    const attention: AttentionItem[] = [];
    for (const appt of appointments ?? []) {
        const awaitingPayment = appt.paymentStatus === 'pending' && (appt.bookingPaymentMethod === 'transfer' || appt.bookingPaymentMethod === 'mp');
        if (appt.status === 'pending' && !awaitingPayment && new Date(appt.startsAt).getTime() > now) {
            attention.push({
                key: `confirm-${appt.id}`,
                kind: 'confirm',
                title: `Confirmar cita de ${appt.clientName || vocab.client}`,
                detail: `${dayLabel(appt.startsAt)} · ${timeLabel(appt.startsAt)}${appt.paymentStatus === 'pending' ? ' · sin pago' : ''}`,
                actionLabel: 'Confirmar',
                action: setStatus(appt, 'confirmed', `Cita de ${appt.clientName || vocab.client} confirmada`),
                href: `/panel/agenda?appt=${appt.id}`,
            });
        }
        if (appt.bookingPaymentMethod === 'transfer' && appt.paymentStatus === 'pending' && appt.status !== 'cancelled') {
            attention.push({
                key: `transfer-${appt.id}`,
                kind: 'transfer',
                title: `Revisar transferencia de ${appt.clientName || vocab.client}`,
                detail: `${appt.depositAmount ? `Abono ${fmtCLP(Number(appt.depositAmount))} · ` : appt.price ? `${fmtCLP(Number(appt.price))} · ` : ''}cita del ${dayLabel(appt.startsAt)}`,
                actionLabel: 'Ya la recibí',
                action: {
                    message: `Transferencia de ${appt.clientName || vocab.client} recibida`,
                    apply: () => replaceAppointment({ ...appt, paymentStatus: 'paid' }),
                    revert: () => replaceAppointment(appt),
                    commit: () => markAppointmentPaid(appt.id, { method: 'transfer' }),
                },
                href: `/panel/agenda?appt=${appt.id}`,
            });
        }
    }
    for (const review of reviews) {
        if (!review.submittedAt || !review.publicConsent || !review.comment || review.isPublic) continue;
        attention.push({
            key: `review-${review.id}`,
            kind: 'review',
            title: `Publicar reseña de ${review.clientName || vocab.client}`,
            detail: `«${review.comment.length > 80 ? `${review.comment.slice(0, 80)}…` : review.comment}»`,
            actionLabel: 'Publicar',
            action: {
                message: 'Reseña publicada',
                apply: () => setReviews((prev) => prev.map((item) => (item.id === review.id ? { ...item, isPublic: true } : item))),
                revert: () => setReviews((prev) => prev.map((item) => (item.id === review.id ? { ...item, isPublic: false } : item))),
                commit: () => toggleNpsReviewVisibility(review.id, true),
            },
            href: '/panel/mi-pagina',
        });
    }
    const attentionIcon = { confirm: IconCalendarCheck, transfer: IconBuildingBank, review: IconStar } as const;

    // ── Tu día ──
    const todayKey = dateKeyInTimezone(new Date(), activeTimezone);
    const today = (appointments ?? [])
        .filter((appt) => appt.status !== 'cancelled' && dateKeyInTimezone(new Date(appt.startsAt), activeTimezone) === todayKey)
        .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    const upcomingAppts = (appointments ?? [])
        .filter((appt) => {
            const start = new Date(appt.startsAt).getTime();
            return ['pending', 'confirmed'].includes(appt.status) && start > now && start < now + 7 * DAY_MS
                && dateKeyInTimezone(new Date(appt.startsAt), activeTimezone) !== todayKey;
        })
        .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    const upcomingWeek = upcomingAppts.length;

    const statusChip: Record<string, string> = {
        pending: 'Por confirmar',
        confirmed: 'Confirmada',
        completed: 'Asistió',
        no_show: 'No asistió',
    };

    return (
        <div className="panel-page container-app min-w-0 max-w-full py-4 pb-6 lg:py-8 lg:pb-8">
            <PanelPageHeader
                title="Inicio"
                description={panelDescription}
                className="min-w-0"
                /* "Nueva cita" ya está en el header (escritorio) y en la barra inferior (móvil). */
            />

            {!loadError && <AgendaOnboardingRail className="mb-4" />}
            {!loadError && <PanelInstallAppCard appName="SimpleAgenda" storageKey="simpleagenda:install-card-snoozed-until" className="mb-4" />}

            {loadError && (
                <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-800 dark:text-red-100">
                    <span>No se pudo cargar el resumen: {loadError}</span>
                    <button type="button" className="font-semibold underline" onClick={() => void load()}>Reintentar</button>
                </div>
            )}

            {!loadError && (
                <div className="grid gap-4 pb-2">
                    {/* Plan Gratis: uso del mes en una línea. */}
                    {profile && !hasProAccess && (
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-(--border) px-4 py-2.5 text-sm agenda-home-surface">
                            <span className="agenda-home-fg">
                                Plan Gratis: <strong>{monthlyBookingsUsed} de {monthlyBookingsLimit}</strong> citas este mes
                            </span>
                            <span className="h-1.5 min-w-[80px] flex-1 overflow-hidden rounded-full bg-(--border)" aria-hidden>
                                <span className="block h-full rounded-full bg-(--accent)" style={{ width: `${Math.min(100, monthlyBookingsLimit ? (monthlyBookingsUsed / monthlyBookingsLimit) * 100 : 0)}%` }} />
                            </span>
                            <Link href="/panel/configuracion/plan" className="inline-flex items-center gap-1 text-xs font-semibold agenda-home-accent">
                                Activar Pro <IconChevronRight size={14} aria-hidden />
                            </Link>
                        </div>
                    )}

                    {actionError && (
                        <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-sm text-red-800 dark:text-red-100">{actionError}</p>
                    )}

                    {!loading && profile?.requiresAdvancePayment && !hasAdvancePaymentMethod(profile) && (
                        <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-(--color-warning-border) bg-(--color-warning-subtle) px-4 py-3 text-sm">
                            <span className="min-w-0 flex-1 agenda-home-fg">
                                <strong>Pides pago anticipado, pero no hay cómo pagarte.</strong> Las reservas nuevas quedan por confirmar.
                            </span>
                            <Link href="/panel/cobros/como-te-pagan" className="inline-flex items-center gap-1 text-xs font-semibold agenda-home-accent">
                                Activar un medio de pago <IconChevronRight size={14} aria-hidden />
                            </Link>
                        </div>
                    )}

                    {/* Layout 2 columnas en escritorio: izquierda operación del día, derecha métricas del mes */}
                    <div className="grid gap-4 lg:grid-cols-3 lg:items-start">
                        <div className="grid gap-4 lg:col-span-2 min-w-0">
                    {/* Requiere tu atención */}
                    {!loading && attention.length > 0 && (
                        <section className="agenda-home-surface min-w-0 rounded-2xl border p-4 sm:p-5" aria-labelledby="home-attention">
                            <h2 id="home-attention" className="mb-1 flex items-center gap-2 font-semibold agenda-home-fg">
                                Requiere tu atención
                                <span className="rounded-full bg-(--accent-soft) px-2 py-0.5 text-xs font-bold text-(--accent-ink)">{attention.length}</span>
                            </h2>
                            <ul>
                                {attention.slice(0, 6).map((item) => {
                                    const Icon = attentionIcon[item.kind];
                                    return (
                                        <li key={item.key} className="flex flex-wrap items-center gap-3 border-t border-(--border) py-3 first:border-t-0">
                                            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-(--accent-soft) text-(--accent-ink)">
                                                <Icon size={16} aria-hidden />
                                            </span>
                                            <Link href={item.href} className="min-w-0 flex-1">
                                                <p className="text-sm font-semibold agenda-home-fg">{item.title}</p>
                                                <p className="truncate text-xs agenda-home-muted">{item.detail}</p>
                                            </Link>
                                            <button
                                                type="button"
                                                onClick={() => runAction(item.action)}
                                                className="agenda-panel-btn-accent inline-flex shrink-0 items-center gap-1.5 px-3 disabled:opacity-60 justify-center h-9 rounded-button text-sm font-medium"
                                            >
                                                <IconCheck size={13} aria-hidden />
                                                {item.actionLabel}
                                            </button>
                                        </li>
                                    );
                                })}
                            </ul>
                            {attention.length > 6 && (
                                <p className="mt-1 text-xs agenda-home-muted">Y {attention.length - 6} más en Agenda.</p>
                            )}
                        </section>
                    )}

                    {/* Tu día */}
                    <section className="agenda-home-surface min-w-0 rounded-2xl border p-4 sm:p-5" aria-labelledby="home-today">
                        <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
                            <h2 id="home-today" className="font-semibold agenda-home-fg">Tu día</h2>
                            <Link href="/panel/agenda" className="inline-flex items-center gap-1 text-sm font-semibold agenda-home-accent">
                                Ver agenda <IconChevronRight size={15} aria-hidden />
                            </Link>
                        </div>
                        {loading ? (
                            <p className="py-3 text-sm agenda-home-muted" role="status">Cargando tu día…</p>
                        ) : appointments === null ? (
                            <p className="py-3 text-sm agenda-home-muted">No pudimos cargar tus citas. Puedes consultarlas en Agenda.</p>
                        ) : today.length === 0 ? (
                            <div className="py-2">
                                <p className="text-sm agenda-home-muted">
                                    No tienes citas hoy.{upcomingWeek > 0 ? ` Próximas en los siguientes 7 días (${upcomingWeek}):` : ''}
                                </p>
                                {upcomingAppts.length > 0 && (
                                    <ol className="mt-2">
                                        {upcomingAppts.slice(0, 3).map((appt) => (
                                            <li key={appt.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-(--border) py-2.5 first:border-t-0">
                                                <div className="w-20 shrink-0">
                                                    <p className="text-xs font-semibold capitalize agenda-home-fg">{dayLabel(appt.startsAt)}</p>
                                                    <p className="text-xs font-bold tabular-nums agenda-home-accent">{timeLabel(appt.startsAt)}</p>
                                                </div>
                                                <Link href={`/panel/agenda?appt=${appt.id}`} className="min-w-0 flex-1">
                                                    <p className="truncate text-sm font-semibold agenda-home-fg flex items-center gap-1">
                                                        {appt.clientConfirmedAt && <IconCheck size={13} className="shrink-0 text-emerald-600 dark:text-emerald-400" title="Confirmó asistencia" aria-label="Confirmó asistencia" />}
                                                        <span className="truncate">{appt.clientName || 'Cita'}</span>
                                                    </p>
                                                    <p className="truncate text-xs agenda-home-muted flex items-center gap-1">
                                                        {appt.modality === 'online' ? <IconVideo size={12} aria-hidden /> : appt.modality === 'presential' ? <IconMapPin size={12} aria-hidden /> : null}
                                                        <span className="truncate">{[appt.service?.name, statusChip[appt.status] ?? appt.status].filter(Boolean).join(' · ')}</span>
                                                    </p>
                                                </Link>
                                            </li>
                                        ))}
                                    </ol>
                                )}
                            </div>
                        ) : (
                            <>
                                <ol className="relative">
                                    {today.map((appt) => {
                                        const open = appt.status === 'pending' || appt.status === 'confirmed';
                                        const hasPrice = Boolean(appt.price) && Number(appt.price) > 0;
                                        const unpaid = hasPrice && appt.paymentStatus !== 'paid' && appt.paymentStatus !== 'not_required';
                                        const payChip = !hasPrice
                                            ? null
                                            : appt.paymentStatus === 'paid'
                                                ? 'Pagado'
                                                : appt.paymentStatus === 'partial'
                                                    ? 'Abono'
                                                    : unpaid
                                                        ? 'Por pagar'
                                                        : null;
                                        const startsAtMs = new Date(appt.startsAt).getTime();
                                        const isNow = open && startsAtMs <= now && new Date(appt.endsAt).getTime() > now;
                                        const videoReady = appt.modality === 'online' && appt.meetingUrl && open && startsAtMs - now < 30 * 60 * 1000;
                                        return (
                                            <li key={appt.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-(--border) py-3 first:border-t-0">
                                                <span className={`w-12 shrink-0 text-sm font-bold tabular-nums ${isNow ? 'agenda-home-accent' : 'agenda-home-fg'}`}>{timeLabel(appt.startsAt)}</span>
                                                <Link href={`/panel/agenda?appt=${appt.id}`} className="min-w-0 flex-1">
                                                    <p className="truncate text-sm font-semibold agenda-home-fg flex items-center gap-1">
                                                        {appt.clientConfirmedAt && <IconCheck size={13} className="shrink-0 text-emerald-600 dark:text-emerald-400" title="Confirmó asistencia" aria-label="Confirmó asistencia" />}
                                                        <span className="truncate">{appt.clientName || 'Cita'}</span>
                                                    </p>
                                                    <p className="truncate text-xs agenda-home-muted flex items-center gap-1">
                                                        {appt.modality === 'online' ? <IconVideo size={12} aria-hidden /> : appt.modality === 'presential' ? <IconMapPin size={12} aria-hidden /> : null}
                                                        <span className="truncate">
                                                            {[appt.service?.name, statusChip[appt.status] ?? appt.status, isNow ? 'Ahora' : null].filter(Boolean).join(' · ')}
                                                        </span>
                                                        {payChip && (
                                                            <span
                                                                className="ml-1 shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold"
                                                                style={{
                                                                    background: appt.paymentStatus === 'paid' ? 'var(--accent-soft)' : 'var(--color-warning-subtle)',
                                                                    color: appt.paymentStatus === 'paid' ? 'var(--accent-ink)' : 'var(--color-warning)',
                                                                }}
                                                            >
                                                                {payChip}
                                                            </span>
                                                        )}
                                                    </p>
                                                </Link>
                                                <span className="flex flex-wrap gap-1.5">
                                                    {videoReady && (
                                                        <a href={appt.meetingUrl!} target="_blank" rel="noopener noreferrer" className="agenda-panel-btn-accent inline-flex items-center gap-1 px-2.5 justify-center h-9 rounded-button text-sm font-medium">
                                                            <IconVideo size={13} aria-hidden /> Videollamada
                                                        </a>
                                                    )}
                                                    {open && (
                                                        <>
                                                            <button type="button" onClick={() => runAction(setStatus(appt, 'completed', `${appt.clientName || 'Cita'}: asistió`))} className="inline-flex items-center gap-1 border border-(--border) px-2.5 agenda-home-fg hover:bg-(--bg-subtle) disabled:opacity-60 agenda-panel-btn-outline justify-center h-9 rounded-button text-sm font-medium">
                                                                <IconCheck size={13} aria-hidden /> Asistió
                                                            </button>
                                                            <button type="button" onClick={() => runAction(setStatus(appt, 'no_show', `${appt.clientName || 'Cita'}: no asistió`))} className="inline-flex items-center gap-1 border border-(--border) px-2.5 agenda-home-muted hover:bg-(--bg-subtle) disabled:opacity-60 agenda-panel-btn-outline justify-center h-9 rounded-button text-sm font-medium">
                                                                No asistió
                                                            </button>
                                                        </>
                                                    )}
                                                    {unpaid && (
                                                        <Link href={`/panel/agenda?appt=${appt.id}`} className="inline-flex items-center gap-1 border border-(--border) px-2.5 agenda-home-fg hover:bg-(--bg-subtle) agenda-panel-btn-outline justify-center h-9 rounded-button text-sm font-medium">
                                                            <IconCash size={13} aria-hidden /> Cobrar
                                                        </Link>
                                                    )}
                                                </span>
                                            </li>
                                        );
                                    })}
                                </ol>
                                {upcomingWeek > 0 && (
                                    <p className="mt-1 text-xs agenda-home-muted">Después de hoy: {upcomingWeek} {upcomingWeek === 1 ? 'cita' : 'citas'} en los próximos 7 días.</p>
                                )}
                            </>
                        )}
                    </section>

                        </div>

                        {/* Tu mes */}
                        <section className="agenda-home-surface min-w-0 rounded-2xl border p-4 sm:p-5" aria-labelledby="home-month">
                            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                                <h2 id="home-month" className="font-semibold agenda-home-fg">Tu mes</h2>
                                <Link href="/panel/analytics" className="inline-flex items-center gap-1 text-xs font-semibold agenda-home-accent">
                                    <IconChartBar size={14} aria-hidden /> Estadísticas
                                </Link>
                            </div>
                            <dl className="grid grid-cols-2 gap-3">
                                <div className="rounded-xl border border-(--border) p-3">
                                    <dt className="text-xs agenda-home-muted">Citas</dt>
                                    <dd className="text-2xl font-bold tracking-tight agenda-home-fg">{loading ? '—' : (stats?.thisMonthAppointments ?? 0)}</dd>
                                </div>
                                <div className="rounded-xl border border-(--border) p-3">
                                    <dt className="text-xs agenda-home-muted">{vocab.Clients} activos</dt>
                                    <dd className="text-2xl font-bold tracking-tight agenda-home-fg">{loading ? '—' : (stats?.activeClients ?? 0)}</dd>
                                </div>
                                {hasProAccess && (
                                    <>
                                        <div className="col-span-2 rounded-xl border border-(--border) p-3">
                                            <dt className="text-xs agenda-home-muted">Ingresos</dt>
                                            <dd className="text-2xl font-bold tracking-tight agenda-home-fg break-words">{loading ? '—' : fmtCLP(stats?.thisMonthRevenue ?? 0)}</dd>
                                            <dd className="mt-1"><RevenueTrend current={stats?.thisMonthRevenue ?? 0} prev={stats?.lastMonthRevenue ?? 0} loading={loading} /></dd>
                                        </div>
                                        {(stats?.pendingPayments ?? 0) > 0 && (
                                            <Link href="/panel/cobros" className="col-span-2 rounded-xl border border-(--color-warning-border) bg-(--color-warning-subtle) p-3 transition-opacity hover:opacity-90">
                                                <dt className="text-xs font-medium agenda-home-muted flex items-center justify-between gap-1">
                                                    <span>Por cobrar</span>
                                                    <IconChevronRight size={14} className="agenda-home-accent" aria-hidden />
                                                </dt>
                                                <dd className="text-xl font-bold tracking-tight agenda-home-fg">{fmtCLP(stats?.pendingPayments ?? 0)}</dd>
                                            </Link>
                                        )}
                                    </>
                                )}
                            </dl>
                            <div className="mt-3">
                                <MonthGoalCard
                                    goal={stats?.monthGoal}
                                    hasProAccess={hasProAccess}
                                    loading={loading}
                                    onSaved={() => void fetchAgendaStats().then(setStats)}
                                />
                            </div>
                        </section>
                    </div>
                </div>
            )}
        </div>
    );
}
