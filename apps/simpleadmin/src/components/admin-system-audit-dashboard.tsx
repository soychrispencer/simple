'use client';

import { useCallback, useEffect, useState } from 'react';
import { IconHistory, IconRefresh, IconServer } from '@tabler/icons-react';
import {
    PanelButton,
    PanelCard,
    PanelEmptyState,
    PanelList,
    PanelListHeader,
    PanelListRow,
    PanelNotice,
    PanelPageHeader,
    PanelStatusBadge,
    SkeletonList,
} from '@simple/ui/panel';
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
            <div className="container-app panel-page py-6">
                <PanelNotice tone="warning">Esta sección está disponible solo para superadministradores.</PanelNotice>
            </div>
        );
    }

    const serviceChecks = flattenStatusEntries(statusData);

    return (
        <div className="container-app panel-page py-6">
            <PanelPageHeader
                title="Sistema y auditoría"
                description="Estado de integraciones del servidor y registro reciente de acciones administrativas."
                actions={
                    <PanelButton variant="secondary" onClick={() => void load()} disabled={loading}>
                        <IconRefresh size={16} /> Actualizar
                    </PanelButton>
                }
            />

            {error ? <PanelNotice tone="error" className="mb-5">{error}</PanelNotice> : null}

            {loading ? (
                <SkeletonList count={5} />
            ) : (
                <div className="space-y-6">
                    <PanelCard size="lg" className="space-y-4">
                        <div className="flex items-center gap-2">
                            <IconServer size={17} className="text-(--fg-muted)" />
                            <h2 className="text-sm font-semibold text-(--fg)">Servicios e integraciones</h2>
                        </div>
                        {serviceChecks.length === 0 ? (
                            <p className="text-sm text-(--fg-muted)">Sin indicadores reportados por el servidor.</p>
                        ) : (
                            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                                {serviceChecks.map((item) => (
                                    <div
                                        key={item.key}
                                        className="flex items-center justify-between gap-2 rounded-xl border border-(--border) bg-(--bg-subtle) px-3 py-2.5"
                                    >
                                        <div className="min-w-0">
                                            <p className="truncate text-sm font-medium text-(--fg)">{item.label}</p>
                                            {item.detail ? (
                                                <p className="truncate text-xs text-(--fg-muted)">{item.detail}</p>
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
                        <div className="flex items-center gap-2">
                            <IconHistory size={17} className="text-(--fg-muted)" />
                            <h2 className="text-sm font-semibold text-(--fg)">Últimas acciones administrativas</h2>
                        </div>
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
                                            <p className="truncate font-mono text-xs font-medium text-(--fg)">{entry.action}</p>
                                            {entry.entityId ? (
                                                <p className="truncate font-mono text-2xs text-(--fg-muted)">{entry.entityId}</p>
                                            ) : null}
                                        </div>
                                        <span className="truncate text-xs text-(--fg-secondary)">{entry.entityType ?? '—'}</span>
                                        <span className="text-right text-xs tabular-nums text-(--fg-muted)">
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
