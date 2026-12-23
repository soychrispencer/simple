'use client';

import { useCallback, useEffect, useState } from 'react';
import {
    adminFansPlatformPaymentProofUrl,
    decideAdminFansPost,
    decideAdminFansVerification,
    fetchAdminFansOverview,
    fetchAdminFansPlatformPayments,
    resolveAdminFansReport,
    reviewAdminFansPlatformPayment,
    setAdminFansProfileStatus,
    updateAdminFansPlan,
    type AdminFansOverviewResponse,
    type AdminFansPlatformPayment,
} from '@/lib/api';
import { PanelButton, PanelNotice } from '@simple/ui/panel';
import { KycAutoChecksPanel } from './kyc-auto-checks-panel';

const REPORT_REASON_LABELS: Record<string, string> = {
    minor_safety: '⚠️ POSIBLE MENOR DE EDAD',
    non_consensual: 'Sin consentimiento',
    impersonation: 'Suplantación',
    undisclosed_ai: 'IA oculta',
    fraud_catfishing: 'Engaño / catfishing',
    copyright: 'Derechos de autor',
};

function formatPlatformAmount(amount: number, currency: string): string {
    const noDecimals = currency === 'CLP' || currency === 'COP' || currency === 'ARS';
    const value = new Intl.NumberFormat('es-CL', { maximumFractionDigits: noDecimals ? 0 : 2 }).format(amount);
    return currency === 'USD' ? `US$${value}` : `$${value} ${currency}`;
}

/** Pagos de planes SimpleFans por transferencia a la cuenta de Artestudio. */
function PlatformPaymentsSection({ onNotice, onError }: { onNotice: (msg: string) => void; onError: (msg: string) => void }) {
    const [orders, setOrders] = useState<AdminFansPlatformPayment[] | null>(null);
    const [openProofId, setOpenProofId] = useState<string | null>(null);
    const [busyId, setBusyId] = useState<string | null>(null);

    const load = useCallback(async () => {
        try {
            setOrders(await fetchAdminFansPlatformPayments());
        } catch (err) {
            onError(err instanceof Error ? err.message : 'No se pudieron cargar los pagos de planes.');
            setOrders([]);
        }
    }, [onError]);

    useEffect(() => {
        void load();
    }, [load]);

    async function review(order: AdminFansPlatformPayment, decision: 'approve' | 'reject') {
        let reason: string | undefined;
        if (decision === 'reject') {
            const input = window.prompt('Motivo del rechazo (lo verá el creador):', 'No encontramos la transferencia.');
            if (input === null) return;
            reason = input.trim() || undefined;
        }
        setBusyId(order.id);
        try {
            await reviewAdminFansPlatformPayment(order.id, { decision, reason });
            onNotice(decision === 'approve' ? `Plan de @${order.creatorHandle ?? ''} activado.` : 'Pago rechazado. Le avisamos al creador.');
            await load();
        } catch (err) {
            onError(err instanceof Error ? err.message : 'No se pudo revisar el pago.');
        } finally {
            setBusyId(null);
        }
    }

    const pending = (orders ?? []).filter((o) => o.status === 'pending');
    const reviewed = (orders ?? []).filter((o) => o.status !== 'pending').slice(0, 8);

    return (
        <section className="rounded-2xl border p-4 space-y-3" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
            <div>
                <h2 className="text-base font-semibold">Pagos de planes por transferencia ({pending.length})</h2>
                <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>
                    Creadores que pagaron su plan a la cuenta de la plataforma. Revisa que el dinero llegó y confirma para activar el plan.
                </p>
            </div>
            {orders === null ? (
                <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>Cargando…</p>
            ) : pending.length === 0 ? (
                <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>Sin pagos por confirmar.</p>
            ) : (
                <div className="space-y-2">
                    {pending.map((o) => (
                        <div key={o.id} className="rounded-xl border p-3 space-y-2" style={{ borderColor: 'var(--border)' }}>
                            <div className="flex flex-wrap items-start justify-between gap-3 text-xs">
                                <div className="space-y-0.5">
                                    <div className="font-bold">@{o.creatorHandle ?? '—'} · {o.title}</div>
                                    <div style={{ color: 'var(--fg-muted)' }}>
                                        {o.payerName} ({o.payerEmail}) · Ref. <span className="font-mono">{o.reference}</span>
                                    </div>
                                    <div style={{ color: 'var(--fg-muted)' }}>
                                        {o.hasProof ? 'Comprobante subido' : 'Aún sin comprobante'}
                                    </div>
                                </div>
                                <div className="text-right">
                                    <div className="text-sm font-bold">{formatPlatformAmount(o.amount, o.currency)}</div>
                                    {o.local ? (
                                        <div style={{ color: 'var(--fg-muted)' }}>≈ {formatPlatformAmount(o.local.localAmount, o.local.localCurrency)}</div>
                                    ) : null}
                                </div>
                            </div>
                            {o.hasProof ? (
                                <div className="text-xs">
                                    <button
                                        type="button"
                                        className="font-semibold underline"
                                        style={{ color: 'var(--accent-ink)' }}
                                        onClick={() => setOpenProofId(openProofId === o.id ? null : o.id)}
                                    >
                                        {openProofId === o.id ? 'Ocultar comprobante' : 'Ver comprobante'}
                                    </button>
                                    {openProofId === o.id ? (
                                        <img src={adminFansPlatformPaymentProofUrl(o.id)} alt={`Comprobante ${o.reference}`} className="mt-2 max-h-96 rounded-lg border" style={{ borderColor: 'var(--border)' }} />
                                    ) : null}
                                </div>
                            ) : null}
                            <div className="flex flex-wrap gap-2">
                                <PanelButton type="button" variant="primary" disabled={busyId === o.id} onClick={() => void review(o, 'approve')}>
                                    Confirmar y activar plan
                                </PanelButton>
                                <PanelButton type="button" variant="danger" disabled={busyId === o.id} onClick={() => void review(o, 'reject')}>
                                    Rechazar
                                </PanelButton>
                            </div>
                        </div>
                    ))}
                </div>
            )}
            {reviewed.length > 0 ? (
                <div className="border-t pt-2 space-y-1 text-xs" style={{ borderColor: 'var(--border)' }}>
                    {reviewed.map((o) => (
                        <div key={o.id} className="flex justify-between gap-2" style={{ color: 'var(--fg-muted)' }}>
                            <span>@{o.creatorHandle ?? '—'} · {o.title} · {formatPlatformAmount(o.amount, o.currency)}</span>
                            <span className="font-semibold">{o.status === 'approved' ? 'Confirmado' : 'Rechazado'}</span>
                        </div>
                    ))}
                </div>
            ) : null}
        </section>
    );
}

export function AdminFansDashboard() {
    const [data, setData] = useState<AdminFansOverviewResponse | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);
    const [planDrafts, setPlanDrafts] = useState<Record<string, { priceMonthlyUsd: number; storageQuotaGb: number; maxProfiles: number; trialDays: number; graceDays: number }>>({});
    const [savingPlanId, setSavingPlanId] = useState<string | null>(null);

    const load = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const res = await fetchAdminFansOverview();
            setData(res);
            if (res.plans) {
                const nextDrafts: Record<string, { priceMonthlyUsd: number; storageQuotaGb: number; maxProfiles: number; trialDays: number; graceDays: number }> = {};
                for (const p of res.plans) {
                    nextDrafts[p.id] = {
                        priceMonthlyUsd: p.priceMonthlyUsd,
                        storageQuotaGb: Math.round(p.storageQuotaBytes / 1024 ** 3),
                        maxProfiles: p.maxProfiles,
                        trialDays: p.trialDays,
                        graceDays: p.graceDays,
                    };
                }
                setPlanDrafts(nextDrafts);
            }
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No se pudo cargar SimpleFans Admin.');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void load();
    }, [load]);

    async function handleKyc(id: string, decision: 'approve' | 'reject', unlockAdultLane = false) {
        try {
            await decideAdminFansVerification(id, { decision, unlockAdultLane });
            setNotice(decision === 'approve' ? 'Verificación aprobada correctamente.' : 'Verificación rechazada.');
            void load();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Error aplicando decisión de verificación.');
        }
    }

    async function handlePost(id: string, status: 'published' | 'rejected') {
        try {
            await decideAdminFansPost(id, { status });
            setNotice(status === 'published' ? 'Publicación aprobada.' : 'Publicación rechazada.');
            void load();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Error moderando publicación.');
        }
    }

    async function handleReport(id: string, action: 'dismiss' | 'warn_hide_post' | 'suspend_and_refund') {
        try {
            await resolveAdminFansReport(id, { action });
            const label = action === 'dismiss'
                ? 'desestimado'
                : action === 'warn_hide_post'
                    ? 'publicación ocultada'
                    : 'perfil suspendido';
            setNotice(`Reporte resuelto (${label}).`);
            void load();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Error resolviendo reporte.');
        }
    }

    async function handleProfileStatus(profileId: string, currentlyPublished: boolean) {
        try {
            const nextPublished = !currentlyPublished;
            await setAdminFansProfileStatus(profileId, {
                isPublished: nextPublished,
                verificationStatus: nextPublished ? 'verified' : 'suspended',
            });
            setNotice(nextPublished ? 'Perfil reactivado y publicado.' : 'Perfil suspendido del directorio.');
            void load();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Error actualizando estado del perfil.');
        }
    }

    async function handleSavePlan(planId: 'starter' | 'creator' | 'studio') {
        const draft = planDrafts[planId];
        if (!draft) return;
        setSavingPlanId(planId);
        setError(null);
        try {
            await updateAdminFansPlan(planId, draft);
            setNotice(`Plan "${planId}" actualizado correctamente.`);
            void load();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Error guardando plan.');
        } finally {
            setSavingPlanId(null);
        }
    }

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight">SimpleFans · Verificación y moderación</h1>
                    <p className="text-sm" style={{ color: 'var(--fg-muted)' }}>
                        Control de identidad, perfiles IA, contenido +18 y reportes.
                    </p>
                </div>
                <PanelButton type="button" variant="secondary" onClick={() => void load()}>
                    Actualizar
                </PanelButton>
            </div>

            {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}
            {notice ? <PanelNotice tone="success">{notice}</PanelNotice> : null}

            {loading || !data ? (
                <div className="h-40 rounded-2xl border animate-pulse" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }} />
            ) : (
                <>
                    {/* Summary KPIs */}
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                        <div className="rounded-2xl border p-4" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                            <div className="text-xs" style={{ color: 'var(--fg-muted)' }}>Creadores (Reales / IA)</div>
                            <div className="text-xl font-bold mt-1">
                                {data.summary.totalCreators} <span className="text-xs font-normal" style={{ color: 'var(--fg-muted)' }}>({data.summary.humanCreators} R · {data.summary.aiCreators} IA)</span>
                            </div>
                        </div>
                        <div className="rounded-2xl border p-4" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                            <div className="text-xs" style={{ color: 'var(--fg-muted)' }}>Identidades por revisar</div>
                            <div className="text-xl font-bold mt-1">{data.summary.pendingKycCount}</div>
                        </div>
                        <div className="rounded-2xl border p-4" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                            <div className="text-xs" style={{ color: 'var(--fg-muted)' }}>Publicaciones por revisar</div>
                            <div className="text-xl font-bold mt-1">{data.summary.pendingPostsCount}</div>
                        </div>
                        <div className="rounded-2xl border p-4" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                            <div className="text-xs" style={{ color: 'var(--fg-muted)' }}>Reportes abiertos</div>
                            <div className="text-xl font-bold mt-1">{data.summary.openReportsCount}</div>
                        </div>
                    </div>

                    <PlatformPaymentsSection onNotice={setNotice} onError={setError} />

                    {/* Verification Queue */}
                    <section className="rounded-2xl border p-4 space-y-3" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                        <h2 className="text-base font-semibold">Solicitudes de verificación</h2>
                        {data.verifications.length === 0 ? (
                            <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>Sin solicitudes pendientes.</p>
                        ) : (
                            <div className="space-y-2">
                                {data.verifications.map((v) => (
                                    <div key={v.id} className="rounded-xl border p-3 flex flex-wrap items-center justify-between gap-3" style={{ borderColor: 'var(--border)' }}>
                                        <div className="text-xs space-y-0.5">
                                            <div className="font-bold">
                                                @{v.handle} ({v.displayName}) · {v.kind === 'human_2257' ? 'Persona real' : v.kind === 'ai_operator_kyc' ? 'Operador IA' : 'Gemelo IA'}
                                            </div>
                                            <div style={{ color: 'var(--fg-muted)' }}>
                                                Titular: {v.fullLegalName} · País {v.documentCountry}{v.documentLast4 ? ` · ID ****${v.documentLast4}` : ''} · Nac {v.birthDate} · Estado: <strong>{v.status === 'pending' ? 'Pendiente' : v.status === 'approved' ? 'Aprobado' : 'Rechazado'}</strong>
                                            </div>
                                            {v.evidenceNotes ? (
                                                <div style={{ color: 'var(--fg-muted)' }}>Nota: {v.evidenceNotes}</div>
                                            ) : null}
                                            {v.twinRealPersonEmail ? (
                                                <div style={{ color: 'var(--fg-muted)' }}>Autorización Gemelo IA: {v.twinRealPersonEmail}</div>
                                            ) : null}
                                            {v.documentFrontUrl || v.selfieUrl ? (
                                                <div className="flex flex-wrap gap-3 pt-1">
                                                    {v.documentFrontUrl ? (
                                                        <a href={v.documentFrontUrl} target="_blank" rel="noreferrer" className="font-semibold underline" style={{ color: 'var(--accent-ink)' }}>
                                                            Ver documento adjunto ↗
                                                        </a>
                                                    ) : null}
                                                    {v.selfieUrl ? (
                                                        <a href={v.selfieUrl} target="_blank" rel="noreferrer" className="font-semibold underline" style={{ color: 'var(--accent-ink)' }}>
                                                            Ver selfie adjunta ↗
                                                        </a>
                                                    ) : null}
                                                </div>
                                            ) : null}
                                            {v.status === 'pending' && (v.documentFrontUrl || v.selfieUrl) ? (
                                                <KycAutoChecksPanel
                                                    verificationId={v.id}
                                                    checks={v.autoChecksJson}
                                                    onDone={(message, isError) => {
                                                        if (isError) setError(message);
                                                        else {
                                                            setNotice(message);
                                                            void load();
                                                        }
                                                    }}
                                                />
                                            ) : null}
                                        </div>
                                        {v.status === 'pending' ? (
                                            <div className="flex flex-wrap gap-2">
                                                <PanelButton type="button" variant="secondary" onClick={() => void handleKyc(v.id, 'approve', false)}>
                                                    Aprobar (Todo público)
                                                </PanelButton>
                                                <PanelButton type="button" variant="primary" onClick={() => void handleKyc(v.id, 'approve', true)}>
                                                    Aprobar + Contenido +18
                                                </PanelButton>
                                                <PanelButton type="button" variant="danger" onClick={() => void handleKyc(v.id, 'reject')}>
                                                    Rechazar
                                                </PanelButton>
                                            </div>
                                        ) : null}
                                    </div>
                                ))}
                            </div>
                        )}
                    </section>

                    {/* Open Abuse / Fraud Reports */}
                    <section className="rounded-2xl border p-4 space-y-3" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                        <h2 className="text-base font-semibold">Reportes de suplantación y fraude</h2>
                        {data.reports.length === 0 ? (
                            <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>Sin reportes registrados.</p>
                        ) : (
                            <div className="space-y-2">
                                {data.reports.map((r) => (
                                    <div key={r.id} className="rounded-xl border p-3 flex flex-wrap items-center justify-between gap-3" style={{ borderColor: 'var(--border)' }}>
                                        <div className="text-xs space-y-0.5">
                                            <div className="font-bold">
                                                @{r.targetHandle} · {REPORT_REASON_LABELS[r.reason] ?? r.reason} · {r.status === 'open' ? 'Abierto' : 'Resuelto'}
                                            </div>
                                            <div style={{ color: 'var(--fg-muted)' }}>
                                                {r.details || 'Sin detalles'} (reportó: {r.reporterEmail ?? 'usuario'})
                                            </div>
                                        </div>
                                        {r.status === 'open' ? (
                                            <div className="flex flex-wrap gap-2">
                                                <PanelButton type="button" variant="secondary" onClick={() => void handleReport(r.id, 'dismiss')}>
                                                    Desestimar
                                                </PanelButton>
                                                {r.targetPostId ? (
                                                    <PanelButton type="button" variant="secondary" onClick={() => void handleReport(r.id, 'warn_hide_post')}>
                                                        Ocultar publicación
                                                    </PanelButton>
                                                ) : null}
                                                <PanelButton type="button" variant="danger" onClick={() => void handleReport(r.id, 'suspend_and_refund')}>
                                                    Suspender cuenta
                                                </PanelButton>
                                            </div>
                                        ) : null}
                                    </div>
                                ))}
                            </div>
                        )}
                    </section>

                    {/* Posts in Review Queue */}
                    <section className="rounded-2xl border p-4 space-y-3" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                        <h2 className="text-base font-semibold">Publicaciones en revisión</h2>
                        {data.postsInReview.length === 0 ? (
                            <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>No hay publicaciones pendientes en cola.</p>
                        ) : (
                            <div className="space-y-2">
                                {data.postsInReview.map((p) => (
                                    <div key={p.id} className="rounded-xl border p-3 flex flex-wrap items-center justify-between gap-3" style={{ borderColor: 'var(--border)' }}>
                                        <div className="text-xs">
                                            <div className="font-bold">@{p.handle} · {p.contentLane === 'adult_verified' ? 'Solo adultos (+18)' : 'Todo público'}</div>
                                            <div style={{ color: 'var(--fg-muted)' }}>{p.caption}</div>
                                        </div>
                                        <div className="flex gap-2">
                                            <PanelButton type="button" variant="primary" onClick={() => void handlePost(p.id, 'published')}>
                                                Aprobar y publicar
                                            </PanelButton>
                                            <PanelButton type="button" variant="danger" onClick={() => void handlePost(p.id, 'rejected')}>
                                                Rechazar
                                            </PanelButton>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </section>

                    {/* Creator Profiles Directory & Suspension Controls */}
                    <section className="rounded-2xl border p-4 space-y-3" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                        <h2 className="text-base font-semibold">Creadores en SimpleFans ({data.profiles.length})</h2>
                        {data.profiles.length === 0 ? (
                            <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>No hay perfiles registrados.</p>
                        ) : (
                            <div className="space-y-2">
                                {data.profiles.map((prof) => (
                                    <div key={prof.id} className="rounded-xl border p-3 flex flex-wrap items-center justify-between gap-3" style={{ borderColor: 'var(--border)' }}>
                                        <div className="text-xs space-y-0.5">
                                            <div className="font-bold">
                                                @{prof.handle} · {prof.displayName}
                                            </div>
                                            <div style={{ color: 'var(--fg-muted)' }}>
                                                {prof.creatorKind === 'human_verified' ? 'Persona real' : prof.creatorKind === 'ai_virtual' ? 'Perfil IA' : 'Gemelo IA'} · {prof.contentLane === 'adult_verified' ? '+18' : 'Todo público'} · KYC: {prof.verificationStatus === 'verified' ? 'Verificado' : prof.verificationStatus === 'suspended' ? 'Suspendido' : 'Pendiente'} · Plan: <strong>{prof.saasPlan}</strong> ({prof.billingState?.effectiveStatus ?? prof.saasStatus ?? 'active'}{prof.billingState?.daysRemaining !== null && prof.billingState?.daysRemaining !== undefined ? ` · ${prof.billingState.daysRemaining}d` : ''}) · {prof.subscribersCount} subs · {prof.isPublished ? 'Publicado' : 'Oculto'}
                                            </div>
                                        </div>
                                        <PanelButton
                                            type="button"
                                            variant={prof.isPublished ? 'danger' : 'primary'}
                                            onClick={() => void handleProfileStatus(prof.id, prof.isPublished)}
                                        >
                                            {prof.isPublished ? 'Suspender perfil' : 'Reactivar perfil'}
                                        </PanelButton>
                                    </div>
                                ))}
                            </div>
                        )}
                    </section>

                    {/* Configurable SaaS Plans & 14-day Trial Settings */}
                    {data.plans && data.plans.length > 0 ? (
                        <section className="rounded-2xl border p-4 space-y-3" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                            <div>
                                <h2 className="text-base font-semibold">Planes comerciales y prueba post-KYC (SimpleFans)</h2>
                                <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>
                                    Sin plan gratis permanente. Al aprobar el KYC del creador comienza la prueba gratis configurable (14 días por defecto).
                                </p>
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                                {data.plans.map((pl) => {
                                    const draft = planDrafts[pl.id] ?? {
                                        priceMonthlyUsd: pl.priceMonthlyUsd,
                                        storageQuotaGb: Math.round(pl.storageQuotaBytes / 1024 ** 3),
                                        maxProfiles: pl.maxProfiles,
                                        trialDays: pl.trialDays,
                                        graceDays: pl.graceDays,
                                    };
                                    const updateDraft = (patch: Partial<typeof draft>) =>
                                        setPlanDrafts((prev) => ({ ...prev, [pl.id]: { ...draft, ...patch } }));
                                    return (
                                        <div key={pl.id} className="rounded-xl border p-3.5 space-y-2.5 text-xs" style={{ borderColor: 'var(--border)' }}>
                                            <div className="font-bold text-sm">{pl.name} <span className="text-[11px] font-normal" style={{ color: 'var(--fg-muted)' }}>({pl.id})</span></div>
                                            <div className="grid grid-cols-2 gap-2">
                                                <label className="space-y-1">
                                                    <span className="block text-[11px]" style={{ color: 'var(--fg-muted)' }}>Precio USD/mes</span>
                                                    <input
                                                        type="number"
                                                        min={1}
                                                        value={draft.priceMonthlyUsd}
                                                        onChange={(e) => updateDraft({ priceMonthlyUsd: Number(e.target.value) })}
                                                        className="h-8 w-full rounded-lg border px-2"
                                                        style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                                    />
                                                </label>
                                                <label className="space-y-1">
                                                    <span className="block text-[11px]" style={{ color: 'var(--fg-muted)' }}>Cuota GB</span>
                                                    <input
                                                        type="number"
                                                        min={1}
                                                        value={draft.storageQuotaGb}
                                                        onChange={(e) => updateDraft({ storageQuotaGb: Number(e.target.value) })}
                                                        className="h-8 w-full rounded-lg border px-2"
                                                        style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                                    />
                                                </label>
                                                <label className="space-y-1">
                                                    <span className="block text-[11px]" style={{ color: 'var(--fg-muted)' }}>Máx. perfiles</span>
                                                    <input
                                                        type="number"
                                                        min={1}
                                                        value={draft.maxProfiles}
                                                        onChange={(e) => updateDraft({ maxProfiles: Number(e.target.value) })}
                                                        className="h-8 w-full rounded-lg border px-2"
                                                        style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                                    />
                                                </label>
                                                <label className="space-y-1">
                                                    <span className="block text-[11px]" style={{ color: 'var(--fg-muted)' }}>Días prueba / gracia</span>
                                                    <div className="flex gap-1">
                                                        <input
                                                            type="number"
                                                            min={0}
                                                            max={60}
                                                            value={draft.trialDays}
                                                            onChange={(e) => updateDraft({ trialDays: Number(e.target.value) })}
                                                            className="h-8 w-1/2 rounded-lg border px-2"
                                                            style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                                        />
                                                        <input
                                                            type="number"
                                                            min={0}
                                                            max={30}
                                                            value={draft.graceDays}
                                                            onChange={(e) => updateDraft({ graceDays: Number(e.target.value) })}
                                                            className="h-8 w-1/2 rounded-lg border px-2"
                                                            style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                                        />
                                                    </div>
                                                </label>
                                            </div>
                                            <PanelButton
                                                type="button"
                                                variant="primary"
                                                disabled={savingPlanId === pl.id}
                                                onClick={() => void handleSavePlan(pl.id)}
                                            >
                                                {savingPlanId === pl.id ? 'Guardando...' : 'Guardar plan'}
                                            </PanelButton>
                                        </div>
                                    );
                                })}
                            </div>
                        </section>
                    ) : null}
                </>
            )}
        </div>
    );
}
