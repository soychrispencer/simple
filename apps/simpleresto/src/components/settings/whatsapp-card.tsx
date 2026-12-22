'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { IconBrandWhatsapp, IconCopy } from '@tabler/icons-react';
import { PanelButton, PanelField, PanelNotice, PanelSwitch, usePanelConfirm, useToast } from '@simple/ui/panel';
import { shortElapsedLabel, useNow } from '@/components/orders/use-now';
import { FieldControl } from '@/components/ui/field-control';
import { SettingsRow, SettingsSection } from '@/components/ui/settings-section';
import { messagingApi, type ConnectWhatsappInput, type RestoWhatsappConnection } from '@/lib/messaging-api';
import type { RestoLocation } from '@/lib/resto-api';
import { useLocationPatch } from '@/lib/use-location-patch';

const EMPTY: ConnectWhatsappInput = { phoneNumberId: '', wabaId: '', accessToken: '', appSecret: '' };
const FIELDS: Array<{ key: keyof ConnectWhatsappInput; label: string; secret?: boolean }> = [
    { key: 'phoneNumberId', label: 'Identificador del número de teléfono' },
    { key: 'wabaId', label: 'Identificador de la cuenta de WhatsApp Business' },
    { key: 'accessToken', label: 'Token de acceso permanente', secret: true },
    { key: 'appSecret', label: 'Clave secreta de la app', secret: true },
];

/** Número de WhatsApp del local y lo que puede hacer el asistente. Las llaves no se vuelven a mostrar. */
export function WhatsappCard({ location, onUpdated }: { location: RestoLocation; onUpdated: (location: RestoLocation) => void }) {
    const { toast } = useToast();
    const { confirm } = usePanelConfirm();
    const now = useNow();
    const { saving, patch } = useLocationPatch(location, onUpdated);
    const { whatsapp, pickup, reservations } = location.settings;
    const [connection, setConnection] = useState<RestoWhatsappConnection | null>(null);
    const [form, setForm] = useState(EMPTY);
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [error, setError] = useState<string | null>(null);
    const [editing, setEditing] = useState(false);
    const [busy, setBusy] = useState(false);
    const [knowledge, setKnowledge] = useState(whatsapp.knowledge);
    useEffect(() => setKnowledge(whatsapp.knowledge), [whatsapp.knowledge]);
    useEffect(() => {
        let cancelled = false;
        void messagingApi.connection(location.id).then((result) => { if (!cancelled && result.ok) setConnection(result.data); });
        return () => { cancelled = true; };
    }, [location.id]);
    if (!connection) return null;

    async function connect(event: FormEvent) {
        event.preventDefault();
        if (busy) return;
        setBusy(true);
        setError(null);
        setErrors({});
        const result = await messagingApi.connect(location.id, form);
        setBusy(false);
        if (!result.ok) {
            const fields = result.error.details?.fieldErrors ?? {};
            setErrors(fields);
            if (Object.keys(fields).length === 0) setError(result.error.message);
            return;
        }
        setForm(EMPTY);
        setEditing(false);
        setConnection(result.data);
        toast('Número conectado. Falta registrar la dirección en Meta.', 'success');
    }
    async function disconnect() {
        if (!await confirm({ title: '¿Desconectar WhatsApp?', message: 'Dejas de recibir y responder mensajes desde SimpleResto. Las conversaciones se conservan.', confirmLabel: 'Desconectar', tone: 'danger' })) return;
        setBusy(true);
        const result = await messagingApi.disconnect(location.id);
        setBusy(false);
        if (result.ok) setConnection(result.data);
        else toast(result.error.message, 'error');
    }
    const copy = (value: string) => void navigator.clipboard.writeText(value).then(() => toast('Copiado.', 'success'), () => toast('No pudimos copiarlo.', 'error'));

    const { connected, webhook, lastWebhookAt } = connection;
    const receiving = lastWebhookAt !== null;
    return (
        <SettingsSection
            id="whatsapp"
            title="WhatsApp"
            badge={<span className="rp-status" data-tone={connected ? (receiving ? 'success' : 'warning') : undefined}>{!connected ? 'Sin conectar' : receiving ? 'Conectado' : 'Falta un paso'}</span>}
            description={<>Responde a tus clientes y toma pedidos y reservas en el número de este local. Usa tu cuenta de WhatsApp Business: Meta te cobra a ti lo que corresponda. <Link href="/panel/mensajes" className="underline underline-offset-4">Ver mensajes</Link></>}
        >
            {connected && !editing ? (
                <div className="grid grid-cols-1 gap-6">
                    <div className="flex min-w-0 items-center gap-4">
                        <span className="rp-quick-icon"><IconBrandWhatsapp size={20} stroke={1.8} /></span>
                        <div className="min-w-0"><p className="truncate text-sm font-semibold">{connection.displayPhone}</p><p className="truncate text-[13px] text-fg-muted">{connection.verifiedName}{lastWebhookAt ? ` · último aviso hace ${shortElapsedLabel(lastWebhookAt, now)}` : ''}</p></div>
                    </div>
                    {webhook && !receiving ? (
                        <div className="grid grid-cols-1 gap-4 rounded-2xl border border-border p-4">
                            <p className="text-sm">En Meta, abre tu app, entra a WhatsApp → Configuración y pega estos datos en Webhook. Después suscribe el campo <strong>messages</strong>.</p>
                            {webhook.url ? [['Dirección', webhook.url], ['Token de verificación', webhook.verifyToken]].map(([label, value]) => (
                                <div key={label} className="flex min-w-0 items-center gap-3"><div className="min-w-0 flex-1"><p className="text-[13px] text-fg-muted">{label}</p><p className="truncate font-mono text-[13px]">{value}</p></div><PanelButton variant="secondary" className="h-10 px-4" onClick={() => copy(value)}><IconCopy size={16} /> Copiar</PanelButton></div>
                            )) : <PanelNotice tone="warning">Este servidor todavía no tiene una dirección pública para recibir mensajes.</PanelNotice>}
                        </div>
                    ) : null}
                    <div className="flex gap-2">
                        <PanelButton variant="secondary" className="h-10 px-4" disabled={busy} onClick={() => setEditing(true)}>Cambiar</PanelButton>
                        <PanelButton variant="secondary" className="h-10 px-4" disabled={busy} onClick={() => void disconnect()}>Desconectar</PanelButton>
                    </div>
                    <div className="grid grid-cols-1 gap-5 border-t border-border pt-5">
                        <SettingsRow title="Asistente" description="Responde solo y te avisa cuando prefieren hablar con alguien." control={<PanelSwitch checked={whatsapp.assistant} disabled={saving} onChange={(assistant) => void patch({ whatsapp: { ...whatsapp, assistant } })} ariaLabel="Asistente de WhatsApp" />} />
                        {whatsapp.assistant ? (
                            <>
                                <SettingsRow title="Tomar pedidos para retirar" description={pickup.enabled ? 'Muestra el total de tu carta y el cliente confirma.' : 'Activa primero los pedidos para retirar.'} control={<PanelSwitch checked={whatsapp.orders && pickup.enabled} disabled={saving || !pickup.enabled} onChange={(orders) => void patch({ whatsapp: { ...whatsapp, orders } })} ariaLabel="Tomar pedidos por WhatsApp" />} />
                                <SettingsRow title="Tomar reservas" description={reservations.enabled ? 'Ofrece solo horas con cupo.' : 'Activa primero las reservas en línea.'} control={<PanelSwitch checked={whatsapp.bookings && reservations.enabled} disabled={saving || !reservations.enabled} onChange={(bookings) => void patch({ whatsapp: { ...whatsapp, bookings } })} ariaLabel="Tomar reservas por WhatsApp" />} />
                                <form className="grid grid-cols-1 gap-3" onSubmit={(event) => { event.preventDefault(); void patch({ whatsapp: { ...whatsapp, knowledge: knowledge.trim() } }, 'Guardado.'); }}>
                                    <PanelField label="Qué más debe saber" hint="Estacionamiento, mascotas, medios de pago. Ya conoce tu carta, tu dirección y tu horario.">
                                        <textarea className="form-textarea min-h-28" maxLength={2000} value={knowledge} disabled={saving} onChange={(event) => setKnowledge(event.target.value)} />
                                    </PanelField>
                                    {knowledge.trim() !== whatsapp.knowledge ? <PanelButton type="submit" variant="secondary" className="h-11 justify-self-start px-5" loading={saving}>Guardar</PanelButton> : null}
                                </form>
                                <p className="text-[13px] text-fg-muted">Cada respuesta escrita cuenta en tu tope mensual de IA. Al llegar al tope, sigue respondiendo horario, carta y estado del pedido.</p>
                            </>
                        ) : null}
                    </div>
                </div>
            ) : (
                <form onSubmit={connect} noValidate className="grid grid-cols-1 gap-5">
                    <p className="text-sm text-fg-secondary">Necesitas una app de Meta con WhatsApp y tu número agregado. Los datos están en <a href="https://developers.facebook.com/apps" target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">Meta for Developers</a>.</p>
                    {FIELDS.map(({ key, label, secret }) => (
                        <PanelField key={key} label={label} required>
                            <FieldControl error={errors[key]}>
                                <input className="form-input" type={secret ? 'password' : 'text'} inputMode={secret ? undefined : 'numeric'} autoComplete="off" spellCheck={false} value={form[key]} onChange={(event) => setForm({ ...form, [key]: event.target.value })} />
                            </FieldControl>
                        </PanelField>
                    ))}
                    {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}
                    <div className="flex gap-2">
                        <PanelButton type="submit" variant="primary" className="h-11 px-5" loading={busy} disabled={Object.values(form).some((value) => !value.trim())}>Conectar</PanelButton>
                        {connected ? <PanelButton variant="secondary" className="h-11 px-5" disabled={busy} onClick={() => setEditing(false)}>Cancelar</PanelButton> : null}
                    </div>
                </form>
            )}
        </SettingsSection>
    );
}
