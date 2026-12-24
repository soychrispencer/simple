'use client';

import { useCallback, useEffect, useState } from 'react';
import { IconAlertTriangle, IconCheck, IconRefresh, IconShieldCheck } from '@tabler/icons-react';
import { PanelButton, PanelNotice, PanelCard, PanelPageHeader, SkeletonList } from '@simple/ui/panel';
import {
    fetchAdminTiendasOverview,
    moderateAdminTiendaStoreRequest,
    resolveAdminTiendaReportRequest,
    type AdminTiendasOverview,
} from '@/lib/api';

const VERIFICATION_LABELS: Record<string, string> = { unverified: 'Sin verificar', pending: 'Pendiente', verified: 'Verificada', rejected: 'Rechazada' };
const REPORT_STATUS_LABELS: Record<string, string> = { open: 'Abierto', resolved: 'Resuelto', dismissed: 'Descartado' };

export function AdminTiendasDashboard() {
    const [data, setData] = useState<AdminTiendasOverview | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    const load = useCallback(async () => {
        setLoading(true);
        setError('');
        try {
            setData(await fetchAdminTiendasOverview());
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No se pudo cargar SimpleTiendas.');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void load();
    }, [load]);

    const handleVerify = async (storeId: string, verified: boolean) => {
        await moderateAdminTiendaStoreRequest(storeId, {
            isVerified: verified,
            verificationStatus: verified ? 'verified' : 'rejected',
        });
        void load();
    };

    const handleSuspend = async (storeId: string, suspend: boolean) => {
        await moderateAdminTiendaStoreRequest(storeId, {
            isSuspended: suspend,
            suspendedReason: suspend ? 'Suspendida preventivamente por seguridad antifraude' : null,
        });
        void load();
    };

    const handleResolveReport = async (reportId: string, status: 'resolved' | 'dismissed') => {
        await resolveAdminTiendaReportRequest(reportId, { status });
        void load();
    };

    return (
        <div className="container-app panel-page space-y-5 py-6">
            <PanelPageHeader
                title="SimpleTiendas"
                description="Verificación de tiendas, denuncias de compradores y suspensiones."
                actions={
                    <PanelButton variant="secondary" onClick={() => void load()} disabled={loading}>
                        <IconRefresh size={16} /> Actualizar
                    </PanelButton>
                }
            />

            {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}

            {loading ? (
                <SkeletonList count={5} />
            ) : (
                <>
                    {/* Reportes antifraude */}
                    <PanelCard className="space-y-3">
                        <h2 className="flex items-center gap-2 text-sm font-semibold text-(--fg)">
                            <IconAlertTriangle size={18} className="text-warning" />
                            Reportes antifraude ({data?.reports.length ?? 0})
                        </h2>
                        {data?.reports.length ? (
                            <div className="divide-y divide-(--border) text-xs">
                                {data.reports.map((rep) => (
                                    <div key={rep.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                                        <div>
                                            <p className="font-semibold">
                                                {rep.reason}{' '}
                                                {rep.storeName ? `· Tienda: ${rep.storeName}` : ''}
                                            </p>
                                            <p className="text-(--fg-muted)">
                                                Reportado por {rep.reporterEmail} · Estado: <strong>{REPORT_STATUS_LABELS[rep.status] ?? rep.status}</strong>
                                            </p>
                                            {rep.details ? <p className="mt-1 text-(--fg-muted)">{rep.details}</p> : null}
                                        </div>
                                        {rep.status === 'open' ? (
                                            <div className="flex gap-2">
                                                <PanelButton
                                                    type="button"
                                                    variant="primary"
                                                    onClick={() => void handleResolveReport(rep.id, 'resolved')}
                                                    size="sm"
                                                >
                                                    Marcar resuelto
                                                </PanelButton>
                                                <PanelButton
                                                    type="button"
                                                    variant="secondary"
                                                    onClick={() => void handleResolveReport(rep.id, 'dismissed')}
                                                    size="sm"
                                                >
                                                    Descartar
                                                </PanelButton>
                                            </div>
                                        ) : null}
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <p className="text-xs text-(--fg-muted)">Sin reportes pendientes.</p>
                        )}
                    </PanelCard>

                    {/* Tiendas y verificación de RUT */}
                    <PanelCard className="space-y-3">
                        <h2 className="flex items-center gap-2 text-sm font-semibold text-(--fg)">
                            <IconShieldCheck size={18} />
                            Tiendas registradas ({data?.stores.length ?? 0})
                        </h2>
                        <div className="divide-y divide-(--border) text-xs">
                            {data?.stores.map((st) => (
                                <div key={st.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                                    <div>
                                        <p className="text-sm font-bold">
                                            {st.displayName} <span className="font-normal text-(--fg-muted)">(/tienda/{st.slug})</span>
                                        </p>
                                        <p className="text-(--fg-muted)">
                                            RUT: {st.taxId || 'No informado'} · Razón social: {st.legalName || 'No informada'} · Verificación:{' '}
                                            <strong>{VERIFICATION_LABELS[st.verificationStatus] ?? st.verificationStatus}</strong> · {st.completedOrdersCount} ventas
                                        </p>
                                    </div>
                                    <div className="flex flex-wrap gap-2">
                                        {!st.isVerified ? (
                                            <PanelButton
                                                type="button"
                                                variant="primary"
                                                onClick={() => void handleVerify(st.id, true)}
                                                size="sm"
                                            >
                                                <IconCheck size={13} /> Verificar tienda
                                            </PanelButton>
                                        ) : (
                                            <PanelButton
                                                type="button"
                                                variant="secondary"
                                                onClick={() => void handleVerify(st.id, false)}
                                                size="sm"
                                            >
                                                Quitar sello
                                            </PanelButton>
                                        )}
                                        <PanelButton
                                            type="button"
                                            variant={st.isSuspended ? 'secondary' : 'danger'}
                                            size="sm"
                                            onClick={() => void handleSuspend(st.id, !st.isSuspended)}
                                        >
                                            {st.isSuspended ? 'Reactivar tienda' : 'Suspender tienda'}
                                        </PanelButton>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </PanelCard>
                </>
            )}
        </div>
    );
}
