'use client';

import { useCallback, useEffect, useState } from 'react';
import { IconCopy, IconKey, IconPlus, IconSend, IconTrash, IconWebhook } from '@tabler/icons-react';
import type { TicketApiKeyView, TicketWebhookDeliveryView, TicketWebhookEndpointView } from '@simple/types';
import { PanelButton, PanelCard, PanelNotice, usePanelConfirm, useToast } from '@simple/ui/panel';
import { TicketsSettingsShell } from '@/components/panel/tickets-settings-shell';
import {
    createDeveloperApiKey,
    createDeveloperWebhook,
    deleteDeveloperWebhook,
    fetchTicketDevelopers,
    revokeDeveloperApiKey,
    testDeveloperWebhook,
} from '@/lib/tickets-api';
import { formatShortDate } from '@/lib/format';

const WEBHOOK_EVENT_OPTIONS = [
    'order.paid',
    'ticket.checked_in',
    'ticket.transferred',
    'event.cancelled',
];

export default function OrganizerDevelopersPage() {
    const { toast } = useToast();
    const { confirm } = usePanelConfirm();
    const [apiKeys, setApiKeys] = useState<TicketApiKeyView[]>([]);
    const [endpoints, setEndpoints] = useState<TicketWebhookEndpointView[]>([]);
    const [deliveries, setDeliveries] = useState<TicketWebhookDeliveryView[]>([]);
    const [loading, setLoading] = useState(true);

    const [keyName, setKeyName] = useState('');
    const [revealedKey, setRevealedKey] = useState<string | null>(null);
    const [webhookUrl, setWebhookUrl] = useState('');
    const [selectedEvents, setSelectedEvents] = useState<string[]>(WEBHOOK_EVENT_OPTIONS);
    const [revealedSecret, setRevealedSecret] = useState<string | null>(null);

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const res = await fetchTicketDevelopers();
            setApiKeys(res.apiKeys);
            setEndpoints(res.endpoints);
            setDeliveries(res.deliveries);
        } catch (err) {
            toast(err instanceof Error ? err.message : 'Error cargando configuración API', 'error');
        } finally {
            setLoading(false);
        }
    }, [toast]);

    useEffect(() => {
        void load();
    }, [load]);

    async function handleCreateKey(e: React.FormEvent) {
        e.preventDefault();
        if (!keyName.trim()) return;
        try {
            const res = await createDeveloperApiKey(keyName.trim());
            setRevealedKey(res.plainKey);
            setKeyName('');
            toast('API Key generada', 'success');
            await load();
        } catch (err) {
            toast(err instanceof Error ? err.message : 'No pudimos crear la API Key', 'error');
        }
    }

    async function handleRevokeKey(k: TicketApiKeyView) {
        const ok = await confirm({
            title: `Revocar API Key "${k.name}"`,
            message: 'Cualquier integración que use esta clave dejará de autenticarse de inmediato.',
            confirmLabel: 'Revocar',
            tone: 'danger',
        });
        if (!ok) return;
        try {
            await revokeDeveloperApiKey(k.id);
            toast('API Key revocada', 'success');
            await load();
        } catch (err) {
            toast(err instanceof Error ? err.message : 'Error revocando clave', 'error');
        }
    }

    async function handleCreateWebhook(e: React.FormEvent) {
        e.preventDefault();
        if (!webhookUrl.trim()) return;
        try {
            const res = await createDeveloperWebhook({
                url: webhookUrl.trim(),
                events: selectedEvents,
            });
            setRevealedSecret(res.signingSecret);
            setWebhookUrl('');
            toast('Webhook registrado', 'success');
            await load();
        } catch (err) {
            toast(err instanceof Error ? err.message : 'No pudimos registrar el webhook', 'error');
        }
    }

    async function handleTestWebhook(id: string) {
        try {
            const res = await testDeveloperWebhook(id);
            toast(res.delivered > 0 ? 'Ping webhook entregado (2xx)' : 'El servidor remoto no respondió 2xx', res.delivered > 0 ? 'success' : 'error');
            await load();
        } catch (err) {
            toast(err instanceof Error ? err.message : 'Error enviando ping', 'error');
        }
    }

    async function handleDeleteWebhook(ep: TicketWebhookEndpointView) {
        const ok = await confirm({
            title: 'Eliminar webhook',
            message: `Se detendrán los envíos automáticos a ${ep.url}.`,
            confirmLabel: 'Eliminar',
            tone: 'danger',
        });
        if (!ok) return;
        try {
            await deleteDeveloperWebhook(ep.id);
            toast('Webhook eliminado', 'success');
            await load();
        } catch (err) {
            toast(err instanceof Error ? err.message : 'Error eliminando webhook', 'error');
        }
    }

    return (
        <TicketsSettingsShell
            activeKey="desarrolladores"
            description="Integra SimpleTickets con tus propios sistemas mediante API REST (/api/v1/tickets/*) y notificaciones firmadas HMAC-SHA256."
        >
            <div className="space-y-6">

            {revealedKey ? (
                <PanelNotice tone="info">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                            <p className="font-semibold">Guarda esta API Key ahora (no volverá a mostrarse completa):</p>
                            <code className="mt-1 block font-mono text-xs">{revealedKey}</code>
                        </div>
                        <PanelButton
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                                void navigator.clipboard?.writeText(revealedKey);
                                toast('API Key copiada', 'success');
                            }}
                        >
                            <IconCopy size={14} />
                            Copiar
                        </PanelButton>
                    </div>
                </PanelNotice>
            ) : null}

            {revealedSecret ? (
                <PanelNotice tone="info">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                            <p className="font-semibold">Secret HMAC de firma webhook (X-SimpleTickets-Signature):</p>
                            <code className="mt-1 block font-mono text-xs">{revealedSecret}</code>
                        </div>
                        <PanelButton
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                                void navigator.clipboard?.writeText(revealedSecret);
                                toast('Secret copiado', 'success');
                            }}
                        >
                            <IconCopy size={14} />
                            Copiar
                        </PanelButton>
                    </div>
                </PanelNotice>
            ) : null}

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                {/* API Keys */}
                <PanelCard className="p-5 space-y-4">
                    <div className="flex items-center gap-2 text-sm font-semibold text-(--fg)">
                        <IconKey size={16} className="text-(--accent)" />
                        <span>API Keys (/api/v1/tickets/events)</span>
                    </div>
                    <form onSubmit={handleCreateKey} className="flex gap-2">
                        <input
                            type="text"
                            required
                            value={keyName}
                            onChange={(e) => setKeyName(e.target.value)}
                            placeholder="Ej: CRM Productora / App Puerta"
                            className="form-input h-9 flex-1 rounded-button border border-(--border) bg-(--bg-subtle) px-3 text-sm"
                        />
                        <PanelButton type="submit" size="sm">
                            <IconPlus size={14} />
                            Generar
                        </PanelButton>
                    </form>

                    {loading ? (
                        <p className="text-xs text-(--fg-muted)">Cargando claves…</p>
                    ) : apiKeys.length === 0 ? (
                        <p className="text-xs text-(--fg-muted)">Sin API Keys creadas.</p>
                    ) : (
                        <div className="space-y-2">
                            {apiKeys.map((k) => (
                                <div key={k.id} className="flex items-center justify-between rounded-xl border border-(--border) p-3 text-xs">
                                    <div>
                                        <p className="font-semibold text-(--fg)">{k.name}</p>
                                        <p className="font-mono text-(--fg-muted)">
                                            {k.keyPrefix}… · {k.isActive ? 'Activa' : 'Revocada'}
                                        </p>
                                    </div>
                                    {k.isActive ? (
                                        <PanelButton ariaLabel="Revocar llave" variant="danger" size="sm" onClick={() => void handleRevokeKey(k)}>
                                            <IconTrash size={14} />
                                        </PanelButton>
                                    ) : null}
                                </div>
                            ))}
                        </div>
                    )}
                </PanelCard>

                {/* Outbound Webhooks */}
                <PanelCard className="p-5 space-y-4">
                    <div className="flex items-center gap-2 text-sm font-semibold text-(--fg)">
                        <IconWebhook size={16} className="text-(--accent)" />
                        <span>Webhooks salientes</span>
                    </div>
                    <form onSubmit={handleCreateWebhook} className="space-y-3">
                        <div className="flex gap-2">
                            <input
                                type="url"
                                required
                                value={webhookUrl}
                                onChange={(e) => setWebhookUrl(e.target.value)}
                                placeholder="https://tu-sistema.cl/webhooks/simpletickets"
                                className="form-input h-9 flex-1 rounded-button border border-(--border) bg-(--bg-subtle) px-3 text-sm"
                            />
                            <PanelButton type="submit" size="sm">
                                <IconPlus size={14} />
                                Agregar
                            </PanelButton>
                        </div>
                        <div className="flex flex-wrap gap-2">
                            {WEBHOOK_EVENT_OPTIONS.map((ev) => {
                                const checked = selectedEvents.includes(ev);
                                return (
                                    <label key={ev} className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-(--border) px-2 py-1 text-2xs">
                                        <input
                                            type="checkbox"
                                            checked={checked}
                                            onChange={() =>
                                                setSelectedEvents((prev) =>
                                                    checked ? prev.filter((item) => item !== ev) : [...prev, ev],
                                                )
                                            }
                                        />
                                        <span className="font-mono">{ev}</span>
                                    </label>
                                );
                            })}
                        </div>
                    </form>

                    {endpoints.length === 0 ? (
                        <p className="text-xs text-(--fg-muted)">Sin endpoints registrados.</p>
                    ) : (
                        <div className="space-y-2">
                            {endpoints.map((ep) => (
                                <div key={ep.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-(--border) p-3 text-xs">
                                    <div className="min-w-0 flex-1">
                                        <p className="truncate font-mono font-semibold text-(--fg)">{ep.url}</p>
                                        <p className="text-2xs text-(--fg-muted)">
                                            Último HTTP: {ep.lastStatusCode ?? '—'} · Eventos: {ep.events.join(', ')}
                                        </p>
                                    </div>
                                    <div className="flex gap-1.5">
                                        <PanelButton variant="secondary" size="sm" onClick={() => void handleTestWebhook(ep.id)}>
                                            <IconSend size={13} />
                                            Ping
                                        </PanelButton>
                                        <PanelButton ariaLabel="Eliminar aviso automático" variant="danger" size="sm" onClick={() => void handleDeleteWebhook(ep)}>
                                            <IconTrash size={13} />
                                        </PanelButton>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </PanelCard>
            </div>

            {deliveries.length > 0 ? (
                <PanelCard className="overflow-hidden">
                    <div className="border-b border-(--border) px-4 py-3 text-sm font-semibold text-(--fg)">
                        Entregas recientes de webhooks ({deliveries.length})
                    </div>
                    <div className="overflow-x-auto">
                        <table className="table-stack w-full text-left text-xs">
                            <thead className="border-b border-(--border) bg-(--bg-subtle) text-(--fg-muted)">
                                <tr>
                                    <th className="px-4 py-2.5">Evento</th>
                                    <th className="px-4 py-2.5">Estado</th>
                                    <th className="px-4 py-2.5">HTTP</th>
                                    <th className="px-4 py-2.5">Fecha</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-(--border)">
                                {deliveries.map((d) => (
                                    <tr key={d.id}>
                                        <td data-label="Evento" className="px-4 py-2 font-mono font-semibold">{d.eventName}</td>
                                        <td data-label="Estado" className="px-4 py-2">{d.status}</td>
                                        <td data-label="HTTP" className="px-4 py-2">{d.responseStatus ?? d.errorMessage ?? '—'}</td>
                                        <td data-label="Fecha" className="px-4 py-2">{formatShortDate(d.deliveredAt)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </PanelCard>
            ) : null}
            </div>
        </TicketsSettingsShell>
    );
}
