'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
    IconAlertTriangle,
    IconArrowRight,
    IconBuildingBank,
    IconCalendarEvent,
    IconChevronRight,
    IconExternalLink,
    IconQrcode,
    IconReceipt,
    IconTicket,
} from '@tabler/icons-react';
import { fmtTodayLabel } from '@simple/utils';
import { usePanelFormatters } from '@simple/auth';
import {
    PanelButton,
    PanelCard,
    PanelInstallAppCard,
    PanelPageHeader,
    PanelStatusBadge,
    SkeletonCard,
    SkeletonList,
} from '@simple/ui/panel';
import { TicketsOnboardingRail } from '@/components/panel/tickets-onboarding-rail';
import { fetchTicketsOverview, type OrganizerOverviewResponse } from '@/lib/tickets-api';
import { eventStatusLabel, formatClp, formatShortDate, plural } from '@/lib/format';

type AttentionTask = {
    key: string;
    title: string;
    detail: string;
    actionLabel: string;
    href: string;
    tone: 'warning' | 'info';
};

export default function TicketsPanelDashboardPage() {
    const fmt = usePanelFormatters();
    const [data, setData] = useState<OrganizerOverviewResponse | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let active = true;
        void fetchTicketsOverview()
            .then((res) => {
                if (!active) return;
                setData(res);
                setError(null);
            })
            .catch((err) => {
                if (!active) return;
                setError(err instanceof Error ? err.message : 'Error cargando tu panel.');
            })
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => { active = false; };
    }, []);

    if (loading) {
        return (
            <div className="space-y-6">
                <PanelPageHeader title="Inicio" description="Cargando resumen de tu productora…" />
                <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
                    <SkeletonCard />
                    <SkeletonCard />
                    <SkeletonCard />
                    <SkeletonCard />
                </div>
                <SkeletonList count={3} />
            </div>
        );
    }

    if (error || !data) {
        return (
            <div className="rounded-2xl border border-(--color-error-border) bg-(--color-error-bg) p-5 text-sm text-(--color-error-text)">
                {error ?? 'No pudimos cargar tu resumen.'}
            </div>
        );
    }

    const activeEvents = data.events.filter((e) => e.status === 'published' || e.status === 'sold_out');
    const draftEvents = data.events.filter((e) => e.status === 'draft');
    const upcomingEvents = data.events.slice(0, 6);
    const todayLabel = fmtTodayLabel(fmt.timezone || 'America/Santiago');

    const attentionTasks: AttentionTask[] = [];
    if (!data.payment.connected) {
        attentionTasks.push({
            key: 'mp-connect',
            title: 'Conecta Mercado Pago para ventas pagadas',
            detail: 'Sin comisión SimpleTickets ($0). Los pagos de tus entradas llegan directo a tu cuenta.',
            actionLabel: 'Conectar Mercado Pago',
            href: '/panel/configuracion#pagos',
            tone: 'warning',
        });
    } else if (!data.runtime.readyForPaidSales && data.runtime.blockers[0]) {
        attentionTasks.push({
            key: 'runtime-blocker',
            title: 'Revisa configuración de pasarela',
            detail: data.runtime.blockers[0],
            actionLabel: 'Ver configuración',
            href: '/panel/configuracion#pagos',
            tone: 'warning',
        });
    }

    if (draftEvents.length > 0) {
        attentionTasks.push({
            key: 'draft-events',
            title: `Tienes ${plural(draftEvents.length, 'evento')} en borrador`,
            detail: `Último borrador: ${draftEvents[0].title}`,
            actionLabel: 'Revisar y publicar',
            href: `/panel/eventos/${encodeURIComponent(draftEvents[0].id)}`,
            tone: 'info',
        });
    }

    return (
        <div className="space-y-6">
            <PanelPageHeader
                title="Inicio"
                description={`${data.organizer.displayName} · ${todayLabel}`}
                actions={
                    <Link href="/panel/eventos">
                        <PanelButton variant="secondary" size="sm">
                            <IconTicket size={16} />
                            Ver eventos
                        </PanelButton>
                    </Link>
                }
            />

            <TicketsOnboardingRail />

            <PanelInstallAppCard
                appName="SimpleTickets"
                storageKey="simpletickets:install-card-snoozed-until"
            />

            {/* Requiere tu atención */}
            {attentionTasks.length > 0 ? (
                <PanelCard size="md" className="space-y-3">
                    <div className="flex items-center justify-between">
                        <h2 className="text-base font-semibold text-(--fg)">Requiere tu atención</h2>
                        <span className="tickets-nums text-xs font-medium text-(--fg-muted)">
                            {plural(attentionTasks.length, 'pendiente')}
                        </span>
                    </div>
                    <div className="divide-y divide-(--border)">
                        {attentionTasks.map((task) => (
                            <div
                                key={task.key}
                                className="flex flex-col gap-3 py-3 first:pt-1 last:pb-1 sm:flex-row sm:items-center sm:justify-between"
                            >
                                <div className="flex items-start gap-3">
                                    <div
                                        className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
                                            task.tone === 'warning'
                                                ? 'bg-(--color-warning-bg) text-(--color-warning-text)'
                                                : 'bg-(--accent-soft) text-(--accent-ink)'
                                        }`}
                                    >
                                        {task.tone === 'warning' ? <IconBuildingBank size={16} /> : <IconAlertTriangle size={16} />}
                                    </div>
                                    <div className="min-w-0">
                                        <p className="text-sm font-semibold text-(--fg)">{task.title}</p>
                                        <p className="mt-0.5 text-xs text-(--fg-muted)">{task.detail}</p>
                                    </div>
                                </div>
                                <Link href={task.href} className="shrink-0">
                                    <PanelButton variant="secondary" size="sm">
                                        {task.actionLabel}
                                        <IconChevronRight size={14} />
                                    </PanelButton>
                                </Link>
                            </div>
                        ))}
                    </div>
                </PanelCard>
            ) : null}

            {/* KPIs */}
            <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
                <Link href="/panel/eventos" className="block group">
                    <PanelCard className="p-4 transition group-hover:border-(--border-strong)">
                        <p className="text-xs font-medium text-(--fg-muted)">Eventos activos</p>
                        <p className="tickets-nums mt-1 text-2xl font-semibold text-(--fg)">{activeEvents.length}</p>
                        <p className="tickets-nums mt-1 text-xs text-(--fg-muted)">{data.events.length} eventos totales</p>
                    </PanelCard>
                </Link>
                <Link href="/panel/asistentes" className="block group">
                    <PanelCard className="p-4 transition group-hover:border-(--border-strong)">
                        <p className="text-xs font-medium text-(--fg-muted)">Entradas vendidas</p>
                        <p className="tickets-nums mt-1 text-2xl font-semibold text-(--fg)">{data.summary.paidTickets}</p>
                        <p className="tickets-nums mt-1 text-xs text-(--fg-muted)">{data.summary.paidOrders} {data.summary.paidOrders === 1 ? 'orden pagada' : 'órdenes pagadas'}</p>
                    </PanelCard>
                </Link>
                <Link href="/panel/ventas" className="block group">
                    <PanelCard className="p-4 transition group-hover:border-(--border-strong)">
                        <p className="text-xs font-medium text-(--fg-muted)">Recaudación bruta</p>
                        <p className="tickets-nums mt-1 text-2xl font-semibold text-(--fg)">{formatClp(data.summary.paidGross)}</p>
                        <p className="tickets-nums mt-1 text-xs text-(--fg-muted)">
                            Pasarela MP: {formatClp(data.summary.providerFees)} · Simple: $0
                        </p>
                    </PanelCard>
                </Link>
                <Link href="/panel/reportes" className="block group">
                    <PanelCard className="p-4 transition group-hover:border-(--border-strong)">
                        <p className="text-xs font-medium text-(--fg-muted)">Neto organizador</p>
                        <p className="tickets-nums mt-1 text-2xl font-semibold text-(--accent-ink)">{formatClp(data.summary.netCollected)}</p>
                        <p className="tickets-nums mt-1 text-xs text-(--fg-muted)">
                            Devoluciones: {formatClp(data.summary.refundedTotal)}
                        </p>
                    </PanelCard>
                </Link>
            </div>

            {/* Próximos eventos */}
            <PanelCard className="p-5">
                <div className="mb-4 flex items-center justify-between">
                    <div>
                        <h2 className="text-base font-semibold text-(--fg)">Tus eventos</h2>
                        <p className="text-xs text-(--fg-muted)">Accede rápido al scanner de puerta, cartelera pública o edición.</p>
                    </div>
                    <Link href="/panel/eventos" className="inline-flex items-center gap-1 text-xs font-semibold text-(--accent-ink)">
                        <span className="whitespace-nowrap">Ver todos</span> <IconArrowRight size={14} />
                    </Link>
                </div>

                {upcomingEvents.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-(--border) p-8 text-center">
                        <IconCalendarEvent size={28} className="mx-auto mb-2 text-(--fg-muted)" />
                        <p className="text-sm font-medium text-(--fg)">Aún no has creado eventos</p>
                        <p className="mt-1 text-xs text-(--fg-muted)">
                            Crea tu primer evento en borrador, configura tus entradas y publícalo cuando estés listo.
                        </p>
                        <Link href="/panel/eventos/nuevo" className="mt-4 inline-block">
                            <PanelButton variant="accent" size="sm">Crear primer evento</PanelButton>
                        </Link>
                    </div>
                ) : (
                    <div className="divide-y divide-(--border)">
                        {upcomingEvents.map((event) => {
                            const statusTone =
                                event.status === 'published'
                                    ? 'success'
                                    : event.status === 'sold_out'
                                        ? 'warning'
                                        : event.status === 'cancelled'
                                            ? 'danger'
                                            : 'neutral';

                            return (
                                <div key={event.id} className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                                    <div className="min-w-0">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span className="truncate text-sm font-semibold text-(--fg)">{event.title}</span>
                                            <PanelStatusBadge label={eventStatusLabel(event.status)} tone={statusTone} size="sm" />
                                        </div>
                                        <p className="tickets-nums mt-1 text-xs text-(--fg-muted)">
                                            {formatShortDate(event.startsAt, event.timezone)} · {event.venueName} · {event.ticketsSold} vendidas ({formatClp(event.grossSales)})
                                        </p>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-2">
                                        {event.status === 'published' || event.status === 'sold_out' ? (
                                            <Link href={`/evento/${encodeURIComponent(event.slug)}`} target="_blank">
                                                <PanelButton variant="secondary" size="sm">
                                                    <IconExternalLink size={14} />
                                                    Página pública
                                                </PanelButton>
                                            </Link>
                                        ) : null}
                                        <Link href={`/panel/accesos?eventId=${encodeURIComponent(event.id)}`}>
                                            <PanelButton variant="secondary" size="sm">
                                                <IconQrcode size={14} />
                                                Puerta
                                            </PanelButton>
                                        </Link>
                                        <Link href={`/panel/eventos/${encodeURIComponent(event.id)}`}>
                                            <PanelButton variant="primary" size="sm">Gestionar</PanelButton>
                                        </Link>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </PanelCard>

            {/* Quick links */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <Link href="/panel/ventas" className="rounded-2xl border border-(--border) bg-(--surface) p-4 transition hover:border-(--border-strong)">
                    <IconReceipt size={20} className="text-(--accent-ink)" />
                    <p className="mt-2 text-sm font-semibold text-(--fg)">Órdenes y reportes</p>
                    <p className="mt-0.5 text-xs text-(--fg-muted)">Conciliación en vivo, tarifas de pasarela, devoluciones y CSV.</p>
                </Link>
                <Link href="/panel/asistentes" className="rounded-2xl border border-(--border) bg-(--surface) p-4 transition hover:border-(--border-strong)">
                    <IconTicket size={20} className="text-(--accent-ink)" />
                    <p className="mt-2 text-sm font-semibold text-(--fg)">Listado de asistentes</p>
                    <p className="mt-0.5 text-xs text-(--fg-muted)">Busca compradores, reenvía QRs o gestiona ingresos.</p>
                </Link>
                <Link href="/panel/accesos" className="rounded-2xl border border-(--border) bg-(--surface) p-4 transition hover:border-(--border-strong)">
                    <IconQrcode size={20} className="text-(--accent-ink)" />
                    <p className="mt-2 text-sm font-semibold text-(--fg)">Escanear en la puerta</p>
                    <p className="mt-0.5 text-xs text-(--fg-muted)">Escanea QR desde la cámara del teléfono en tiempo real.</p>
                </Link>
            </div>
        </div>
    );
}
