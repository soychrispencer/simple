'use client';

import { useCallback, useEffect, useState } from 'react';
import { PanelCard, PanelEmptyState, PanelList, PanelListHeader, PanelListRow, PanelNotice, PanelPageHeader, PanelStatusBadge, SkeletonList } from '@simple/ui/panel';
import {
    fetchAdminGlobalAuditLogs,
    fetchAdminSystemStatus,
    type AdminGlobalAuditLogItem,
    type AdminSessionUser,
} from '@/lib/api';

const STATUS_LABELS: Record<string, string> = {
    database: 'Base de datos',
    smtp: 'Correo SMTP',
    googleAuth: 'Ingreso con Google',
    databaseConfigured: 'Base de datos',
    smtpConfigured: 'Envío de correos',
    mercadoPagoConfigured: 'Mercado Pago',
    instagramConfigured: 'Instagram',
    tiktokConfigured: 'TikTok',
    youtubeConfigured: 'YouTube',
    googleOAuthConfigured: 'Ingreso con Google',
    sessionConfigured: 'Sesiones',
    googleCalendar: 'Google Calendar',
    mercadoPago: 'Mercado Pago',
    mercadopago: 'Mercado Pago',
    whatsapp: 'WhatsApp Cloud',
    r2: 'Almacenamiento R2',
    storage: 'Almacenamiento',
    metaAds: 'Meta Ads',
    googleAds: 'Google Ads',
    gemini: 'Gemini AI',
    turnstile: 'Turnstile',
};

function flattenStatusEntries(status: Record<string, unknown>): Array<{ key: string; label: string; ok: boolean; detail: string | null }> {
    const entries: Array<{ key: string; label: string; ok: boolean; detail: string | null }> = [];
    for (const [key, value] of Object.entries(status)) {
        if (typeof value === 'boolean') {
            entries.push({ key, label: STATUS_LABELS[key] ?? key, ok: value, detail: null });
        } else if (value && typeof value === 'object') {
            const obj = value as Record<string, unknown>;
            const configured = typeof obj.configured === 'boolean'
                ? obj.configured
                : typeof obj.enabled === 'boolean'
                    ? obj.enabled
                    : typeof obj.ok === 'boolean'
                        ? obj.ok
                        : null;
            if (configured !== null) {
                const detail = typeof obj.provider === 'string'
                    ? obj.provider
                    : typeof obj.mode === 'string'
                        ? obj.mode
                        : null;
                entries.push({ key, label: STATUS_LABELS[key] ?? key, ok: configured, detail });
            }
        }
    }
    return entries;
}

export function AdminSystemAuditDashboard({ user }: { user: AdminSessionUser }) {
    const [statusData, setStatusData] = useState<Record<string, unknown>>({});
    const [logs, setLogs] = useState<AdminGlobalAuditLogItem[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    const load = useCallback(async () => {
        setLoading(true);
        setError('');
        try {
            const [status, auditLogs] = await Promise.all([
                fetchAdminSystemStatus(),
                fetchAdminGlobalAuditLogs(40),
            ]);
            setStatusData(status);
            setLogs(auditLogs);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No pudimos cargar el estado del sistema.');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void load();
    }, [load]);

    if (user.role !== 'superadmin') {
        return (
            <div className="simple-enter space-y-5">
                <PanelNotice tone="warning">Esta sección está disponible solo para superadministradores.</PanelNotice>
            </div>
        );
    }

    const serviceChecks = flattenStatusEntries(statusData);

    return (
        <div className="simple-enter space-y-5">
            <PanelPageHeader
                title="Sistema"
                description="Servicios conectados y últimos cambios."
                onRefresh={() => void load()}
                refreshing={loading}
            />

            {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}

            {loading ? (
                <SkeletonList count={5} />
            ) : (
                <div className="space-y-6">
                    <PanelCard size="lg" className="space-y-4">
                        <h2 className="text-xl font-semibold tracking-tight">Servicios</h2>
                        {serviceChecks.length === 0 ? (
                            <p className="text-sm text-(--fg-muted)">Sin indicadores reportados por el servidor.</p>
                        ) : (
                            <div className="grid grid-cols-1 gap-x-8 sm:grid-cols-2">
                                {serviceChecks.map((item) => (
                                    <div
                                        key={item.key}
                                        className="flex items-center justify-between gap-2 border-b border-(--border) py-3.5 last:border-0"
                                    >
                                        <div className="min-w-0">
                                            <p className="truncate font-semibold">{item.label}</p>
                                            {item.detail ? (
                                                <p className="truncate text-sm text-(--fg-muted)">{item.detail}</p>
                                            ) : null}
                                        </div>
                                        <PanelStatusBadge
                                            label={item.ok ? 'Activo' : 'Sin configurar'}
                                            tone={item.ok ? 'success' : 'neutral'}
                                            size="sm"
                                        />
                                    </div>
                                ))}
                            </div>
                        )}
                    </PanelCard>

                    <div className="space-y-3">
                        <h2 className="text-xl font-semibold tracking-tight">Últimos cambios</h2>
                        {logs.length === 0 ? (
                            <PanelEmptyState
                                title="Sin registros recientes"
                                description="Cuando un administrador ejecute acciones sobre usuarios, planes o moderación aparecerán aquí."
                            />
                        ) : (
                            <PanelList>
                                <PanelListHeader className="grid-cols-[minmax(0,1fr)_10rem_10rem]">
                                    <span>Acción</span>
                                    <span>Entidad</span>
                                    <span className="text-right">Fecha</span>
                                </PanelListHeader>
                                {logs.map((entry) => (
                                    <PanelListRow key={entry.id} className="grid-cols-[minmax(0,1fr)_10rem_10rem] items-center gap-3">
                                        <div className="min-w-0">
                                            <p className="truncate font-semibold">{entry.action}</p>
                                            {entry.entityId ? (
                                                <p className="truncate font-mono text-sm text-(--fg-muted)">{entry.entityId}</p>
                                            ) : null}
                                        </div>
                                        <span className="truncate text-(--fg-muted)">{entry.entityType ?? '—'}</span>
                                        <span className="text-right text-sm tabular-nums text-(--fg-muted)">
                                            {entry.createdAt
                                                ? new Date(entry.createdAt).toLocaleString('es-CL', {
                                                    day: '2-digit',
                                                    month: 'short',
                                                    hour: '2-digit',
                                                    minute: '2-digit',
                                                })
                                                : '—'}
                                        </span>
                                    </PanelListRow>
                                ))}
                            </PanelList>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
