'use client';

import { useCallback, useEffect, useState } from 'react';
import { IconAlertTriangle, IconRefresh, IconSpeakerphone } from '@tabler/icons-react';
import { API_BASE } from '@simple/config';
import {
    PanelButton,
    PanelEmptyState,
    PanelList,
    PanelListHeader,
    PanelListRow,
    PanelNotice,
    PanelPageHeader,
    PanelStatCard,
    SkeletonList,
} from '@simple/ui/panel';

type AdminMetaAdCampaign = {
    id: string;
    vertical: string;
    targetLabel: string;
    ownerName: string | null;
    ownerEmail: string | null;
    status: string;
    paymentStatus: string;
    headline: string;
    dailyBudgetClp: number;
    durationDays: number;
    budgetClp: number;
    feeClp: number;
    feePercent: number | null;
    vatClp: number;
    chargeClp: number;
    creditAppliedClp: number;
    spendClp: number;
    impressions: number;
    clicks: number;
    bookings: number;
    lastError: string | null;
    metaCampaignId: string | null;
    targetId: string;
    channels: Array<'meta' | 'google'>;
    waitingGoogleAccount: boolean;
    paidAt: string | null;
    startAt: string | null;
    endAt: string | null;
    settledAt: string | null;
    createdAt: string;
};

type AdminMetaAdBalance = { userId: string; email: string; name: string | null; balanceClp: number; refundRequestedAt: string | null };

type AdminMetaAdsResponse = {
    balances?: AdminMetaAdBalance[];
    ok: boolean;
    error?: string;
    configured: boolean;
    googleConfigured: boolean;
    totals: { chargedClp: number; budgetClp: number; feeClp: number; vatClp: number; spendClp: number; creditOutstandingClp: number };
    campaigns: AdminMetaAdCampaign[];
};

const STATUS: Record<string, string> = {
    pending_payment: 'Esperando pago',
    paid: 'Pagada, sin publicar',
    launching: 'Publicando',
    in_review: 'En revisión',
    active: 'Activa',
    paused: 'Pausada',
    completed: 'Terminada',
    rejected: 'Rechazada',
    failed: 'Falló',
    cancelled: 'Cancelada',
};

const clp = (value: number) => new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 }).format(value);
const day = (value: string | null) => (value ? new Date(value).toLocaleDateString('es-CL', { day: 'numeric', month: 'short' }) : '—');

/** Campañas de Meta que Simple publica por los profesionales: cobros, gasto real, margen y alertas. */
export function AdminMetaAdsDashboard() {
    const [data, setData] = useState<AdminMetaAdsResponse | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    const load = useCallback(async () => {
        setLoading(true);
        setError('');
        try {
            const response = await fetch(`${API_BASE}/api/admin/meta-ads/campaigns`, { credentials: 'include' });
            const json = await response.json().catch(() => null) as AdminMetaAdsResponse | null;
            if (!response.ok || !json?.ok) throw new Error(json?.error ?? 'No pudimos cargar las campañas.');
            setData(json);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No pudimos cargar las campañas.');
            setData(null);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { void load(); }, [load]);

    const [accountIds, setAccountIds] = useState<Record<string, string>>({});
    const [linking, setLinking] = useState('');
    const [linked, setLinked] = useState('');
    const link = async (row: AdminMetaAdCampaign) => {
        setLinking(row.targetId);
        setError('');
        setLinked('');
        try {
            const response = await fetch(`${API_BASE}/api/admin/google-ads/accounts`, {
                method: 'POST',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ targetId: row.targetId, customerId: accountIds[row.targetId] ?? '' }),
            });
            const json = await response.json().catch(() => null) as { ok?: boolean; error?: string; name?: string } | null;
            if (!response.ok || !json?.ok) throw new Error(json?.error ?? 'No pudimos vincular la cuenta.');
            await load();
            setLinked(`Cuenta vinculada a ${row.targetLabel}. El anuncio se está publicando.`);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No pudimos vincular la cuenta.');
        } finally {
            setLinking('');
        }
    };
    const [confirming, setConfirming] = useState('');
    const registerRefund = async (row: AdminMetaAdBalance) => {
        if (confirming !== row.userId) { setConfirming(row.userId); return; }
        setConfirming('');
        setError('');
        setLinked('');
        try {
            const response = await fetch(`${API_BASE}/api/admin/meta-ads/refunds`, {
                method: 'POST',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ userId: row.userId }),
            });
            const json = await response.json().catch(() => null) as { ok?: boolean; error?: string } | null;
            if (!response.ok || !json?.ok) throw new Error(json?.error ?? 'No pudimos registrar la devolución.');
            await load();
            setLinked(`Devolución registrada para ${row.email}.`);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No pudimos registrar la devolución.');
        }
    };
    // Profesionales que pagaron Google y aún no tienen cuenta vinculada (uno por profesional).
    const waitingGoogle = [...new Map((data?.campaigns ?? []).filter((row) => row.waitingGoogleAccount && row.paymentStatus === 'paid' && !row.settledAt).map((row) => [row.targetId, row])).values()];

    const alerts = data?.campaigns.filter((row) => row.status === 'failed' || row.status === 'rejected' || (row.status === 'paid' && data.configured)) ?? [];
    const margin = data ? data.totals.chargedClp - data.totals.spendClp : 0;

    return (
        <div className="container-app panel-page py-6">
            <PanelPageHeader
                title="Publicidad"
                description="Campañas que Simple publica en Instagram, Facebook y Google por los profesionales: lo cobrado, lo gastado y el saldo a favor pendiente."
                actions={<PanelButton variant="secondary" onClick={() => void load()} disabled={loading}><IconRefresh size={16} /> Actualizar</PanelButton>}
            />

            {error ? <PanelNotice tone="error" className="mb-5">{error}</PanelNotice> : null}
            {data && !data.configured ? (
                <PanelNotice tone="warning" className="mb-5">Meta aún no está configurado en simple-api (faltan las variables META_ADS_*). Los profesionales pueden armar su anuncio, pero no pagar.</PanelNotice>
            ) : null}
            {data && !data.googleConfigured ? (
                <PanelNotice tone="warning" className="mb-5">Google Ads aún no está configurado (faltan GOOGLE_ADS_SERVICE_ACCOUNT_JSON y GOOGLE_ADS_MANAGER_ID en simple-api).</PanelNotice>
            ) : null}
            {linked ? <PanelNotice tone="success" className="mb-5">{linked}</PanelNotice> : null}

            {waitingGoogle.map((row) => (
                <PanelNotice key={row.targetId} tone="warning" className="mb-5">
                    <span className="flex flex-wrap items-center gap-3">
                        <span><strong>{row.targetLabel}</strong> pagó un anuncio en Google. Crea su cuenta en el administrador de Google Ads (moneda CLP, con medio de pago) y pega aquí el ID.</span>
                        <input
                            className="form-input w-44"
                            aria-label={`ID de Google Ads de ${row.targetLabel}`}
                            placeholder="123-456-7890"
                            value={accountIds[row.targetId] ?? ''}
                            onChange={(event) => setAccountIds((current) => ({ ...current, [row.targetId]: event.target.value }))}
                        />
                        <PanelButton size="sm" variant="primary" disabled={linking === row.targetId} onClick={() => void link(row)}>Vincular</PanelButton>
                    </span>
                </PanelNotice>
            ))}

            {data ? (
                <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <PanelStatCard label="Cobrado" value={clp(data.totals.chargedClp)} meta={`Presupuesto ${clp(data.totals.budgetClp)} + tarifas ${clp(data.totals.feeClp)} + IVA ${clp(data.totals.vatClp)}`} icon={<IconSpeakerphone size={17} />} />
                    <PanelStatCard label="Gastado en anuncios" value={clp(data.totals.spendClp)} meta="Según la última sincronización" />
                    <PanelStatCard label="Diferencia" value={clp(margin)} meta="Cobrado menos gastado (incluye presupuesto aún por gastar)" />
                    <PanelStatCard label="Saldo a favor pendiente" value={clp(data.totals.creditOutstandingClp)} meta="Lo que los profesionales pueden usar en próximas campañas" />
                </div>
            ) : null}

            {data?.balances?.length ? (
                <div className="mb-6">
                    <p className="mb-2 text-sm font-semibold text-fg">Saldos a favor</p>
                    <PanelList>
                        {data.balances.map((row) => (
                            <PanelListRow key={row.userId} className="grid-cols-[minmax(0,1fr)_8rem_auto] items-center">
                                <div className="min-w-0">
                                    <p className="truncate text-sm font-semibold text-fg">{row.email}</p>
                                    <p className="text-xs text-fg-secondary">{row.refundRequestedAt ? `Pidió reembolso el ${day(row.refundRequestedAt)}` : 'Puede usarlo en su próxima campaña'}</p>
                                </div>
                                <span className="text-right text-sm font-semibold tabular-nums">{clp(row.balanceClp)}</span>
                                <PanelButton size="sm" variant={confirming === row.userId ? 'primary' : 'secondary'} onClick={() => void registerRefund(row)}>
                                    {confirming === row.userId ? `Confirmar: ya devolví ${clp(row.balanceClp)}` : 'Registrar devolución'}
                                </PanelButton>
                            </PanelListRow>
                        ))}
                    </PanelList>
                </div>
            ) : null}

            {alerts.length > 0 ? (
                <PanelNotice tone="warning" className="mb-5">
                    <span className="flex items-start gap-2">
                        <IconAlertTriangle size={16} className="mt-0.5 shrink-0" />
                        <span>{alerts.length} {alerts.length === 1 ? 'campaña necesita' : 'campañas necesitan'} revisión: rechazadas, con error o pagadas sin publicar. Las rechazadas y con error ya se devolvieron como saldo; si alguien pide reembolso, hazlo en Mercado Pago.</span>
                    </span>
                </PanelNotice>
            ) : null}

            {loading ? (
                <SkeletonList count={5} />
            ) : !data || data.campaigns.length === 0 ? (
                <PanelEmptyState title="Todavía no hay campañas" description="Aparecen aquí apenas alguien paga una campaña." />
            ) : (
                <PanelList>
                    <PanelListHeader className="grid-cols-[minmax(0,1.6fr)_8rem_7rem_7rem_6rem_6rem]">
                        <span>Campaña</span>
                        <span>Estado</span>
                        <span className="text-right">Cobrado</span>
                        <span className="text-right">Gastado</span>
                        <span className="text-right">Visitas</span>
                        <span className="text-right">Reservas</span>
                    </PanelListHeader>
                    {data.campaigns.map((row) => (
                        <PanelListRow key={row.id} className="grid-cols-[minmax(0,1.6fr)_8rem_7rem_7rem_6rem_6rem] items-center">
                            <div className="min-w-0">
                                <p className="truncate text-sm font-semibold text-fg">{row.targetLabel}</p>
                                <p className="truncate text-xs text-fg-secondary">
                                    {row.ownerEmail ?? row.ownerName ?? 'Sin dueño'} · {clp(row.dailyBudgetClp)}/día · {row.durationDays} días · tarifa {row.feePercent ?? '—'} % · {(row.channels ?? ['meta']).map((channel) => (channel === 'google' ? 'Google' : 'Meta')).join(' + ')} · {day(row.startAt)}–{day(row.endAt)}
                                </p>
                                {row.lastError && (row.status === 'failed' || row.status === 'rejected' || row.status === 'paid') ? (
                                    <p className="truncate text-xs text-(--color-error-text,#b42318)">{row.lastError}</p>
                                ) : null}
                            </div>
                            <span className="text-xs">{STATUS[row.status] ?? row.status}{row.settledAt ? ' · cerrada' : ''}</span>
                            <span className="text-right text-sm tabular-nums">{row.paymentStatus === 'paid' ? clp(row.chargeClp - row.creditAppliedClp) : '—'}</span>
                            <span className="text-right text-sm tabular-nums text-fg-secondary">{clp(row.spendClp)}</span>
                            <span className="text-right text-sm tabular-nums">{row.clicks.toLocaleString('es-CL')}</span>
                            <span className="text-right text-sm font-semibold tabular-nums">{row.bookings}</span>
                        </PanelListRow>
                    ))}
                </PanelList>
            )}
        </div>
    );
}
