'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { IconExternalLink, IconSearch } from '@tabler/icons-react';
import { AGENDA_PLAN_CATALOG, formatAgendaProMonthlyPrice, formatAgendaTeamsMonthlyPrice } from '@simple/utils';
import { ModernSelect } from '@simple/ui';
import {
    PanelButton,
    PanelCard,
    PanelEmptyState,
    PanelList,
    PanelListHeader,
    PanelListRow,
    PanelNotice,
    PanelPageHeader,
    PanelStatCard,
    PanelStatusBadge,
    SkeletonList,
    PanelScrollModal,
} from '@simple/ui/panel';
import {
    deleteAdminAgendaProfile,
    fetchAdminAgendaSubscriptions,
    type AdminAgendaSubscription,
    type AdminSessionUser,
} from '@/lib/api';
import { agendaPlanOrigin, agendaPlanOriginLabel, agendaPlanOriginTone } from '@/lib/plan-origin';

function planPriceLabel(plan: (typeof AGENDA_PLAN_CATALOG)[keyof typeof AGENDA_PLAN_CATALOG]) {
    if (plan.id === 'pro') return formatAgendaProMonthlyPrice();
    if (plan.id === 'enterprise') return formatAgendaTeamsMonthlyPrice();
    if (plan.id === 'free') return 'Siempre gratis';
    return '';
}

function planNameLabel(item: AdminAgendaSubscription) {
    if (item.status === 'trial') return 'Prueba Pro';
    if (item.status === 'expired') return 'Gratis';
    if (item.plan === 'enterprise') return 'Negocios';
    if (item.plan === 'pro' || item.plan === 'pro_plus') return 'Pro';
    return 'Gratis';
}

const VISIBLE_CATALOG_PLANS = [
    AGENDA_PLAN_CATALOG.free,
    AGENDA_PLAN_CATALOG.pro,
    AGENDA_PLAN_CATALOG.business,
];

const STATUS_FILTER_OPTIONS = [
    { value: 'all', label: 'Todos los estados' },
    { value: 'active', label: 'Pagados (Pro / Negocios)' },
    { value: 'trial', label: 'Prueba Pro' },
    { value: 'free', label: 'Gratis / vencidos' },
    { value: 'orphan', label: 'Sin usuario (huérfanos)' },
];

function isOrphanProfile(item: AdminAgendaSubscription): boolean {
    return !item.userEmail?.trim();
}

export function AdminAgendaPlansDashboard({ user }: { user: AdminSessionUser }) {
    const [subscriptions, setSubscriptions] = useState<AdminAgendaSubscription[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [query, setQuery] = useState('');
    const [statusFilter, setStatusFilter] = useState('all');
    const [deleteTarget, setDeleteTarget] = useState<AdminAgendaSubscription | null>(null);
    const [deleteSlugInput, setDeleteSlugInput] = useState('');
    const [deleting, setDeleting] = useState(false);

    const load = useCallback(async () => {
        setLoading(true);
        setError('');
        try {
            setSubscriptions(await fetchAdminAgendaSubscriptions());
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No se pudieron cargar las cuentas de Agenda.');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { void load(); }, [load]);

    const openDeleteDialog = (item: AdminAgendaSubscription) => {
        setDeleteTarget(item);
        setDeleteSlugInput('');
        setError('');
    };

    const confirmDeleteProfile = async () => {
        if (!deleteTarget) return;
        setDeleting(true);
        setError('');
        try {
            await deleteAdminAgendaProfile(deleteTarget.profileId, deleteSlugInput.trim());
            setSubscriptions((current) => current.filter((row) => row.profileId !== deleteTarget.profileId));
            setDeleteTarget(null);
            setDeleteSlugInput('');
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No se pudo eliminar el perfil.');
        } finally {
            setDeleting(false);
        }
    };

    const summary = useMemo(() => ({
        total: subscriptions.length,
        pro: subscriptions.filter((item) => item.status === 'active' && item.plan !== 'enterprise').length,
        negocios: subscriptions.filter((item) => item.status === 'active' && item.plan === 'enterprise').length,
        trial: subscriptions.filter((item) => item.status === 'trial').length,
        free: subscriptions.filter((item) => item.status === 'free' || item.status === 'expired').length,
        orphans: subscriptions.filter(isOrphanProfile).length,
    }), [subscriptions]);

    const filtered = useMemo(() => {
        const q = query.trim().toLowerCase();
        return subscriptions.filter((item) => {
            if (statusFilter === 'active' && item.status !== 'active') return false;
            if (statusFilter === 'trial' && item.status !== 'trial') return false;
            if (statusFilter === 'free' && item.status !== 'free' && item.status !== 'expired') return false;
            if (statusFilter === 'orphan' && !isOrphanProfile(item)) return false;
            if (!q) return true;
            return [item.displayName, item.userName, item.userEmail, item.slug]
                .filter(Boolean)
                .join(' ')
                .toLowerCase()
                .includes(q);
        });
    }, [query, statusFilter, subscriptions]);

    if (user.role !== 'superadmin') {
        return (
            <div className="simple-enter space-y-5">
                <PanelNotice tone="warning">La administración de planes está disponible solo para superadministradores.</PanelNotice>
            </div>
        );
    }

    return (
        <div className="simple-enter space-y-5">
            <PanelPageHeader
                title="Agenda"
                description="El plan de cada cuenta."
                onRefresh={() => void load()}
                refreshing={loading}
            />

            <PanelNotice tone="info">
                Toda cuenta nueva parte con 14 días de Pro y después pasa a Gratis. El plan se cambia desde la ficha de cada persona.
            </PanelNotice>

            <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
                <PanelStatCard label="Cuentas Agenda" value={String(summary.total)} meta="Perfiles registrados" />
                <PanelStatCard label="Pruebas Pro" value={String(summary.trial)} meta="Acceso 14 días" />
                <PanelStatCard label="Pro activos" value={String(summary.pro)} meta={formatAgendaProMonthlyPrice()} />
                <PanelStatCard label="Negocios activos" value={String(summary.negocios)} meta={formatAgendaTeamsMonthlyPrice()} />
            </div>

            {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}

            {summary.orphans > 0 && statusFilter !== 'orphan' ? (
                <PanelNotice tone="warning">
                    Hay {summary.orphans} perfil(es) de SimpleAgenda sin usuario asociado (de cuentas eliminadas).{' '}
                    <button
                        type="button"
                        onClick={() => setStatusFilter('orphan')}
                        className="font-semibold underline"
                    >
                        Verlos
                    </button>
                </PanelNotice>
            ) : null}

            <PanelPageHeader
                as="h2"
                title="Cuentas"
            />

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(220px,1fr)_240px]">
                <label className="relative">
                    <IconSearch className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-(--fg-muted)" size={17} />
                    <input
                        className="form-input pl-10"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Nombre, correo o dirección"
                        aria-label="Buscar cuentas Agenda"
                    />
                </label>
                <ModernSelect value={statusFilter} onChange={setStatusFilter} options={STATUS_FILTER_OPTIONS} ariaLabel="Filtrar por estado de plan" />
            </div>

            <PanelList>
                <PanelListHeader className="gap-3 grid-cols-[minmax(0,1.5fr)_minmax(0,0.6fr)_minmax(0,1fr)_minmax(0,0.9fr)_144px]">
                    <span>Cuenta</span>
                    <span>Plan</span>
                    <span>Estado</span>
                    <span>Perfil público</span>
                    <span />
                </PanelListHeader>
                {loading ? (
                    <PanelListRow className="p-0"><SkeletonList count={5} /></PanelListRow>
                ) : filtered.length === 0 ? (
                    <PanelListRow className="p-5"><PanelEmptyState title="Sin perfiles que coincidan" description="Ajusta los filtros de búsqueda o estado." /></PanelListRow>
                ) : filtered.map((item) => {
                    const orphan = isOrphanProfile(item);
                    return (
                    <PanelListRow key={item.profileId} className="grid grid-cols-1 gap-3 p-4 md:grid-cols-[minmax(0,1.5fr)_minmax(0,0.6fr)_minmax(0,1fr)_minmax(0,0.9fr)_144px] md:items-center">
                        <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                                <p className="truncate font-semibold">{item.displayName || item.userName}</p>
                                {orphan ? <PanelStatusBadge label="Sin usuario" tone="warning" size="sm" /> : null}
                            </div>
                            <p className="truncate text-sm text-(--fg-muted)">
                                {item.userEmail || 'Cuenta eliminada'}, /{item.slug}
                            </p>
                            {item.whatsappExtraCredits ? (
                                <p className="mt-0.5 text-sm font-medium text-(--fg-secondary)">+{item.whatsappExtraCredits} WhatsApp extra</p>
                            ) : null}
                        </div>
                        <p className="text-(--fg-muted)">{planNameLabel(item)}</p>
                        <PanelStatusBadge
                            className="justify-self-start"
                            label={agendaPlanOriginLabel(agendaPlanOrigin(item), item.planExpiresAt)}
                            tone={agendaPlanOriginTone(agendaPlanOrigin(item))}
                        />
                        <div className="text-(--fg-muted)">
                            {item.isPublished ? (
                                <a
                                    href={`https://simpleagenda.app/${item.slug}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 font-medium text-(--fg) hover:underline"
                                >
                                    Publicado <IconExternalLink size={12} />
                                </a>
                            ) : 'Privado'}
                        </div>
                        <div className="grid gap-1.5">
                            {!orphan ? (
                                <Link
                                    href={`/cuentas?vertical=agenda&q=${encodeURIComponent(item.userEmail)}&user=${encodeURIComponent(item.userId)}&tab=subscriptions`}
                                    className="simple-chip simple-chip--soft"
                                >
                                    Gestionar plan
                                </Link>
                            ) : null}
                            <button
                                type="button"
                                onClick={() => openDeleteDialog(item)}
                                className="simple-chip simple-chip--soft text-(--color-error)!"
                            >
                                Eliminar perfil
                            </button>
                        </div>
                    </PanelListRow>
                    );
                })}
            </PanelList>

            <PanelPageHeader as="h2" title="Qué incluye cada plan" className="mb-0! pt-4" />

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                {VISIBLE_CATALOG_PLANS.map((plan) => (
                    <PanelCard key={plan.id} className="flex flex-col p-5">
                        <div className="flex items-start justify-between gap-3">
                            <div>
                                <h2 className="text-xl font-semibold tracking-tight">{plan.name}</h2>
                                <p className="mt-1 text-sm font-medium text-(--fg-secondary)">{planPriceLabel(plan)}</p>
                            </div>
                        </div>
                        <p className="mt-3 text-sm leading-relaxed text-(--fg-muted)">{plan.description}</p>
                        <ul className="mt-4 grid gap-2 text-(--fg-muted)">
                            {plan.features.map((feature) => <li key={feature} className="flex gap-2"><span aria-hidden="true">•</span><span>{feature}</span></li>)}
                        </ul>
                    </PanelCard>
                ))}
            </div>

            {deleteTarget ? (
                <PanelScrollModal
                    title="Eliminar perfil de SimpleAgenda"
                    onClose={() => { if (!deleting) setDeleteTarget(null); }}
                    size="md"
                    footer={(
                        <div className="modal-actions">
                            <PanelButton variant="secondary" onClick={() => setDeleteTarget(null)} disabled={deleting}>
                                Cancelar
                            </PanelButton>
                            <PanelButton
                                variant="danger"
                                onClick={() => void confirmDeleteProfile()}
                                disabled={deleting || deleteSlugInput.trim() !== deleteTarget.slug}
                            >
                                {deleting ? 'Eliminando…' : 'Eliminar perfil'}
                            </PanelButton>
                        </div>
                    )}
                >
                    <div className="space-y-4">
                            <p className="text-(--fg-muted)">
                                Se eliminará permanentemente <strong>{deleteTarget.displayName || deleteTarget.userName}</strong> ({deleteTarget.userEmail || 'sin usuario'}) con sus clientes, citas y servicios. Esta acción no se puede deshacer.
                            </p>
                        <label className="block space-y-1.5">
                            <span className="font-semibold">
                                Escribe <code className="rounded bg-(--bg-subtle) px-1.5 py-0.5 font-mono">{deleteTarget.slug}</code> para confirmar
                            </span>
                            <input
                                type="text"
                                className="form-input w-full"
                                value={deleteSlugInput}
                                onChange={(e) => setDeleteSlugInput(e.target.value)}
                                placeholder={deleteTarget.slug}
                                autoFocus
                            />
                        </label>
                    </div>
                </PanelScrollModal>
            ) : null}
        </div>
    );
}
