'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { IconCopy, IconPlugConnected } from '@tabler/icons-react';
import { FormError, PanelButton, PanelField, PanelNotice, PanelSwitch, usePanelConfirm, useToast } from '@simple/ui/panel';
import { FieldControl } from '@/components/ui/field-control';
import { SettingsRow, SettingsSection } from '@/components/ui/settings-section';
import { restoApi, restoDeliveryApi, type RestoDeliveryConnection, type RestoDeliveryPickup, type RestoLocation } from '@/lib/resto-api';
import { useIdempotentKey } from '@/lib/use-idempotent-key';

type FieldErrors = Record<string, string>;

/** Cuenta de Uber Direct del negocio. Lo que se escribe aquí no se vuelve a mostrar. */
export function UberConnectionSection({ location, connection, onChange }: { location: RestoLocation; connection: RestoDeliveryConnection; onChange: (connection: RestoDeliveryConnection) => void }) {
    const { toast } = useToast();
    const { confirm } = usePanelConfirm();
    const [editing, setEditing] = useState(false);
    const [form, setForm] = useState({ customerId: '', clientId: '', clientSecret: '', testMode: false });
    const [webhookKey, setWebhookKey] = useState('');
    const [busy, setBusy] = useState<'connect' | 'webhook' | 'disconnect' | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
    const showForm = !connection.connected || editing;

    async function connect(event: FormEvent) {
        event.preventDefault();
        if (busy) return;
        setBusy('connect');
        setError(null);
        setFieldErrors({});
        const result = await restoDeliveryApi.connect(location.id, form);
        setBusy(null);
        if (!result.ok) {
            const errors = result.error.details?.fieldErrors ?? {};
            setFieldErrors(errors);
            if (Object.keys(errors).length === 0) setError(result.error.message);
            return;
        }
        setForm({ customerId: '', clientId: '', clientSecret: '', testMode: false });
        setEditing(false);
        onChange(result.data);
        toast('Uber Direct quedó conectado.', 'success');
    }

    async function saveWebhookKey(event: FormEvent) {
        event.preventDefault();
        if (busy || !webhookKey.trim()) return;
        setBusy('webhook');
        setFieldErrors({});
        const result = await restoDeliveryApi.setWebhookKey(location.id, webhookKey.trim());
        setBusy(null);
        if (!result.ok) {
            setFieldErrors({ webhookSigningKey: result.error.message });
            return;
        }
        setWebhookKey('');
        onChange(result.data);
        toast('Los avisos de Uber quedaron activos.', 'success');
    }

    async function disconnect() {
        const accepted = await confirm({
            title: '¿Desconectar Uber Direct?',
            message: 'Tu menú deja de recibir pedidos con despacho en todos tus locales. Borramos las credenciales guardadas.',
            confirmLabel: 'Desconectar',
            tone: 'danger',
        });
        if (!accepted) return;
        setBusy('disconnect');
        const result = await restoDeliveryApi.disconnect(location.id);
        setBusy(null);
        if (!result.ok) {
            toast(result.error.message, 'error');
            return;
        }
        onChange(result.data);
        toast('Uber Direct quedó desconectado.', 'success');
    }

    async function copyUrl(url: string) {
        try {
            await navigator.clipboard.writeText(url);
            toast('Dirección copiada.', 'success');
        } catch {
            toast('No pudimos copiar la dirección.', 'error');
        }
    }

    const field = (name: 'customerId' | 'clientId' | 'clientSecret', label: string) => (
        <PanelField label={label} required>
            <FieldControl error={fieldErrors[name]}>
                <input
                className="form-input"
                type={name === 'clientSecret' ? 'password' : 'text'}
                value={form[name]}
                onChange={(event) => setForm((current) => ({ ...current, [name]: event.target.value }))}
                autoComplete="off"
                spellCheck={false}
                disabled={busy !== null}
                aria-invalid={Boolean(fieldErrors[name])}
            />
            </FieldControl>
        </PanelField>
    );

    return (
        <SettingsSection
            id="uber-direct"
            title="Uber Direct"
            badge={<span className="rp-status" data-tone={connection.connected ? 'success' : undefined}>{connection.connected ? (connection.testMode ? 'Conectado · prueba' : 'Conectado') : 'Sin conectar'}</span>}
            description={<>Usa la cuenta de tu negocio: Uber te cobra cada reparto a ti y SimpleResto no agrega comisión. Las credenciales están en <a href="https://direct.uber.com" target="_blank" rel="noopener noreferrer" className="font-medium underline underline-offset-4">direct.uber.com</a>, pestaña Developer.</>}
        >
            {!showForm ? (
                <>
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex min-w-0 items-center gap-4">
                            <span className="rp-quick-icon"><IconPlugConnected size={20} stroke={1.8} /></span>
                            <div className="min-w-0">
                                <p className="text-sm font-semibold">{connection.testMode ? 'Cuenta de prueba' : 'Cuenta conectada'}</p>
                                <p className="truncate text-[13px] text-fg-muted">Customer ID {connection.customerId}</p>
                            </div>
                        </div>
                        <div className="flex gap-2">
                            <PanelButton variant="secondary" className="h-10 px-4" onClick={() => setEditing(true)}>Cambiar</PanelButton>
                            <PanelButton variant="secondary" className="h-10 px-4" loading={busy === 'disconnect'} onClick={() => void disconnect()}>Desconectar</PanelButton>
                        </div>
                    </div>
                    <div className="mt-6 border-t border-border pt-5">
                        <p className="flex items-center gap-2 text-sm font-medium">
                            Avisos automáticos <span className="rp-status" data-tone={connection.webhookReady ? 'success' : 'warning'}>{connection.webhookReady ? 'Activos' : 'Pendientes'}</span>
                        </p>
                        {connection.webhookReady ? (
                            <p className="mt-1 text-[13px] text-fg-muted">Uber informa cada cambio del reparto al momento.</p>
                        ) : !connection.webhookUrl ? (
                            <p className="mt-1 text-[13px] text-fg-muted">Se configuran cuando SimpleResto está publicado. Por ahora, el estado se actualiza cuando alguien mira el reparto.</p>
                        ) : (
                            <form onSubmit={saveWebhookKey} noValidate className="mt-3 grid gap-4">
                                <p className="text-[13px] text-fg-secondary">En Uber Direct, crea un webhook de estado de entregas con esta dirección y pega aquí la clave de firma que te entrega. Sin esto, el estado solo se actualiza mientras alguien mira el reparto.</p>
                                <div className="flex items-center gap-2">
                                    <code className="rd-code min-w-0 flex-1">{connection.webhookUrl}</code>
                                    <PanelButton type="button" variant="secondary" className="h-11 px-3" onClick={() => void copyUrl(connection.webhookUrl as string)}><IconCopy size={16} stroke={1.8} /> Copiar</PanelButton>
                                </div>
                                <PanelField label="Clave de firma">
                                    <div className="flex flex-col gap-2 sm:flex-row">
                                        <input className="form-input" type="password" autoComplete="off" aria-label="Clave de firma" value={webhookKey} onChange={(event) => setWebhookKey(event.target.value)} aria-invalid={Boolean(fieldErrors.webhookSigningKey)} />
                                        <PanelButton type="submit" variant="secondary" className="h-11 px-5" loading={busy === 'webhook'} disabled={!webhookKey.trim()}>Guardar</PanelButton>
                                    </div>
                                    {fieldErrors.webhookSigningKey ? <FormError className="mt-1.5">{fieldErrors.webhookSigningKey}</FormError> : null}
                                </PanelField>
                            </form>
                        )}
                    </div>
                </>
            ) : (
                <form onSubmit={connect} noValidate className="grid gap-5">
                    {field('customerId', 'Customer ID')}
                    <div className="grid gap-5 sm:grid-cols-2">
                        {field('clientId', 'Client ID')}
                        {field('clientSecret', 'Client Secret')}
                    </div>
                    <SettingsRow
                        title="Son credenciales de prueba"
                        description="Uber simula al repartidor y no se cobra nada."
                        control={<PanelSwitch checked={form.testMode} onChange={(testMode) => setForm((current) => ({ ...current, testMode }))} ariaLabel="Son credenciales de prueba" disabled={busy !== null} />}
                    />
                    {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}
                    <div className="flex gap-2">
                        <PanelButton type="submit" variant="primary" className="h-11 px-5" loading={busy === 'connect'} disabled={!form.customerId.trim() || !form.clientId.trim() || !form.clientSecret.trim()}>Conectar</PanelButton>
                        {editing ? <PanelButton type="button" variant="secondary" className="h-11 px-5" disabled={busy !== null} onClick={() => setEditing(false)}>Volver</PanelButton> : null}
                    </div>
                </form>
            )}
        </SettingsSection>
    );
}

const pickupForm = (location: RestoLocation) => {
    const pickup = location.settings.deliveryPickup;
    return {
        street: pickup?.street ?? location.addressLine ?? '',
        city: pickup?.city ?? '',
        state: pickup?.state ?? '',
        zip: pickup?.zip ?? '',
        phone: pickup?.phone ?? location.phone ?? '',
        notes: pickup?.notes ?? '',
    };
};

/** Dónde y con quién retira el repartidor. */
export function PickupSection({ location, onUpdated }: { location: RestoLocation; onUpdated: (location: RestoLocation) => void }) {
    const { toast } = useToast();
    const saveKey = useIdempotentKey('delivery-pickup');
    const [form, setForm] = useState(() => pickupForm(location));
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
    const saved = location.settings.deliveryPickup;
    const savedKey = JSON.stringify(saved);
    // Solo al guardar o cambiar de local: no debe borrar lo que se está escribiendo.
    useEffect(() => setForm(pickupForm(location)), [location.id, savedKey]);

    async function save(event: FormEvent) {
        event.preventDefault();
        if (saving) return;
        const deliveryPickup: RestoDeliveryPickup = { ...form, zip: form.zip.trim() || null, notes: form.notes.trim() || null };
        const body = { expectedVersion: location.version, deliveryPickup };
        setSaving(true);
        setError(null);
        setFieldErrors({});
        const result = await restoApi.updateLocationSettings(location.id, body, saveKey.keyFor(body));
        setSaving(false);
        if (!result.ok) {
            const fresh = result.error.code === 'version_conflict' ? result.error.details?.location as RestoLocation | undefined : undefined;
            if (fresh) onUpdated(fresh);
            const errors = result.error.details?.fieldErrors ?? {};
            setFieldErrors(errors);
            if (Object.keys(errors).length === 0) setError(fresh ? 'El local cambió en otro dispositivo. Revisa y vuelve a guardar.' : result.error.message);
            return;
        }
        saveKey.reset();
        onUpdated(result.data);
        toast('Punto de retiro guardado.', 'success');
    }

    const field = (name: keyof typeof form, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}, required = true) => {
        const message = fieldErrors[`deliveryPickup.${name}`];
        return (
            <PanelField label={label} required={required}>
                <FieldControl error={message}>
                    <input className="form-input" value={form[name]} onChange={(event) => setForm((current) => ({ ...current, [name]: event.target.value }))} disabled={saving} aria-invalid={Boolean(message)} {...props} />
                </FieldControl>
            </PanelField>
        );
    };

    return (
        <SettingsSection
            title="Punto de retiro"
            badge={saved ? null : <span className="rp-status" data-tone="warning">Falta completar</span>}
            description="La dirección exacta a la que llega el repartidor y el teléfono al que llama si no los encuentra."
        >
            <form onSubmit={save} noValidate className="grid gap-5">
                {field('street', 'Calle y número', { maxLength: 160 })}
                <div className="grid gap-5 sm:grid-cols-2">
                    {field('city', 'Comuna o ciudad', { maxLength: 80 })}
                    {field('state', 'Región o provincia', { maxLength: 80 })}
                    {field('phone', 'Teléfono', { type: 'tel', maxLength: 30 })}
                    {field('zip', 'Código postal (opcional)', { maxLength: 12 }, false)}
                </div>
                {field('notes', 'Indicaciones para el repartidor (opcional)', { maxLength: 280, placeholder: 'Ej.: entrar por la puerta lateral' }, false)}
                {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}
                <div><PanelButton type="submit" variant={saved ? 'secondary' : 'primary'} className="h-11 px-5" loading={saving}>Guardar</PanelButton></div>
            </form>
        </SettingsSection>
    );
}
