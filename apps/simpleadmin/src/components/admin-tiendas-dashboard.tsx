'use client';

import { useCallback, useEffect, useState } from 'react';
import { IconAlertTriangle, IconCheck, IconShieldCheck, IconX } from '@tabler/icons-react';
import { PanelButton, PanelNotice } from '@simple/ui/panel';
import {
    fetchAdminTiendasOverview,
    moderateAdminTiendaStoreRequest,
    resolveAdminTiendaReportRequest,
    type AdminTiendasOverview,
} from '@/lib/api';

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
        <div className="space-y-6">
            <div>
                <h1 className="text-2xl font-bold tracking-tight">SimpleTiendas · Moderación y Antifraude</h1>
                <p className="text-sm text-(--fg-muted)">
                    Aprueba verificaciones de RUT (Tienda Verificada), revisa denuncias de compradores y suspende tiendas fraudulentas.
                </p>
            </div>

            {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}

            {loading ? (
                <div className="rounded-xl border border-(--border) bg-(--surface) p-6 text-sm text-(--fg-muted)">Cargando…</div>
            ) : (
                <>
                    {/* Reportes antifraude */}
                    <section className="rounded-2xl border border-(--border) bg-(--surface) p-5">
                        <h2 className="mb-3 flex items-center gap-2 text-base font-bold">
                            <IconAlertTriangle size={18} className="text-amber-500" />
                            Reportes antifraude ({data?.reports.length ?? 0})
                        </h2>
                        {data?.reports.length ? (
                            <div className="divide-y divide-(--border) text-xs">
                                {data.reports.map((rep) => (
                                    <div key={rep.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                                        <div>
                                            <p className="font-semibold">
                                                [{rep.targetType.toUpperCase()}] {rep.reason}{' '}
                                                {rep.storeName ? `· Tienda: ${rep.storeName}` : ''}
                                            </p>
                                            <p className="text-(--fg-muted)">
                                                Reportado por {rep.reporterEmail} · Estado: <strong>{rep.status}</strong>
                                            </p>
                                            {rep.details ? <p className="mt-1 text-(--fg-muted)">{rep.details}</p> : null}
                                        </div>
                                        {rep.status === 'open' ? (
                                            <div className="flex gap-2">
                                                <PanelButton
                                                    type="button"
                                                    variant="primary"
                                                    onClick={() => void handleResolveReport(rep.id, 'resolved')}
                                                    className="h-8 px-3 text-xs"
                                                >
                                                    Marcar resuelto
                                                </PanelButton>
                                                <PanelButton
                                                    type="button"
                                                    variant="secondary"
                                                    onClick={() => void handleResolveReport(rep.id, 'dismissed')}
                                                    className="h-8 px-3 text-xs"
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
                    </section>

                    {/* Tiendas y verificación de RUT */}
                    <section className="rounded-2xl border border-(--border) bg-(--surface) p-5">
                        <h2 className="mb-3 flex items-center gap-2 text-base font-bold">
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
                                            <strong>{st.verificationStatus}</strong> · {st.completedOrdersCount} ventas
                                        </p>
                                    </div>
                                    <div className="flex flex-wrap gap-2">
                                        {!st.isVerified ? (
                                            <PanelButton
                                                type="button"
                                                variant="primary"
                                                onClick={() => void handleVerify(st.id, true)}
                                                className="h-8 px-3 text-xs"
                                            >
                                                <IconCheck size={13} className="mr-1" /> Verificar tienda
                                            </PanelButton>
                                        ) : (
                                            <PanelButton
                                                type="button"
                                                variant="secondary"
                                                onClick={() => void handleVerify(st.id, false)}
                                                className="h-8 px-3 text-xs"
                                            >
                                                Quitar sello
                                            </PanelButton>
                                        )}
                                        <button
                                            type="button"
                                            onClick={() => void handleSuspend(st.id, !st.isSuspended)}
                                            className={`inline-flex h-8 items-center gap-1 rounded-lg border px-3 text-xs font-semibold ${
                                                st.isSuspended
                                                    ? 'border-emerald-500/40 text-emerald-600'
                                                    : 'border-red-500/40 text-red-600'
                                            }`}
                                        >
                                            <IconX size={13} /> {st.isSuspended ? 'Reactivar tienda' : 'Suspender tienda'}
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </section>
                </>
            )}
        </div>
    );
}
