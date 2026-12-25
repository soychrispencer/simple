'use client';

import { useCallback, useEffect, useState } from 'react';
import {
    IconCalendarCheck, IconBuildingBank, IconStar, IconCheck, IconCash, IconChevronRight, IconLink,
} from '@tabler/icons-react';
import Link from 'next/link';
import {
    fetchAgendaAppointments,
    fetchAgendaProfile,
    fetchAgendaReceivables,
    fetchAgendaServices,
    totalReceivables,
    fetchAgendaStats,
    fetchNpsResponses,
    hasAgendaFullAccess,
    markAppointmentPaid,
    patchAppointmentStatus,
    toggleNpsReviewVisibility,
    type AgendaAppointment,
    type AgendaProfile,
    type AgendaReceivable,
    type AgendaService,
    type AgendaStats,
    type NpsResponseRow,
} from '@/lib/agenda-api';
import { SimpleLoading, SimpleTaskList } from '@simple/ui/layout';
import { AGENDA_PRICING, formatClp, fmtTodayLabel, dateKey, todayKey } from '@simple/utils';
import { usePanelFormatters } from '@simple/auth';
import { useAgendaVocab } from '@/components/panel/agenda-vocab-context';
import { PanelHomeAction, PanelHomeHeader, PanelSignalCard, usePanelUndo } from '@simple/ui/panel';
import { appointmentDetail } from '@/components/panel/agenda/agenda-helpers';
import { hasAdvancePaymentMethod } from '@/lib/online-payment';
import { useAgendaBusinessSetup } from '@/hooks/use-agenda-business-setup';
import { setupTasks } from '@/lib/setup-tasks';
import { HomeAppointmentRow, HomeNowCard } from '@/components/panel/home/home-today';
import { HomeStats } from '@/components/panel/home/home-stats';
import { MonthGoalCard } from '@/components/panel/month-goal-card';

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
    const setup = useAgendaBusinessSetup();
    const [stats, setStats] = useState<AgendaStats | null>(null);
    const [profile, setProfile] = useState<AgendaProfile | null>(null);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [appointments, setAppointments] = useState<AgendaAppointment[] | null>(null);
    const [receivables, setReceivables] = useState<AgendaReceivable[] | null>(null);
    const [services, setServices] = useState<AgendaService[]>([]);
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
            const profileRequest = fetchAgendaProfile();
            const [s, p, appts, nps, svcs, due] = await Promise.all([
                fetchAgendaStats(),
                profileRequest,
                fetchAgendaAppointments(new Date(now - 30 * DAY_MS).toISOString(), new Date(now + 60 * DAY_MS).toISOString()).catch(() => null),
                // Las opiniones vienen con Pro.
                profileRequest.then((data) => (data && hasAgendaFullAccess(data) ? fetchNpsResponses() : [])).catch(() => []),
                fetchAgendaServices().catch(() => []),
                fetchAgendaReceivables().then(({ items }) => items).catch(() => null),
            ]);
            setStats(s);
            setProfile(p);
            setAppointments(appts);
            setReviews(nps);
            setServices(svcs);
            setReceivables(due);
        } catch (error) {
            setLoadError(error instanceof Error ? error.message : 'Revisa tu conexión e inténtalo de nuevo.');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void load();
    }, [load]);

    const greeting = profile?.displayName ? `Hola, ${profile.displayName.replace(/^(dra?|prof|psic|lic|sra?)\.?\s+/i, '').split(' ')[0]}` : null;
    const activeTimezone = profile?.timezone || fmt.timezone;
    const dateLabel = fmtTodayLabel(activeTimezone);
    const hasProAccess = profile ? hasAgendaFullAccess(profile) : false;
    const monthlyBookingsUsed = profile?.monthlyBookingsUsed ?? 0;
    const monthlyBookingsLimit = profile?.monthlyBookingsLimit ?? AGENDA_PRICING.free.monthlyBookings;

    const timeLabel = (iso: string) => new Intl.DateTimeFormat('es-CL', { timeZone: activeTimezone, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso));
    const dayLabel = (iso: string) => new Intl.DateTimeFormat('es-CL', { timeZone: activeTimezone, weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(iso));

    const weekdayLabel = (iso: string) => new Intl.DateTimeFormat('es-CL', { timeZone: activeTimezone, weekday: 'short', day: 'numeric' }).format(new Date(iso));

    const replaceAppointment = (updated: AgendaAppointment) => {
        setAppointments((prev) => prev?.map((item) => (item.id === updated.id ? { ...item, ...updated } : item)) ?? prev);
    };

    /** Después de marcar algo, los números del mes se ponen al día solos. */
    const refreshNumbers = () => {
        void fetchAgendaStats().then(setStats, () => undefined);
        void fetchAgendaReceivables().then(({ items }) => setReceivables(items), () => undefined);
    };

    const runAction = (action: Undoable) => {
        setActionError('');
        action.apply();
        undo.run({
            message: action.message,
            revert: action.revert,
            commit: async () => {
                const result = await action.commit();
                if (result.ok) refreshNumbers();
                return result;
            },
        });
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
    const todayDate = todayKey(activeTimezone);
    const today = (appointments ?? [])
        .filter((appt) => appt.status !== 'cancelled' && dateKey(new Date(appt.startsAt), activeTimezone) === todayDate)
        .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    const nextTodayAppt = today.find((appt) => (appt.status === 'pending' || appt.status === 'confirmed') && new Date(appt.endsAt).getTime() > now) ?? null;
    const laterToday = today.filter((appt) => appt.id !== nextTodayAppt?.id && new Date(appt.endsAt).getTime() > now);
    const earlierToday = today.filter((appt) => new Date(appt.endsAt).getTime() <= now);
    const peopleToday = today.filter((appt) => appt.status !== 'no_show').length;
    const leftToday = (nextTodayAppt ? 1 : 0) + laterToday.filter((appt) => appt.status === 'pending' || appt.status === 'confirmed').length;
    // «Atendiste» solo si ya marcó a todos: antes no sabemos quién vino.
    const allAttended = peopleToday > 0 && today.every((appt) => appt.status === 'completed' || appt.status === 'no_show');
    // Sin servicio u horario todavía no hay agenda que mostrar: lo primero es dejarla lista.
    const settingUp = !loading && !setup.loading && appointments?.length === 0 && setup.steps.some((step) => (step.id === 'servicios' || step.id === 'horarios') && !step.complete);
    const headline = loading || setup.loading || appointments === null
        ? greeting ?? 'Inicio'
        : settingUp ? 'Deja lista tu agenda'
        : peopleToday === 0
            ? 'Hoy no tienes citas'
            : leftToday === peopleToday
                ? `Hoy atiendes a ${peopleToday} ${peopleToday === 1 ? 'persona' : 'personas'}`
                : leftToday > 0
                    ? `Te ${leftToday === 1 ? 'queda 1 cita' : `quedan ${leftToday} citas`}`
                    : allAttended
                        ? `Hoy atendiste a ${peopleToday} ${peopleToday === 1 ? 'persona' : 'personas'}`
                        : `Hoy tuviste ${peopleToday} ${peopleToday === 1 ? 'cita' : 'citas'}`;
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
                && dateKey(new Date(appt.startsAt), activeTimezone) !== todayDate;
        })
        .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    // ── Bloque de color: la cita que sigue; si no queda ninguna hoy, lo que falta cobrar; si no, la próxima ──
    const toCollect = (receivables ?? []).filter((item) => item.kind !== 'online');
    const amountDue = receivables === null ? null : totalReceivables(receivables);
    const collectFirst = !nextTodayAppt && hasProAccess && (amountDue ?? 0) > 0;
    const nextAppt = !nextTodayAppt && !collectFirst ? upcomingAppts[0] ?? null : null;
    const nextDays = upcomingAppts.filter((appt) => appt.id !== nextAppt?.id).slice(0, 3);
    const markAttended = (appt: AgendaAppointment) => runAction(setStatus(appt, 'completed', `${appt.clientName || 'Cita'}: asistió`));

    return (
        <div className="panel-page container-app min-w-0 max-w-full py-4 pb-6 lg:pt-0 lg:pb-8">
            <PanelHomeHeader
                title={headline}
                description={dateLabel}
                actions={<>
                    {publicUrl ? (
                        <button
                            type="button"
                            onClick={() => void handleCopyPublicLink()}
                            className={copiedLink ? 'simple-chip' : 'simple-round'}
                            aria-label={copiedLink ? 'Enlace copiado' : 'Copiar mi enlace de reservas'}
                            title="Copiar mi enlace de reservas"
                        >
                            {copiedLink ? <><IconCheck size={20} aria-hidden /> Copiado</> : <IconLink size={20} aria-hidden />}
                        </button>
                    ) : null}
                    {/* En celular y tablet, «Nueva» está en la barra de abajo. */}
                    <PanelHomeAction href="/panel/agenda?nueva=1" label="Nueva cita" />
                </>}
            />

            {loadError && (
                <div role="alert" className="simple-notice simple-notice--error">
                    <span>No se pudo cargar el resumen: {loadError}</span>
                    <button type="button" className="font-semibold underline" onClick={() => void load()}>Reintentar</button>
                </div>
            )}

            {!loadError && (
                <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-3 lg:items-start">
                    <div className="grid min-w-0 grid-cols-1 gap-4 lg:col-span-2">
                        {actionError && <p role="alert" className="simple-notice simple-notice--error">{actionError}</p>}

                        {!loading && profile?.requiresAdvancePayment && !hasAdvancePaymentMethod(profile) && (
                            <div role="alert" className="simple-notice">
                                <span className="min-w-0 flex-1">
                                    <strong>Pides pago anticipado, pero no hay cómo pagarte.</strong> Las reservas nuevas quedan por confirmar.
                                </span>
                                <Link href="/panel/cobros/como-te-pagan" className="inline-flex items-center gap-1 font-semibold">
                                    Activar un medio de pago <IconChevronRight size={16} aria-hidden />
                                </Link>
                            </div>
                        )}

                        {loading || setup.loading ? (
                            <div className="simple-card flex justify-center py-16"><SimpleLoading label="Cargando tu día" /></div>
                        ) : appointments === null ? (
                            <p className="simple-notice">No pudimos cargar tus citas. Puedes verlas en Agenda.</p>
                        ) : (
                            <>
                                {nextTodayAppt ? (
                                    <HomeNowCard appt={nextTodayAppt} services={services} now={now} when={timeLabel(nextTodayAppt.startsAt)} onAttended={() => markAttended(nextTodayAppt)} />
                                ) : collectFirst ? (
                                    <PanelSignalCard
                                        title="Te falta cobrar"
                                        value={formatClp(amountDue ?? 0)}
                                        detail={toCollect.length === 1 ? `De ${toCollect[0].clientName || 'una cita'}` : `De ${toCollect.length} citas`}
                                        action={{ href: '/panel/cobros', label: 'Cobrar' }}
                                    />
                                ) : nextAppt ? (
                                    <PanelSignalCard
                                        title={`Tu próxima cita, ${dayLabel(nextAppt.startsAt)}`}
                                        value={timeLabel(nextAppt.startsAt)}
                                        detail={`${nextAppt.clientName || 'Cita'}, ${appointmentDetail(nextAppt, services)}`}
                                        action={{ href: `/panel/agenda?appt=${nextAppt.id}`, label: 'Ver cita' }}
                                    />
                                ) : settingUp ? null : (
                                    <PanelSignalCard
                                        title="Agenda libre"
                                        value="Llena tu semana"
                                        detail={publicUrl ? 'Comparte tu enlace y te reservan solos' : 'Anota tu próxima cita'}
                                        action={publicUrl
                                            ? { onClick: () => void handleCopyPublicLink(), label: copiedLink ? 'Enlace copiado' : 'Copiar mi enlace' }
                                            : { href: '/panel/agenda?nueva=1', label: 'Nueva cita' }}
                                    />
                                )}

                                {setup.steps.length > 0 && !setup.setupComplete && (
                                    <SimpleTaskList title={settingUp ? 'Para empezar a atender' : 'Te falta'} tasks={setupTasks(settingUp ? setup.steps : setup.steps.filter((step) => !step.complete))} LinkComponent={Link} />
                                )}

                                {laterToday.length > 0 && (
                                    <section className="simple-card px-5 py-2" aria-label="Más tarde hoy">
                                        <ol>
                                            {laterToday.map((appt) => (
                                                <HomeAppointmentRow key={appt.id} appt={appt} services={services} when={timeLabel(appt.startsAt)} clientLabel={vocab.client} />
                                            ))}
                                        </ol>
                                    </section>
                                )}

                            </>
                        )}

                        {!loading && attention.length > 0 && (
                            <section className="simple-card px-5 pb-2 pt-5" aria-labelledby="home-attention">
                                <div className="mb-1 flex items-baseline justify-between gap-3">
                                    <h2 id="home-attention" className="text-xl font-semibold tracking-tight">Pendientes</h2>
                                    {attention.length > 3 ? <Link href="/panel/agenda" className="text-sm text-(--fg-muted)">Ver los {attention.length}</Link> : null}
                                </div>
                                <ul>
                                    {attention.slice(0, 3).map((item) => {
                                        const Icon = attentionIcon[item.kind];
                                        return (
                                            <li key={item.key} className="simple-row">
                                                <Link href={item.href} className="simple-row__main">
                                                    <span className="simple-row__icon"><Icon size={20} aria-hidden /></span>
                                                    <span className="min-w-0 flex-1">
                                                        <span className="simple-row__title simple-row__title--wrap">{item.title}</span>
                                                        <span className="simple-row__detail">{item.detail}</span>
                                                    </span>
                                                </Link>
                                                <button type="button" onClick={() => runAction(item.action)} className="simple-chip">{item.actionLabel}</button>
                                            </li>
                                        );
                                    })}
                                </ul>
                            </section>
                        )}

                        {!loading && earlierToday.length > 0 && (
                            <section className="simple-card px-5 pb-2 pt-5" aria-labelledby="home-earlier">
                                <h2 id="home-earlier" className="mb-1 text-xl font-semibold tracking-tight">Más temprano</h2>
                                <ol>
                                    {earlierToday.map((appt) => (
                                        <HomeAppointmentRow key={appt.id} appt={appt} services={services} when={timeLabel(appt.startsAt)} past clientLabel={vocab.client} onAttended={markAttended} />
                                    ))}
                                </ol>
                            </section>
                        )}

                        {!loading && nextDays.length > 0 && (
                            <section className="simple-card px-5 pb-2 pt-5" aria-labelledby="home-upcoming">
                                <h2 id="home-upcoming" className="mb-1 text-xl font-semibold tracking-tight">Próximos días</h2>
                                <ol>
                                    {nextDays.map((appt) => (
                                        <HomeAppointmentRow
                                            key={appt.id}
                                            appt={appt}
                                            services={services}
                                            when={<><span className="block font-normal text-(--fg-muted)">{weekdayLabel(appt.startsAt)}</span>{timeLabel(appt.startsAt)}</>}
                                            whenText={`${dayLabel(appt.startsAt)} a las ${timeLabel(appt.startsAt)}`}
                                            clientLabel={vocab.client}
                                        />
                                    ))}
                                </ol>
                            </section>
                        )}
                    </div>

                    <div className="grid min-w-0 grid-cols-1 gap-4">
                        {settingUp ? null : <HomeStats stats={stats} amountDue={amountDue} hideAmountDue={collectFirst} loading={loading} hasProAccess={hasProAccess} clientsLabel={vocab.Clients}>
                            <MonthGoalCard
                                goal={stats?.monthGoal}
                                hasProAccess={hasProAccess}
                                loading={loading}
                                onSaved={() => void fetchAgendaStats().then(setStats, () => undefined)}
                            />
                        </HomeStats>}

                        {profile && !hasProAccess && (
                            <Link href="/panel/configuracion/plan" className="simple-stat">
                                <span className="font-semibold">Plan Gratis: {monthlyBookingsUsed} de {monthlyBookingsLimit} citas</span>
                                <progress className="simple-progress" value={monthlyBookingsUsed} max={monthlyBookingsLimit || 1} aria-label="Citas usadas este mes" />
                                <span className="simple-stat__label">Activar Pro</span>
                            </Link>
                        )}

                    </div>
                </div>
            )}
        </div>
    );
}
