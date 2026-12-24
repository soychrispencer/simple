'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { IconBrandWhatsapp, IconCheck, IconRefresh, IconShieldCheck } from '@tabler/icons-react';
import { ModernSelect } from '@simple/ui';
import {
    PanelButton,
    PanelCard,
    PanelEmptyState,
    PanelNotice,
    PanelPageHeader,
    PanelStatCard,
    PanelStatusBadge,
    SkeletonList,
} from '@simple/ui/panel';
import {
    completeAdminWhatsAppCoexistence,
    fetchAdminWhatsAppConnectionStatus,
    fetchAdminWhatsAppLogs,
    type AdminSessionUser,
    type AdminWhatsAppConnectionStatus,
    type AdminWhatsAppLogItem,
    type AdminWhatsAppLogsResponse,
} from '@/lib/api';

// These are public Meta identifiers. Environment overrides are useful for a separate staging app.
const META_APP_ID = process.env.NEXT_PUBLIC_META_APP_ID?.trim() || '1220805133562499';
const META_CONFIG_ID = process.env.NEXT_PUBLIC_WHATSAPP_EMBEDDED_SIGNUP_CONFIG_ID?.trim() || '1155121870348319';
const META_SDK_VERSION = 'v27.0';

type WhatsAppEmbeddedSignupSession = {
    wabaId: string;
    phoneNumberId?: string;
};

type FacebookLoginResponse = {
    authResponse?: { code?: string };
    status?: string;
};

type FacebookSdk = {
    init: (options: { appId: string; cookie: boolean; xfbml: boolean; version: string }) => void;
    login: (
        callback: (response: FacebookLoginResponse) => void,
        options: {
            config_id: string;
            response_type: 'code';
            override_default_response_type: true;
            extras: { setup: Record<string, never>; version: 'v5' };
        },
    ) => void;
};

declare global {
    interface Window {
        FB?: FacebookSdk;
        fbAsyncInit?: () => void;
    }
}

function connectionLabel(status: AdminWhatsAppConnectionStatus | null) {
    if (!status) return { label: 'Comprobando', tone: 'neutral' as const };
    if (status.connected) return { label: 'Conectado', tone: 'success' as const };
    if (status.error === 'meta_unavailable') return { label: 'No verificado', tone: 'warning' as const };
    if (!status.configured) return { label: 'Requiere configuración', tone: 'warning' as const };
    return { label: 'Pendiente de coexistencia', tone: 'info' as const };
}

function statusValue(value: string | boolean | null | undefined) {
    if (value === true) return 'Sí';
    if (value === false) return 'No';
    if (typeof value === 'string' && value) return value.replaceAll('_', ' ');
    return 'Sin dato';
}

const LOG_STATUS_OPTIONS = [
    { value: 'all', label: 'Todos los estados' },
    { value: 'sent', label: 'Enviados' },
    { value: 'failed', label: 'Fallidos' },
    { value: 'skipped', label: 'Omitidos' },
];

const EVENT_TYPE_LABELS: Record<string, string> = {
    confirmation: 'Confirmación cita',
    reminder_24h: 'Recordatorio 24h',
    reminder_30min: 'Recordatorio 30 min',
    cancellation: 'Cancelación cita',
    professional_new_booking: 'Aviso nueva reserva',
    test: 'Mensaje de prueba',
};

function whatsappLogBadge(status: string): { label: string; tone: 'success' | 'danger' | 'warning' | 'neutral' } {
    if (status === 'sent') return { label: 'Enviado', tone: 'success' };
    if (status === 'failed') return { label: 'Fallido', tone: 'danger' };
    if (status === 'skipped') return { label: 'Omitido', tone: 'warning' };
    return { label: status, tone: 'neutral' };
}

export function AdminWhatsAppSetup({ user }: { user: AdminSessionUser }) {
    const [status, setStatus] = useState<AdminWhatsAppConnectionStatus | null>(null);
    const [logsData, setLogsData] = useState<AdminWhatsAppLogsResponse | null>(null);
    const [logStatusFilter, setLogStatusFilter] = useState<'all' | 'sent' | 'failed' | 'skipped'>('all');
    const [loadingLogs, setLoadingLogs] = useState(true);
    const [logsError, setLogsError] = useState('');
    const [sdkReady, setSdkReady] = useState(false);
    const [loading, setLoading] = useState(true);
    const [connecting, setConnecting] = useState(false);
    const [message, setMessage] = useState('');
    const [error, setError] = useState('');
    const codeRef = useRef('');
    const sessionRef = useRef<WhatsAppEmbeddedSignupSession | null>(null);
    const finishingRef = useRef(false);
    const finishRef = useRef<() => Promise<void>>(async () => undefined);

    const refreshLogs = useCallback(async (filter = logStatusFilter) => {
        setLoadingLogs(true);
        setLogsError('');
        try {
            setLogsData(await fetchAdminWhatsAppLogs(filter));
        } catch (err) {
            setLogsError(err instanceof Error ? err.message : 'No pudimos cargar el monitor de envíos.');
        } finally {
            setLoadingLogs(false);
        }
    }, [logStatusFilter]);

    const refreshStatus = useCallback(async () => {
        setLoading(true);
        setError('');
        try {
            setStatus(await fetchAdminWhatsAppConnectionStatus());
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No se pudo consultar el estado real del número.');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { void refreshStatus(); }, [refreshStatus]);
    useEffect(() => { void refreshLogs(logStatusFilter); }, [logStatusFilter, refreshLogs]);

    useEffect(() => {
        let cancelled = false;
        const initialize = () => {
            if (cancelled || !window.FB) return;
            window.FB.init({ appId: META_APP_ID, cookie: false, xfbml: false, version: META_SDK_VERSION });
            setSdkReady(true);
        };

        window.fbAsyncInit = initialize;
        if (window.FB) {
            initialize();
        } else if (!document.querySelector('script[data-simple-meta-sdk="true"]')) {
            const script = document.createElement('script');
            script.src = 'https://connect.facebook.net/es_LA/sdk.js';
            script.async = true;
            script.defer = true;
            script.crossOrigin = 'anonymous';
            script.dataset.simpleMetaSdk = 'true';
            script.onerror = () => setError('No se pudo cargar el inicio de sesión seguro de Meta. Revisa la conexión e inténtalo de nuevo.');
            document.head.appendChild(script);
        }

        return () => { cancelled = true; };
    }, []);

    useEffect(() => {
        const handleMessage = (event: MessageEvent) => {
            let origin: URL;
            try { origin = new URL(event.origin); } catch { return; }
            if (origin.protocol !== 'https:' || !(origin.hostname === 'facebook.com' || origin.hostname.endsWith('.facebook.com'))) return;
            let payload = event.data as Record<string, unknown> | null;
            if (typeof event.data === 'string') {
                try { payload = JSON.parse(event.data) as Record<string, unknown>; } catch { return; }
            }
            if (!payload || payload.type !== 'WA_EMBEDDED_SIGNUP') return;

            const eventName = typeof payload.event === 'string' ? payload.event : '';
            const data = payload.data && typeof payload.data === 'object'
                ? payload.data as Record<string, unknown>
                : {};
            if (eventName === 'FINISH' || eventName === 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING') {
                const messagingAccountIds = Array.isArray(data.messaging_account_ids)
                    ? data.messaging_account_ids
                    : [];
                const wabaId = String(data.waba_id ?? data.wabaId ?? messagingAccountIds[0] ?? '');
                const rawPhoneNumberId = data.phone_number_id ?? data.phoneNumberId;
                const phoneNumberId = typeof rawPhoneNumberId === 'string' ? rawPhoneNumberId : undefined;
                if (!/^\d{5,30}$/.test(wabaId) || (phoneNumberId && !/^\d{5,30}$/.test(phoneNumberId))) {
                    setError('Meta terminó el registro, pero no entregó un identificador válido de la cuenta. Actualiza el estado y vuelve a conectar.');
                    return;
                }
                sessionRef.current = { wabaId, phoneNumberId };
                setMessage('Cuenta autorizada. Finalizando la conexión de WhatsApp…');
                void finishRef.current();
            } else if (eventName === 'CANCEL') {
                codeRef.current = '';
                sessionRef.current = null;
                setConnecting(false);
                setMessage('El registro se canceló antes de terminar.');
            } else if (eventName === 'ERROR') {
                codeRef.current = '';
                sessionRef.current = null;
                finishingRef.current = false;
                setConnecting(false);
                setError('Meta informó un error durante el registro. Vuelve a intentarlo y confirma que elegiste el número de Simple.');
            }
        };

        window.addEventListener('message', handleMessage);
        return () => window.removeEventListener('message', handleMessage);
    }, []);

    finishRef.current = async () => {
        const code = codeRef.current;
        const session = sessionRef.current;
        if (!code || !session || finishingRef.current) return;
        finishingRef.current = true;
        codeRef.current = '';
        sessionRef.current = null;
        setConnecting(true);
        setError('');
        try {
            const result = await completeAdminWhatsAppCoexistence({
                code,
                wabaId: session.wabaId,
                phoneNumberId: session.phoneNumberId,
            });
            setStatus(result.connection);
            setMessage(result.connection.connected
                ? 'WhatsApp Business quedó conectado a Cloud API y el webhook está suscrito.'
                : 'Meta aceptó la suscripción del webhook. El número todavía no aparece conectado a Cloud API; actualiza el estado después de confirmar el paso pendiente en WhatsApp Business.');
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No se pudo completar la conexión con Meta.');
        } finally {
            finishingRef.current = false;
            setConnecting(false);
        }
    };

    const beginSignup = () => {
        if (!window.FB || !sdkReady) {
            setError('El inicio de sesión de Meta todavía está cargando. Espera un momento y vuelve a intentarlo.');
            return;
        }
        codeRef.current = '';
        sessionRef.current = null;
        setMessage('Se abrirá el flujo oficial de Meta. Selecciona la cuenta de Simple y confirma el número en WhatsApp Business.');
        setError('');
        setConnecting(true);
        window.FB.login((response) => {
            const code = response.authResponse?.code;
            if (code) {
                codeRef.current = code;
                setMessage('Meta recibió la autorización. Revisa el mensaje oficial de Facebook Business en WhatsApp Business y confirma la conexión.');
                void finishRef.current();
            } else if (response.status !== 'connected') {
                setConnecting(false);
                setMessage('Meta cerró el flujo sin autorizar la conexión.');
            }
        }, {
            config_id: META_CONFIG_ID,
            response_type: 'code',
            override_default_response_type: true,
            extras: {
                setup: {},
                version: 'v5',
            },
        });
    };

    if (user.role !== 'superadmin') {
        return (
            <div className="simple-enter space-y-5">
                <PanelNotice tone="warning">La conexión del emisor de WhatsApp está disponible solo para superadministradores.</PanelNotice>
            </div>
        );
    }

    const connection = connectionLabel(status);

    return (
        <div className="simple-enter space-y-5">
            <PanelPageHeader
                title="WhatsApp"
                description="El número de Simple y sus envíos."
                onRefresh={() => void refreshStatus()}
                refreshing={loading || connecting}
            />

            {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}
            {message ? <PanelNotice tone={status?.connected ? 'success' : 'info'} className="mb-5">{message}</PanelNotice> : null}

            <PanelCard className="mb-5 p-5 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="flex min-w-0 items-start gap-4">
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-(--bg-subtle)">
                            <IconBrandWhatsapp size={27} stroke={1.8} />
                        </div>
                        <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-3">
                                <h2 className="text-xl font-semibold tracking-tight">Emisor de Simple</h2>
                                <PanelStatusBadge label={connection.label} tone={connection.tone} />
                            </div>
                            <p className="mt-1 text-sm text-(--fg-muted)">
                                {status?.phoneNumber || 'Sin número conectado'}{status?.verifiedName ? `, ${status.verifiedName}` : ''}
                            </p>
                        </div>
                    </div>
                    {status?.connected ? <IconCheck className="shrink-0 text-success" size={22} /> : null}
                </div>

                <div className="mt-6 grid grid-cols-2 gap-3 xl:grid-cols-4">
                    <StatusTile label="Modo de la cuenta" value={statusValue(status?.accountMode)} />
                    <StatusTile label="App" value={statusValue(status?.platformType)} />
                    <StatusTile label="WhatsApp Business App" value={statusValue(status?.businessAppConnected)} />
                    <StatusTile label="Avisos de Meta" value={status?.webhookConfigured ? 'Verificado y configurado' : 'Requiere configuración'} />
                </div>

                <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm text-(--fg-muted)">
                    <span>Recordatorios activos: {status?.remindersEnabled ? 'Sí' : 'No'}</span>
                    <span>Calidad del número: {statusValue(status?.qualityRating)}</span>
                    {status?.checkedAt ? <span>Revisado: {new Date(status.checkedAt).toLocaleString('es-CL')}</span> : null}
                </div>
            </PanelCard>

            <PanelCard className="p-5 sm:p-6">
                <div className="flex items-start gap-3">
                    <div className="mt-0.5 text-(--fg-secondary)"><IconShieldCheck size={21} /></div>
                    <div>
                        <h2 className="text-xl font-semibold tracking-tight">Conectar tu número</h2>
                        <p className="mt-1 max-w-3xl text-sm leading-relaxed text-(--fg-muted)">
                            Enlaza el número que ya usas en WhatsApp Business. No se copian contactos ni conversaciones, y no se envía nada mientras los recordatorios estén apagados.
                        </p>
                    </div>
                </div>

                {!status?.connected ? (
                    <div className="mt-5 flex flex-wrap items-center gap-3">
                        <PanelButton onClick={beginSignup} disabled={!sdkReady || connecting || loading || !status?.configured}>
                            <IconBrandWhatsapp size={17} />
                            {connecting ? 'Conectando…' : 'Conectar WhatsApp Business'}
                        </PanelButton>
                        {!sdkReady ? <span className="text-sm text-(--fg-muted)">Cargando inicio seguro de Meta…</span> : null}
                    </div>
                ) : (
                    <PanelNotice tone="success" className="mt-5">
                        El número está conectado y también funciona en WhatsApp Business.
                    </PanelNotice>
                )}

                {status?.error === 'meta_unavailable' ? (
                    <PanelNotice tone="warning" className="mt-4">Meta no respondió al chequeo. La integración no se considera lista y los recordatorios no se enviarán.</PanelNotice>
                ) : null}
                {status?.error === 'missing_configuration' ? (
                    <PanelNotice tone="warning" className="mt-4">Falta configurar las llaves de Meta en el servidor.</PanelNotice>
                ) : null}
            </PanelCard>

            <PanelCard className="p-5 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <h2 className="text-xl font-semibold tracking-tight">Envíos</h2>
                        <p className="text-sm text-(--fg-muted)">Últimos 7 días y los 40 más recientes.</p>
                    </div>
                    <div className="flex items-center gap-2">
                        <div className="w-44">
                            <ModernSelect
                                value={logStatusFilter}
                                onChange={(value) => setLogStatusFilter(value as 'all' | 'sent' | 'failed' | 'skipped')}
                                options={LOG_STATUS_OPTIONS}
                                ariaLabel="Filtrar envíos WhatsApp"
                            />
                        </div>
                        <PanelButton variant="secondary" disabled={loadingLogs} onClick={() => void refreshLogs(logStatusFilter)}>
                            <IconRefresh size={14} /> Actualizar
                        </PanelButton>
                    </div>
                </div>

                {logsData ? (
                    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                        <PanelStatCard label="Total" value={String(logsData.summary.total7d)} meta="Mensajes intentados" />
                        <PanelStatCard label="Enviados" value={String(logsData.summary.sent7d)} meta="Recibidos por Meta" />
                        <PanelStatCard label="Fallidos" value={String(logsData.summary.failed7d)} meta="Con error" />
                        <PanelStatCard label="Omitidos" value={String(logsData.summary.skipped7d)} meta="Sin saldo o no quiso recibir" />
                    </div>
                ) : null}

                {logsError ? <PanelNotice tone="error">{logsError}</PanelNotice> : null}

                {loadingLogs ? (
                    <SkeletonList count={4} />
                ) : !logsData || logsData.items.length === 0 ? (
                    <PanelEmptyState title="Sin registros de WhatsApp" description="No hay eventos de envío para este filtro." />
                ) : (
                    <div className="overflow-x-auto rounded-(--radius-small) border border-(--border)">
                        <table className="w-full text-left text-sm">
                            <thead className="border-b border-(--border) bg-(--bg-subtle) text-(--fg-muted)">
                                <tr>
                                    <th className="px-3 py-2.5 font-medium">Fecha</th>
                                    <th className="px-3 py-2.5 font-medium">Profesional</th>
                                    <th className="px-3 py-2.5 font-medium">Destinatario</th>
                                    <th className="px-3 py-2.5 font-medium">Tipo</th>
                                    <th className="px-3 py-2.5 font-medium">Estado</th>
                                    <th className="px-3 py-2.5 font-medium">Detalle</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-(--border)">
                                {logsData.items.map((entry: AdminWhatsAppLogItem) => {
                                    const badge = whatsappLogBadge(entry.status);
                                    return (
                                        <tr key={entry.id} className="hover:bg-(--bg-subtle)/50">
                                            <td className="whitespace-nowrap px-3 py-2.5 text-(--fg-muted)">
                                                {entry.createdAt ? new Date(entry.createdAt).toLocaleString('es-CL') : '—'}
                                            </td>
                                            <td className="px-3 py-2.5">
                                                {entry.professionalUserId ? (
                                                    <Link
                                                        href={`/cuentas?q=${encodeURIComponent(entry.professionalSlug || entry.professionalName || '')}&user=${encodeURIComponent(entry.professionalUserId)}`}
                                                        className="font-medium text-(--fg) underline decoration-(--border) underline-offset-2 hover:decoration-(--fg)"
                                                    >
                                                        {entry.professionalName || entry.professionalSlug || 'Sin nombre'}
                                                    </Link>
                                                ) : (
                                                    <span className="text-(--fg-muted)">{entry.professionalName || entry.professionalSlug || 'Sin perfil'}</span>
                                                )}
                                            </td>
                                            <td className="whitespace-nowrap px-3 py-2.5 font-mono text-sm text-(--fg)">
                                                {entry.recipient || '—'}
                                            </td>
                                            <td className="whitespace-nowrap px-3 py-2.5 text-(--fg-secondary)">
                                                {EVENT_TYPE_LABELS[entry.eventType] ?? entry.eventType}
                                            </td>
                                            <td className="whitespace-nowrap px-3 py-2.5">
                                                <PanelStatusBadge label={badge.label} tone={badge.tone} size="sm" />
                                            </td>
                                            <td className="max-w-xs break-words px-3 py-2.5 text-(--fg-muted)">
                                                {entry.errorMessage || '—'}
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </PanelCard>
        </div>
    );
}

function StatusTile({ label, value }: { label: string; value: string }) {
    return (
        <div className="rounded-(--radius-small) bg-(--bg-subtle) p-4">
            <p className="text-sm text-(--fg-muted)">{label}</p>
            <p className="mt-1 text-sm font-medium first-letter:uppercase text-(--fg)">{value}</p>
        </div>
    );
}
