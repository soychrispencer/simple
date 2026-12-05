'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
    IconArrowLeft,
    IconPlus,
    IconLoader2,
    IconCheck,
    IconUserPlus,
    IconTrash,
    IconAlertCircle,
    IconUsers,
    IconGift,
} from '@tabler/icons-react';
import { AgendaScrollModal } from '@/components/panel/agenda-scroll-modal';
import { useAgendaVocab } from '@/components/panel/agenda-vocab-context';
import {
    PanelBlockHeader,
    PanelButton,
    PanelCard,
    PanelConfirmDialog,
    PanelEmptyState,
    PanelField,
    PanelNotice,
    PanelPageHeader,
    PanelStatCard,
    PanelStatusBadge,
} from '@simple/ui/panel';
import {
    fetchAgendaReferrals,
    createAgendaReferral,
    patchAgendaReferral,
    deleteAgendaReferral,
    fetchAgendaClients,
    type AgendaReferral,
    type ReferralStats,
    type ReferralStatus,
    type AgendaClient,
} from '@/lib/agenda-api';
import { usePanelFormatters } from '@simple/auth';
import { useEscapeClose } from '@/lib/use-modal-a11y';

const STATUS_LABELS: Record<ReferralStatus, string> = {
    pending: 'Pendiente',
    converted: 'Convertido',
    rewarded: 'Premiado',
    cancelled: 'Cancelado',
};

const STATUS_TONE: Record<ReferralStatus, 'warning' | 'info' | 'success' | 'neutral'> = {
    pending: 'warning',
    converted: 'info',
    rewarded: 'success',
    cancelled: 'neutral',
};

function clientFullName(c: AgendaClient): string {
    return `${c.firstName}${c.lastName ? ` ${c.lastName}` : ''}`.trim();
}

export function AgendaReferralsContent() {
    const vocab = useAgendaVocab();
    const fmt = usePanelFormatters();
    const [referrals, setReferrals] = useState<AgendaReferral[]>([]);
    const [stats, setStats] = useState<ReferralStats>({ total: 0, pending: 0, converted: 0, rewarded: 0 });
    const [clients, setClients] = useState<AgendaClient[]>([]);
    const [loading, setLoading] = useState(true);
    const [showCreate, setShowCreate] = useState(false);
    const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
    const [savingStatus, setSavingStatus] = useState<string | null>(null);
    const [error, setError] = useState('');

    const [form, setForm] = useState({
        referrerClientId: '',
        refereeName: '',
        refereePhone: '',
        rewardNote: '',
    });
    const [creating, setCreating] = useState(false);
    const [createError, setCreateError] = useState('');

    const load = async () => {
        setLoading(true);
        setError('');
        try {
            const [refData, cls] = await Promise.all([
                fetchAgendaReferrals(),
                fetchAgendaClients(),
            ]);
            setReferrals(refData.referrals);
            setStats(refData.stats);
            setClients(cls);
        } catch {
            setError('No pudimos cargar los referidos. Intenta nuevamente.');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { void load(); }, []);

    useEscapeClose(showCreate, () => setShowCreate(false));

    const activeClients = useMemo(
        () => clients.filter((c) => c.status === 'active').sort((a, b) => clientFullName(a).localeCompare(clientFullName(b))),
        [clients],
    );

    const conversionRate = stats.total > 0 ? Math.round(((stats.converted + stats.rewarded) / stats.total) * 100) : 0;

    const handleCreate = async () => {
        setCreateError('');
        if (!form.referrerClientId) { setCreateError(`Selecciona el ${vocab.client} que recomendó.`); return; }
        if (!form.refereeName.trim()) { setCreateError('Indica el nombre del referido.'); return; }
        setCreating(true);
        const res = await createAgendaReferral({
            referrerClientId: form.referrerClientId,
            refereeName: form.refereeName.trim(),
            refereePhone: form.refereePhone.trim() || undefined,
            rewardNote: form.rewardNote.trim() || undefined,
        });
        setCreating(false);
        if (!res.ok) { setCreateError(res.error ?? 'No se pudo crear.'); return; }
        setShowCreate(false);
        setForm({ referrerClientId: '', refereeName: '', refereePhone: '', rewardNote: '' });
        await load();
    };

    const handleStatusChange = async (r: AgendaReferral, next: ReferralStatus) => {
        setSavingStatus(r.id);
        setError('');
        const res = await patchAgendaReferral(r.id, { status: next });
        setSavingStatus(null);
        if (!res.ok) { setError(res.error ?? 'No se pudo actualizar.'); return; }
        await load();
    };

    const handleDelete = async (id: string) => {
        setSavingStatus(id);
        const res = await deleteAgendaReferral(id);
        setSavingStatus(null);
        setConfirmDeleteId(null);
        if (!res.ok) { setError(res.error ?? 'No se pudo eliminar.'); return; }
        await load();
    };

    if (loading) {
        return (
            <div className="container-app panel-page min-w-0 py-4 lg:py-8">
                <Link href="/panel/clientes" className="mb-3 inline-flex items-center gap-1.5 text-sm text-fg-muted hover:text-fg">
                    <IconArrowLeft size={15} aria-hidden /> Volver a {vocab.Clients}
                </Link>
                <PanelPageHeader
                    title="Recomendaciones"
                    description={`Quién te recomendó a quién, para agradecerle a tus ${vocab.clients}.`}
                />
                <div className="mt-4 flex items-center gap-2 text-sm" style={{ color: 'var(--fg-muted)' }}>
                    <IconLoader2 size={16} className="animate-spin" aria-hidden />
                    Cargando referidos...
                </div>
            </div>
        );
    }

    return (
        <div className="container-app panel-page min-w-0 space-y-6 py-4 lg:py-8">
            <div>
                <Link href="/panel/clientes" className="mb-3 inline-flex items-center gap-1.5 text-sm text-fg-muted hover:text-fg">
                    <IconArrowLeft size={15} aria-hidden /> Volver a {vocab.Clients}
                </Link>
                <PanelPageHeader
                    title="Recomendaciones"
                    description={`Quién te recomendó a quién, para agradecerle a tus ${vocab.clients}.`}
                    actions={
                        <PanelButton variant="accent" size="sm" onClick={() => setShowCreate(true)}>
                            <IconPlus size={15} />
                            Registrar referido
                        </PanelButton>
                    }
                />
            </div>
            <PanelNotice tone="neutral">
                Herramienta opcional para premiar {vocab.clients} que te traen nuevos contactos. El beneficio lo defines tú; Simple no interviene en el premio.
            </PanelNotice>

            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                <PanelStatCard label="Total" value={String(stats.total)} icon={<IconUsers size={16} />} />
                <PanelStatCard label="Pendientes" value={String(stats.pending)} icon={<IconAlertCircle size={16} />} />
                <PanelStatCard label="Convertidos" value={String(stats.converted)} icon={<IconCheck size={16} />} />
                <PanelStatCard label="Conversión" value={`${conversionRate}%`} icon={<IconGift size={16} />} />
            </div>

            <PanelCard size="md">
                <PanelBlockHeader
                    title="Cómo funciona"
                    description="Registra quién refirió a quién y marca el estado cuando reserve."
                    className="mb-4"
                />
                <ol className="space-y-2 text-sm text-fg-secondary">
                    <li>1. Un {vocab.client} te recomienda a alguien</li>
                    <li>2. Guardas el contacto aquí</li>
                    <li>3. Si agenda, lo marcas convertido o premiado</li>
                </ol>
            </PanelCard>

            {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}

            <PanelCard size="md" className="overflow-hidden p-0">
                <PanelBlockHeader title="Registro de referidos" className="px-5 pt-5 pb-0" />
                {referrals.length === 0 ? (
                    <div className="p-6">
                        <PanelEmptyState
                            title="Sin referidos aún"
                            description={`Cuando un ${vocab.client} te recomiende a alguien, regístralo aquí para hacer seguimiento.`}
                        />
                    </div>
                ) : (
                    <ul className="divide-y divide-border">
                        {referrals.map((r) => {
                            const referrerName = `${r.referrerFirstName ?? ''} ${r.referrerLastName ?? ''}`.trim() || '—';
                            return (
                                <li key={r.id} className="flex flex-col gap-3 p-4 md:flex-row md:items-center">
                                    <div className="min-w-0 flex-1">
                                        <div className="mb-1.5 flex flex-wrap items-center gap-2">
                                            <PanelStatusBadge label={STATUS_LABELS[r.status]} tone={STATUS_TONE[r.status]} />
                                            <span className="text-xs text-fg-muted">{fmt.dateMedium(r.createdAt)}</span>
                                        </div>
                                        <p className="text-sm text-fg">
                                            <span className="text-fg-muted">Refirió: </span>
                                            <strong>{referrerName}</strong>
                                            <span className="text-fg-muted"> → </span>
                                            <strong>{r.refereeName ?? '—'}</strong>
                                            {r.refereePhone ? (
                                                <span className="ml-2 text-xs text-fg-muted">· {r.refereePhone}</span>
                                            ) : null}
                                        </p>
                                        {r.rewardNote ? (
                                            <p className="mt-1 text-xs text-fg-muted">Beneficio: {r.rewardNote}</p>
                                        ) : null}
                                    </div>
                                    <div className="flex items-center gap-1.5">
                                        {r.status === 'pending' ? (
                                            <PanelButton
                                                variant="secondary"
                                                size="sm"
                                                disabled={savingStatus === r.id}
                                                onClick={() => void handleStatusChange(r, 'converted')}
                                            >
                                                {savingStatus === r.id ? <IconLoader2 size={12} className="animate-spin" /> : 'Convertido'}
                                            </PanelButton>
                                        ) : null}
                                        {r.status === 'converted' ? (
                                            <PanelButton
                                                variant="secondary"
                                                size="sm"
                                                disabled={savingStatus === r.id}
                                                onClick={() => void handleStatusChange(r, 'rewarded')}
                                            >
                                                {savingStatus === r.id ? <IconLoader2 size={12} className="animate-spin" /> : 'Premiado'}
                                            </PanelButton>
                                        ) : null}
                                        <PanelButton
                                            variant="secondary"
                                            size="sm"
                                            aria-label="Eliminar referido"
                                            onClick={() => setConfirmDeleteId(r.id)}
                                        >
                                            <IconTrash size={14} />
                                        </PanelButton>
                                    </div>
                                </li>
                            );
                        })}
                    </ul>
                )}
            </PanelCard>

            {showCreate ? (
                <AgendaScrollModal
                    title="Registrar referido"
                    size="md"
                    onClose={() => setShowCreate(false)}
                    footer={(
                        <div className="flex gap-2">
                            <PanelButton variant="accent" className="flex-1" disabled={creating} onClick={() => void handleCreate()}>
                                {creating ? <IconLoader2 size={14} className="animate-spin" /> : <IconUserPlus size={14} />}
                                Guardar
                            </PanelButton>
                            <PanelButton variant="secondary" onClick={() => setShowCreate(false)}>
                                Cancelar
                            </PanelButton>
                        </div>
                    )}
                >
                    <div className="flex flex-col gap-4">
                            <PanelField label={`${vocab.Client} que recomendó`} required>
                                <select
                                    value={form.referrerClientId}
                                    onChange={(e) => setForm((p) => ({ ...p, referrerClientId: e.target.value }))}
                                    className="form-select"
                                >
                                    <option value="">Selecciona…</option>
                                    {activeClients.map((c) => (
                                        <option key={c.id} value={c.id}>{clientFullName(c)}</option>
                                    ))}
                                </select>
                            </PanelField>
                            <PanelField label="Nombre del referido" required>
                                <input
                                    type="text"
                                    value={form.refereeName}
                                    onChange={(e) => setForm((p) => ({ ...p, refereeName: e.target.value }))}
                                    className="form-input"
                                    placeholder="Nombre completo"
                                />
                            </PanelField>
                            <PanelField label="Teléfono">
                                <input
                                    type="tel"
                                    value={form.refereePhone}
                                    onChange={(e) => setForm((p) => ({ ...p, refereePhone: e.target.value }))}
                                    className="form-input"
                                    placeholder="+56 9 1234 5678"
                                />
                            </PanelField>
                            <PanelField label="Beneficio ofrecido" hint="Opcional. Ej: 20% en la próxima sesión.">
                                <input
                                    type="text"
                                    value={form.rewardNote}
                                    onChange={(e) => setForm((p) => ({ ...p, rewardNote: e.target.value }))}
                                    className="form-input"
                                    placeholder="Descuento o detalle del premio"
                                />
                            </PanelField>
                            {createError ? <PanelNotice tone="error">{createError}</PanelNotice> : null}
                    </div>
                </AgendaScrollModal>
            ) : null}

            <PanelConfirmDialog
                open={confirmDeleteId !== null}
                title="Eliminar referido"
                message="Esta acción no se puede deshacer."
                confirmLabel="Eliminar"
                cancelLabel="Cancelar"
                tone="danger"
                busy={savingStatus === confirmDeleteId}
                onConfirm={() => confirmDeleteId && void handleDelete(confirmDeleteId)}
                onClose={() => setConfirmDeleteId(null)}
            />
        </div>
    );
}
