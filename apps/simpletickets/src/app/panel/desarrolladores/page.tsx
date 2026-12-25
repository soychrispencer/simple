'use client';

import { useCallback, useEffect, useState } from 'react';
import { IconCopy, IconSend, IconTrash } from '@tabler/icons-react';
import { SimpleLoading, SimpleMenu } from '@simple/ui/layout';
import { PanelAccountShell, PanelTextField, usePanelConfirm, useToast } from '@simple/ui/panel';
import type { TicketApiKeyView, TicketWebhookDeliveryView, TicketWebhookEndpointView } from '@simple/types';
import { accountTabs } from '@/components/panel/panel-section-tabs';
import {
    createDeveloperApiKey,
    createDeveloperWebhook,
    deleteDeveloperWebhook,
    fetchTicketDevelopers,
    revokeDeveloperApiKey,
    testDeveloperWebhook,
} from '@/lib/tickets-api';
import { formatShortDate } from '@/lib/format';

const WEBHOOK_EVENTS: Record<string, string> = {
    'order.paid': 'Venta pagada',
    'ticket.checked_in': 'Alguien entró',
    'ticket.transferred': 'Entrada transferida',
    'event.cancelled': 'Evento cancelado',
};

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
    const [selectedEvents, setSelectedEvents] = useState<string[]>(Object.keys(WEBHOOK_EVENTS));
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
            toast('Llave creada', 'success');
            await load();
        } catch (err) {
            toast(err instanceof Error ? err.message : 'No pudimos crear la llave', 'error');
        }
    }

    async function handleRevokeKey(k: TicketApiKeyView) {
        const ok = await confirm({
            title: `Revocar ${k.name}`,
            message: 'Cualquier integración que use esta clave dejará de autenticarse de inmediato.',
            confirmLabel: 'Revocar',
            tone: 'danger',
        });
        if (!ok) return;
        try {
            await revokeDeveloperApiKey(k.id);
            toast('Llave revocada', 'success');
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
            toast('Aviso agregado', 'success');
            await load();
        } catch (err) {
            toast(err instanceof Error ? err.message : 'No pudimos registrar el webhook', 'error');
        }
    }

    async function handleTestWebhook(id: string) {
        try {
            const res = await testDeveloperWebhook(id);
            toast(res.delivered > 0 ? 'Tu sistema respondió bien' : 'Tu sistema no respondió como se espera', res.delivered > 0 ? 'success' : 'error');
            await load();
        } catch (err) {
            toast(err instanceof Error ? err.message : 'Error enviando ping', 'error');
        }
    }

    async function handleDeleteWebhook(ep: TicketWebhookEndpointView) {
        const ok = await confirm({
            title: 'Eliminar aviso',
            message: `Se detendrán los envíos automáticos a ${ep.url}.`,
            confirmLabel: 'Eliminar',
            tone: 'danger',
        });
        if (!ok) return;
        try {
            await deleteDeveloperWebhook(ep.id);
            toast('Aviso eliminado', 'success');
            await load();
        } catch (err) {
            toast(err instanceof Error ? err.message : 'Error eliminando webhook', 'error');
        }
    }

    const copy = (value: string, done: string) => { void navigator.clipboard?.writeText(value); toast(done, 'success'); };
    return (
        <PanelAccountShell tabs={accountTabs} activeKey="integraciones" description="Para conectar tus propios sistemas: consulta por API y avisos automáticos firmados.">
            <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
                {revealedKey ? <Secret title="Guarda esta llave ahora" detail="No volverá a mostrarse completa." value={revealedKey} onCopy={() => copy(revealedKey, 'Llave copiada')} /> : null}
                {revealedSecret ? <Secret title="Clave para comprobar la firma" detail="Llega en X-SimpleTickets-Signature." value={revealedSecret} onCopy={() => copy(revealedSecret, 'Clave copiada')} /> : null}

                <section className="simple-card grid gap-4 p-6">
                    <div>
                        <h2 className="text-xl font-semibold tracking-tight">Llaves de API</h2>
                        <p className="mt-1 text-(--fg-muted)">Se usan en <code className="font-mono text-sm">/api/v1/tickets</code>.</p>
                    </div>
                    {loading ? <SimpleLoading label="Cargando llaves" /> : apiKeys.length ? (
                        <ul>
                            {apiKeys.map((k) => (
                                <li key={k.id} className="simple-row">
                                    <div className="min-w-0 flex-1"><p className="simple-row__title">{k.name}</p><p className="simple-row__detail font-mono">{k.keyPrefix}…</p></div>
                                    {k.isActive ? <SimpleMenu label={`Opciones de ${k.name}`} items={[{ label: 'Revocar', icon: <IconTrash size={20} />, onSelect: () => void handleRevokeKey(k) }]} /> : <span className="simple-tag">Revocada</span>}
                                </li>
                            ))}
                        </ul>
                    ) : null}
                    <form onSubmit={handleCreateKey} className="flex items-end gap-2">
                        <PanelTextField className="min-w-0 flex-1" label="Nombre de la llave" required value={keyName} onChange={setKeyName} placeholder="Sistema de la productora" />
                        <button type="submit" className="simple-chip simple-chip--ink">Crear</button>
                    </form>
                </section>

                <section className="simple-card grid gap-4 p-6">
                    <div>
                        <h2 className="text-xl font-semibold tracking-tight">Avisos automáticos</h2>
                        <p className="mt-1 text-(--fg-muted)">Enviamos un webhook a tu sistema cuando pasa algo.</p>
                    </div>
                    {endpoints.length ? (
                        <ul>
                            {endpoints.map((ep) => (
                                <li key={ep.id} className="simple-row">
                                    <div className="min-w-0 flex-1">
                                        <p className="simple-row__title">{ep.url}</p>
                                        <p className="simple-row__detail">{ep.lastStatusCode ? `Última respuesta ${ep.lastStatusCode}` : 'Sin envíos'}, {ep.events.map((name) => WEBHOOK_EVENTS[name] ?? name).join(', ').toLowerCase()}</p>
                                    </div>
                                    <SimpleMenu label={`Opciones de ${ep.url}`} items={[
                                        { label: 'Enviar una prueba', icon: <IconSend size={20} />, onSelect: () => void handleTestWebhook(ep.id) },
                                        { label: 'Eliminar', icon: <IconTrash size={20} />, separated: true, onSelect: () => void handleDeleteWebhook(ep) },
                                    ]} />
                                </li>
                            ))}
                        </ul>
                    ) : null}
                    <form onSubmit={handleCreateWebhook} className="grid gap-3">
                        <div className="flex items-end gap-2">
                            <PanelTextField className="min-w-0 flex-1" label="Dirección que recibe los avisos" type="url" required value={webhookUrl} onChange={setWebhookUrl} placeholder="https://" />
                            <button type="submit" className="simple-chip simple-chip--ink" disabled={!selectedEvents.length}>Agregar</button>
                        </div>
                        <div className="flex flex-wrap gap-x-6">
                            {Object.entries(WEBHOOK_EVENTS).map(([name, label]) => (
                                <label key={name} className="simple-check"><input type="checkbox" checked={selectedEvents.includes(name)} onChange={(e) => setSelectedEvents((prev) => (e.target.checked ? [...prev, name] : prev.filter((item) => item !== name)))} />{label}</label>
                            ))}
                        </div>
                    </form>
                </section>

                {deliveries.length > 0 ? (
                    <section className="simple-card px-6 pt-6 pb-2">
                        <h2 className="mb-1 text-xl font-semibold tracking-tight">Últimos envíos</h2>
                        <ul>
                            {deliveries.map((d) => (
                                <li key={d.id} className="simple-row">
                                    <div className="min-w-0 flex-1"><p className="simple-row__title">{WEBHOOK_EVENTS[d.eventName] ?? d.eventName}</p><p className="simple-row__detail">{formatShortDate(d.deliveredAt)}</p></div>
                                    <span className="simple-tag">{d.responseStatus ?? d.errorMessage ?? 'Sin respuesta'}</span>
                                </li>
                            ))}
                        </ul>
                    </section>
                ) : null}
            </div>
        </PanelAccountShell>
    );
}

function Secret({ title, detail, value, onCopy }: { title: string; detail: string; value: string; onCopy: () => void }) {
    return (
        <section role="status" className="simple-card simple-card--signal grid gap-3 p-6">
            <div><h2 className="text-xl font-semibold tracking-tight">{title}</h2><p className="text-sm">{detail}</p></div>
            <code className="font-mono text-sm break-all">{value}</code>
            <div><button type="button" className="simple-chip bg-black! text-white!" onClick={onCopy}><IconCopy size={18} aria-hidden />Copiar</button></div>
        </section>
    );
}
