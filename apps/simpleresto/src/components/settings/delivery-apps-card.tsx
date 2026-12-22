'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { IconCopy, IconMoped, IconPlugConnectedX } from '@tabler/icons-react';
import { FormError, PanelButton, PanelField, PanelNotice, PanelScrollModal, PanelSelect, PanelSwitch, usePanelConfirm, useToast } from '@simple/ui/panel';
import { clockLabel } from '@/components/orders/use-now';
import { FieldControl } from '@/components/ui/field-control';
import { RowMenu } from '@/components/ui/row-menu';
import { SettingsRow, SettingsSection } from '@/components/ui/settings-section';
import { deliveryAppsApi, type DeliveryApp } from '@/lib/growth-api';

const NAME: Record<DeliveryApp['provider'], string> = { uber_eats: 'Uber Eats', rappi: 'Rappi' };
const HELP: Record<DeliveryApp['provider'], string> = {
    uber_eats: 'Uber debe aprobar primero la integración de tu cuenta. Los datos salen del panel de desarrolladores de Uber, y el ID de la tienda, de Uber Eats Manager.',
    rappi: 'Pide a tu ejecutivo de Rappi las credenciales de integración y el ID de tu tienda.',
};
const EMPTY = { storeId: '', clientId: '', clientSecret: '' };
const PREP = [10, 15, 20, 25, 30, 40, 50, 60];

/** Pedidos de las apps de delivery en la misma pantalla. Cada local conecta su propia tienda. */
export function DeliveryAppsCard({ locationId, timezone }: { locationId: string; timezone: string }) {
    const { toast } = useToast();
    const { confirm } = usePanelConfirm();
    const [apps, setApps] = useState<DeliveryApp[] | null>(null);
    const [connecting, setConnecting] = useState<DeliveryApp['provider'] | null>(null);
    const [form, setForm] = useState(EMPTY);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [fields, setFields] = useState<Record<string, string>>({});
    useEffect(() => {
        let cancelled = false;
        void deliveryAppsApi.list(locationId).then((result) => { if (!cancelled && result.ok) setApps(result.data); });
        return () => { cancelled = true; };
    }, [locationId]);
    if (!apps) return null;

    function open(app: DeliveryApp) {
        setForm({ ...EMPTY, storeId: app.storeId ?? '' });
        setError(null);
        setFields({});
        setConnecting(app.provider);
    }
    async function connect(event: FormEvent) {
        event.preventDefault();
        if (!connecting || busy) return;
        setBusy(true);
        setError(null);
        setFields({});
        const result = await deliveryAppsApi.connect(locationId, connecting, form);
        setBusy(false);
        if (!result.ok) {
            setFields((result.error.details?.fieldErrors as Record<string, string> | undefined) ?? {});
            return setError(result.error.message);
        }
        setApps(result.data);
        toast(`${NAME[connecting]} quedó conectada.`, 'success');
        setConnecting(null);
    }
    async function update(app: DeliveryApp, input: { autoAccept?: boolean; prepMinutes?: number }) {
        setBusy(true);
        const result = await deliveryAppsApi.update(locationId, app.provider, input);
        setBusy(false);
        if (result.ok) setApps(result.data);
        else toast(result.error.message, 'error');
    }
    async function disconnect(app: DeliveryApp) {
        if (!await confirm({ title: `¿Desconectar ${NAME[app.provider]}?`, message: 'Sus pedidos dejan de llegar aquí. Los que ya llegaron se conservan.', confirmLabel: 'Desconectar', tone: 'danger' })) return;
        const result = await deliveryAppsApi.disconnect(locationId, app.provider);
        if (result.ok) setApps(result.data);
        else toast(result.error.message, 'error');
    }
    const copy = (value: string) => void navigator.clipboard.writeText(value).then(() => toast('Dirección copiada.', 'success'), () => toast('No pudimos copiarla.', 'error'));

    return (
        <SettingsSection id="apps-delivery" title="Uber Eats y Rappi" description="Recibe sus pedidos en la misma pantalla y cocina que los demás. Al tomarlos o rechazarlos aquí, la app se entera sola.">
            <div className="grid gap-6">
                {apps.map((app) => (
                    <section key={app.provider} aria-label={NAME[app.provider]} className="grid gap-4 border-t border-border pt-5 first:border-0 first:pt-0">
                        <div className="flex items-center gap-4">
                            <span className="rp-quick-icon"><IconMoped size={20} stroke={1.8} /></span>
                            <div className="min-w-0 flex-1">
                                <p className="text-sm font-semibold">{NAME[app.provider]}</p>
                                <p className="truncate text-[13px] text-fg-muted">{!app.supported ? 'Disponible solo en Chile' : !app.connected ? 'Sin conectar' : [app.storeName ?? `Tienda ${app.storeId}`, app.lastOrderAt ? `último pedido ${clockLabel(app.lastOrderAt, timezone)}` : 'aún sin pedidos'].join(' · ')}</p>
                            </div>
                            {app.connected ? (
                                <RowMenu label={`Más acciones de ${NAME[app.provider]}`} items={[
                                    ...(app.webhookUrl ? [{ label: 'Copiar dirección de avisos', icon: <IconCopy size={16} stroke={1.8} />, onSelect: () => copy(app.webhookUrl as string) }] : []),
                                    { label: 'Cambiar credenciales', icon: <IconMoped size={16} stroke={1.8} />, onSelect: () => open(app) },
                                    { label: 'Desconectar', icon: <IconPlugConnectedX size={16} stroke={1.8} />, tone: 'danger' as const, onSelect: () => void disconnect(app) },
                                ]} />
                            ) : app.supported ? <PanelButton variant="secondary" className="h-10 px-4" onClick={() => open(app)}>Conectar</PanelButton> : null}
                        </div>
                        {app.lastError ? <PanelNotice tone="warning">{app.lastError}</PanelNotice> : null}
                        {app.connected && !app.cancelNotices ? <PanelNotice tone="neutral">{NAME[app.provider]} no nos avisará si cancela un pedido. Vuelve a guardar las credenciales para intentarlo otra vez.</PanelNotice> : null}
                        {app.connected ? (
                            <div className="grid gap-4">
                                <SettingsRow
                                    title="Tomar pedidos automáticamente"
                                    description="Pasan directo a la cocina. Si está apagado, tómalos en pocos minutos o la app los cancela."
                                    control={<PanelSwitch checked={app.autoAccept} disabled={busy} ariaLabel={`Tomar pedidos de ${NAME[app.provider]} automáticamente`} onChange={(autoAccept) => void update(app, { autoAccept })} />}
                                />
                                <SettingsRow
                                    title="Tiempo de preparación"
                                    description="Lo que se le informa a la app para enviar al repartidor."
                                    control={(
                                        <PanelSelect aria-label="Tiempo de preparación" className="w-36" value={String(app.prepMinutes)} disabled={busy} onChange={(event: { target: { value: string } }) => void update(app, { prepMinutes: Number(event.target.value) })}>
                                            {[...new Set([...PREP, app.prepMinutes])].sort((a, b) => a - b).map((minutes) => <option key={minutes} value={minutes}>{minutes} minutos</option>)}
                                        </PanelSelect>
                                    )}
                                />
                            </div>
                        ) : null}
                    </section>
                ))}
                <p className="text-[13px] text-fg-muted">PedidosYa exige firmar un acuerdo con ellos antes de entregar su documentación. Lo sumaremos cuando exista.</p>
            </div>
            <PanelScrollModal open={connecting !== null} onClose={() => setConnecting(null)} title={connecting ? `Conectar ${NAME[connecting]}` : ''} size="md">
                {connecting ? (
                    <form onSubmit={connect} className="grid gap-5">
                        <p className="text-sm text-fg-secondary">{HELP[connecting]}</p>
                        <PanelField label="ID de la tienda"><FieldControl error={fields.storeId}><input className="form-input" value={form.storeId} maxLength={80} autoComplete="off" disabled={busy} onChange={(event) => setForm({ ...form, storeId: event.target.value })} /></FieldControl></PanelField>
                        <PanelField label="Client ID"><FieldControl error={fields.clientId}><input className="form-input" value={form.clientId} maxLength={160} autoComplete="off" disabled={busy} onChange={(event) => setForm({ ...form, clientId: event.target.value })} /></FieldControl></PanelField>
                        <PanelField label="Client Secret" hint="Se guarda cifrado y no se vuelve a mostrar."><FieldControl error={fields.clientSecret}><input className="form-input" type="password" value={form.clientSecret} maxLength={300} autoComplete="new-password" disabled={busy} onChange={(event) => setForm({ ...form, clientSecret: event.target.value })} /></FieldControl></PanelField>
                        {error ? <FormError>{error}</FormError> : null}
                        <PanelButton type="submit" variant="primary" className="h-12 w-full" loading={busy} disabled={!form.storeId.trim() || !form.clientId.trim() || !form.clientSecret.trim()}>Conectar</PanelButton>
                    </form>
                ) : null}
            </PanelScrollModal>
        </SettingsSection>
    );
}
