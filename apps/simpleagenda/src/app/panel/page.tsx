'use client';

import { useCallback, useEffect, useState } from 'react';
import {
    IconTrendingUp, IconTrendingDown, IconMinus, IconChevronRight, IconChartBar, IconCalendarCheck, IconBuildingBank, IconStar,
    IconCheck, IconVideo, IconCash, IconMapPin, IconCopy,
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
import { AGENDA_PRICING, formatClp, fmtTodayLabel } from '@simple/utils';
import { usePanelFormatters } from '@simple/auth';
import { useAgendaVocab } from '@/components/panel/agenda-vocab-context';
import { PanelPageHeader, usePanelUndo } from '@simple/ui/panel';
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
    kind: 'confirm' | 'transfer' | 'review' | 'unpaid';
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
    const [copiedLink, setCopiedLink] = useState(false);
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
                detail: `${appt.depositAmount ? `Abono ${formatClp(Number(appt.depositAmount))} · ` : appt.price ? `${formatClp(Number(appt.price))} · ` : ''}cita del ${dayLabel(appt.startsAt)}`,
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
        if (
            appt.status === 'completed'
            && Number(appt.price ?? 0) > 0
            && appt.paymentStatus !== 'paid'
            && appt.paymentStatus !== 'not_required'
            && now - new Date(appt.endsAt).getTime() > DAY_MS
        ) {
            attention.push({
                key: `unpaid-${appt.id}`,
                kind: 'unpaid',
                title: `Atendida sin cobrar: ${appt.clientName || vocab.client}`,
                detail: `${formatClp(Number(appt.price))} · ${dayLabel(appt.startsAt)}`,
                actionLabel: 'Pagado',
                action: {
                    message: `Cita de ${appt.clientName || vocab.client} marcada pagada`,
                    apply: () => replaceAppointment({ ...appt, paymentStatus: 'paid' }),
                    revert: () => replaceAppointment(appt),
                    commit: () => markAppointmentPaid(appt.id, { method: 'transfer' }),
                },
                href: '/panel/cobros',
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
    const attentionIcon = { confirm: IconCalendarCheck, transfer: IconBuildingBank, review: IconStar, unpaid: IconCash } as const;

    // ── Tu día ──
    const todayKey = dateKeyInTimezone(new Date(), activeTimezone);
    const today = (appointments ?? [])
        .filter((appt) => appt.status !== 'cancelled' && dateKeyInTimezone(new Date(appt.startsAt), activeTimezone) === todayKey)
        .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    const nextTodayAppt = today.find((appt) => (appt.status === 'pending' || appt.status === 'confirmed') && new Date(appt.endsAt).getTime() > now) ?? null;
    const restOfToday = nextTodayAppt ? today.filter((appt) => appt.id !== nextTodayAppt.id) : today;
    const publicUrl = profile?.slug && profile?.isPublished ? `https://simpleagenda.app/${profile.slug}` : null;
    const handleCopyPublicLink = async () => {
        if (!publicUrl) return;
        try {
            await navigator.clipboard.writeText(publicUrl);
            setCopiedLink(true);
            window.setTimeout(() => setCopiedLink(false), 1800);
        } catch {
            // ignore clipboard errors
        }
    };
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
                actions={publicUrl ? (
                    <button
                        type="button"
                        onClick={() => void handleCopyPublicLink()}
                        title="Copia tu enlace público para compartir con tus pacientes"
                        className="agenda-panel-btn-outline inline-flex h-9 items-center gap-1.5 rounded-button border border-(--border) px-3 text-xs font-medium hover:bg-(--bg-subtle)"
                    >
                        {copiedLink ? <IconCheck size={14} className="text-emerald-600 dark:text-emerald-400" /> : <IconCopy size={14} />}
                        {copiedLink ? 'Link de reservas copiado' : 'Copiar link de reservas'}
                    </button>
                ) : null}
            />

            {!loadError && !profile?.isPublished && <AgendaOnboardingRail className="mb-4" />}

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

                    {/* Layout mesa de trabajo: izquierda "Ahora y hoy", derecha "Pendientes + Pulso del mes" */}
                    <div className="grid gap-4 lg:grid-cols-3 lg:items-start">
                        <div className="grid gap-4 lg:col-span-2 min-w-0">
                    {/* Ahora y hoy */}
                    <section className="agenda-home-surface min-w-0 rounded-2xl border p-4 sm:p-5" aria-labelledby="home-today">
                        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                            <h2 id="home-today" className="font-semibold agenda-home-fg">Ahora y hoy</h2>
                            <Link href="/panel/agenda" className="inline-flex items-center gap-1 text-sm font-semibold agenda-home-accent">
                                Ver agenda <IconChevronRight size={15} aria-hidden />
                            </Link>
                        </div>
                        {loading ? (
                            <p className="py-3 text-sm agenda-home-muted" role="status">Cargando tu día…</p>
                        ) : appointments === null ? (
                            <p className="py-3 text-sm agenda-home-muted">No pudimos cargar tus citas. Puedes consultarlas en Agenda.</p>
                        ) : today.length === 0 ? (
                            <div className="py-1">
                                <p className="text-sm agenda-home-muted">
                                    {upcomingAppts.length > 0
                                        ? `Día despejado. Próximas citas (${upcomingWeek}):`
                                        : 'No tienes citas programadas por ahora.'}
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
                            <div className="flex flex-col gap-3">
                                {/* Tarjeta destacada: Próxima cita */}
                                {nextTodayAppt && (() => {
                                    const isNow = new Date(nextTodayAppt.startsAt).getTime() <= now && new Date(nextTodayAppt.endsAt).getTime() > now;
                                    const hasPrice = Boolean(nextTodayAppt.price) && Number(nextTodayAppt.price) > 0;
                                    const payChip = !hasPrice ? null : nextTodayAppt.paymentStatus === 'paid' ? 'Pagado' : nextTodayAppt.paymentStatus === 'partial' ? 'Abono' : 'Por pagar';
                                    return (
                                        <div
                                            className="rounded-xl border p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3"
                                            style={{ borderColor: 'var(--accent)', background: 'color-mix(in srgb, var(--accent-soft) 45%, var(--surface))' }}
                                        >
                                            <Link href={`/panel/agenda?appt=${nextTodayAppt.id}`} className="min-w-0 flex-1">
                                                <p className="text-[11px] font-semibold uppercase tracking-wide agenda-home-accent">
                                                    {isNow ? 'En curso ahora' : 'Próxima cita'} · {timeLabel(nextTodayAppt.startsAt)}
                                                </p>
                                                <p className="mt-0.5 truncate text-base font-bold agenda-home-fg flex items-center gap-1.5">
                                                    {nextTodayAppt.clientConfirmedAt && <IconCheck size={15} className="shrink-0 text-emerald-600 dark:text-emerald-400" title="Confirmó asistencia" aria-label="Confirmó asistencia" />}
                                                    <span className="truncate">{nextTodayAppt.clientName || 'Cita'}</span>
                                                </p>
                                                <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs agenda-home-muted">
                                                    {nextTodayAppt.modality === 'online' ? <IconVideo size={13} aria-hidden /> : nextTodayAppt.modality === 'presential' ? <IconMapPin size={13} aria-hidden /> : null}
                                                    <span>{[nextTodayAppt.service?.name, statusChip[nextTodayAppt.status] ?? nextTodayAppt.status].filter(Boolean).join(' · ')}</span>
                                                    {payChip && (
                                                        <span className="rounded px-1.5 py-0.5 text-[10px] font-semibold" style={{ background: nextTodayAppt.paymentStatus === 'paid' ? 'var(--accent-soft)' : 'var(--color-warning-subtle)', color: nextTodayAppt.paymentStatus === 'paid' ? 'var(--accent-ink)' : 'var(--color-warning)' }}>
                                                            {payChip}
                                                        </span>
                                                    )}
                                                </p>
                                            </Link>
                                            <div className="flex items-center gap-2 shrink-0">
                                                {nextTodayAppt.modality === 'online' && nextTodayAppt.meetingUrl ? (
                                                    <a href={nextTodayAppt.meetingUrl} target="_blank" rel="noopener noreferrer" className="agenda-panel-btn-accent inline-flex h-9 items-center gap-1.5 rounded-button px-3.5 text-xs font-semibold">
                                                        <IconVideo size={14} aria-hidden /> Unirse
                                                    </a>
                                                ) : (
                                                    <button
                                                        type="button"
                                                        onClick={() => runAction(setStatus(nextTodayAppt, 'completed', `${nextTodayAppt.clientName || 'Cita'}: asistió`))}
                                                        className="agenda-panel-btn-accent inline-flex h-9 items-center gap-1.5 rounded-button px-3.5 text-xs font-semibold"
                                                    >
                                                        <IconCheck size={14} aria-hidden /> Asistió
                                                    </button>
                                                )}
                                            </div>
                                        </div>
                                    );
                                })()}

                                {restOfToday.length > 0 && (
                                    <ol className="relative">
                                        {restOfToday.map((appt) => {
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
                                            return (
                                                <li key={appt.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-(--border) py-2.5 first:border-t-0">
                                                    <span className="w-12 shrink-0 text-sm font-bold tabular-nums agenda-home-fg">{timeLabel(appt.startsAt)}</span>
                                                    <Link href={`/panel/agenda?appt=${appt.id}`} className="min-w-0 flex-1">
                                                        <p className="truncate text-sm font-semibold agenda-home-fg flex items-center gap-1">
                                                            {appt.clientConfirmedAt && <IconCheck size={13} className="shrink-0 text-emerald-600 dark:text-emerald-400" title="Confirmó asistencia" aria-label="Confirmó asistencia" />}
                                                            <span className="truncate">{appt.clientName || 'Cita'}</span>
                                                        </p>
                                                        <p className="truncate text-xs agenda-home-muted flex items-center gap-1">
                                                            {appt.modality === 'online' ? <IconVideo size={12} aria-hidden /> : appt.modality === 'presential' ? <IconMapPin size={12} aria-hidden /> : null}
                                                            <span className="truncate">{[appt.service?.name, statusChip[appt.status] ?? appt.status].filter(Boolean).join(' · ')}</span>
                                                            {payChip && (
                                                                <span className="ml-1 shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold" style={{ background: appt.paymentStatus === 'paid' ? 'var(--accent-soft)' : 'var(--color-warning-subtle)', color: appt.paymentStatus === 'paid' ? 'var(--accent-ink)' : 'var(--color-warning)' }}>
                                                                    {payChip}
                                                                </span>
                                                            )}
                                                        </p>
                                                    </Link>
                                                    {unpaid && !open ? (
                                                        <Link href={`/panel/agenda?appt=${appt.id}`} className="agenda-panel-btn-outline inline-flex h-8 items-center gap-1 rounded-button border border-(--border) px-2.5 text-xs font-medium agenda-home-fg hover:bg-(--bg-subtle)">
                                                            <IconCash size={13} aria-hidden /> Cobrar
                                                        </Link>
                                                    ) : open ? (
                                                        <button type="button" onClick={() => runAction(setStatus(appt, 'completed', `${appt.clientName || 'Cita'}: asistió`))} className="agenda-panel-btn-outline inline-flex h-8 items-center gap-1 rounded-button border border-(--border) px-2.5 text-xs font-medium agenda-home-fg hover:bg-(--bg-subtle)">
                                                            <IconCheck size={13} aria-hidden /> Asistió
                                                        </button>
                                                    ) : appt.status === 'completed' ? (
                                                        <Link href="/panel/agenda?new=1" className="agenda-panel-btn-outline inline-flex h-8 items-center gap-1 rounded-button border border-(--border) px-2.5 text-xs font-medium agenda-home-muted hover:bg-(--bg-subtle)">
                                                            Re-agendar
                                                        </Link>
                                                    ) : null}
                                                </li>
                                            );
                                        })}
                                    </ol>
                                )}
                                {upcomingWeek > 0 && (
                                    <p className="text-xs agenda-home-muted">Después de hoy: {upcomingWeek} {upcomingWeek === 1 ? 'cita' : 'citas'} en los próximos 7 días.</p>
                                )}
                            </div>
                        )}
                    </section>
                        </div>

                        <div className="grid gap-4 min-w-0">
                    {/* Pendientes (solo si hay) */}
                    {!loading && attention.length > 0 && (
                        <section className="agenda-home-surface min-w-0 rounded-2xl border p-4" aria-labelledby="home-attention">
                            <h2 id="home-attention" className="mb-1 flex items-center gap-2 text-sm font-semibold agenda-home-fg">
                                Pendientes
                                <span className="rounded-full bg-(--accent-soft) px-2 py-0.5 text-[11px] font-bold text-(--accent-ink)">{attention.length}</span>
                            </h2>
                            <ul>
                                {attention.slice(0, 3).map((item) => {
                                    const Icon = attentionIcon[item.kind];
                                    return (
                                        <li key={item.key} className="flex items-center gap-2.5 border-t border-(--border) py-2.5 first:border-t-0">
                                            <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-(--accent-soft) text-(--accent-ink)">
                                                <Icon size={14} aria-hidden />
                                            </span>
                                            <Link href={item.href} className="min-w-0 flex-1">
                                                <p className="truncate text-xs font-semibold agenda-home-fg">{item.title}</p>
                                                <p className="truncate text-[11px] agenda-home-muted">{item.detail}</p>
                                            </Link>
                                            <button
                                                type="button"
                                                onClick={() => runAction(item.action)}
                                                className="agenda-panel-btn-accent inline-flex h-8 shrink-0 items-center gap-1 rounded-button px-2.5 text-[11px] font-semibold"
                                            >
                                                {item.actionLabel}
                                            </button>
                                        </li>
                                    );
                                })}
                            </ul>
                            {attention.length > 3 && (
                                <Link href="/panel/agenda" className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold agenda-home-accent">
                                    Ver los {attention.length} pendientes <IconChevronRight size={13} aria-hidden />
                                </Link>
                            )}
                        </section>
                    )}

                    {/* Pulso del mes */}
                    <section className="agenda-home-surface min-w-0 rounded-2xl border p-4 sm:p-5" aria-labelledby="home-month">
                        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                            <h2 id="home-month" className="text-sm font-semibold agenda-home-fg">Pulso del mes</h2>
                            <Link href="/panel/analytics" className="inline-flex items-center gap-1 text-xs font-semibold agenda-home-accent">
                                <IconChartBar size={14} aria-hidden /> Estadísticas
                            </Link>
                        </div>
                        <dl className="grid grid-cols-2 gap-2.5">
                            <div className="rounded-xl border border-(--border) p-2.5">
                                <dt className="text-[11px] agenda-home-muted">Citas</dt>
                                <dd className="text-xl font-bold tracking-tight agenda-home-fg">{loading ? '—' : (stats?.thisMonthAppointments ?? 0)}</dd>
                            </div>
                            <div className="rounded-xl border border-(--border) p-2.5">
                                <dt className="text-[11px] agenda-home-muted">{vocab.Clients}</dt>
                                <dd className="text-xl font-bold tracking-tight agenda-home-fg">{loading ? '—' : (stats?.activeClients ?? 0)}</dd>
                            </div>
                            {hasProAccess && (
                                <>
                                    <div className="col-span-2 rounded-xl border border-(--border) p-3">
                                        <dt className="text-[11px] agenda-home-muted">Ingresos</dt>
                                        <dd className="text-2xl font-bold tracking-tight agenda-home-fg break-words">{loading ? '—' : formatClp(stats?.thisMonthRevenue ?? 0)}</dd>
                                        <dd className="mt-1"><RevenueTrend current={stats?.thisMonthRevenue ?? 0} prev={stats?.lastMonthRevenue ?? 0} loading={loading} /></dd>
                                    </div>
                                    {(stats?.pendingPayments ?? 0) > 0 && (
                                        <Link href="/panel/cobros" className="col-span-2 rounded-xl border border-(--color-warning-border) bg-(--color-warning-subtle) p-3 transition-opacity hover:opacity-90">
                                            <dt className="text-[11px] font-medium agenda-home-muted flex items-center justify-between gap-1">
                                                <span>Por cobrar</span>
                                                <IconChevronRight size={14} className="agenda-home-accent" aria-hidden />
                                            </dt>
                                            <dd className="text-lg font-bold tracking-tight agenda-home-fg">{formatClp(stats?.pendingPayments ?? 0)}</dd>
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
                </div>
            )}
        </div>
    );
}
