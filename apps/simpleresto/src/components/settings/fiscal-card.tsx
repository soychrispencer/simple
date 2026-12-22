'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { IconReceipt } from '@tabler/icons-react';
import { PanelButton, PanelField, PanelNotice, PanelSwitch, usePanelConfirm, useToast } from '@simple/ui/panel';
import { FieldControl } from '@/components/ui/field-control';
import { SettingsRow, SettingsSection } from '@/components/ui/settings-section';
import { restoFiscalApi, type RestoFiscalConnection, type RestoPaymentMethod } from '@/lib/resto-api';

const METHODS: Array<{ id: RestoPaymentMethod; title: string; description: string }> = [
    { id: 'cash', title: 'Efectivo', description: 'Emite la boleta al registrar el cobro.' },
    { id: 'mercadopago', title: 'Mercado Pago', description: 'Emite la boleta cuando el pago se confirma.' },
    { id: 'card_manual', title: 'Tarjeta en tu máquina', description: 'Actívalo solo si el comprobante de tu máquina no vale como boleta; si no, declararías la venta dos veces.' },
    { id: 'other', title: 'Otro medio', description: 'Transferencias, vales y similares.' },
    { id: 'platform', title: 'Uber Eats y Rappi', description: 'Actívalo solo si en tu acuerdo con la app la boleta la emites tú.' },
];

/** Boleta electrónica con la cuenta de OpenFactura del negocio. La llave no se vuelve a mostrar. */
export function FiscalCard({ locationId }: { locationId: string }) {
    const { toast } = useToast();
    const { confirm } = usePanelConfirm();
    const [connection, setConnection] = useState<RestoFiscalConnection | null>(null);
    const [form, setForm] = useState({ apiKey: '', testMode: false });
    const [editing, setEditing] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [keyError, setKeyError] = useState<string | null>(null);

    useEffect(() => {
        let cancelled = false;
        void restoFiscalApi.connection(locationId).then((result) => {
            if (!cancelled && result.ok) setConnection(result.data);
        });
        return () => {
            cancelled = true;
        };
    }, [locationId]);

    if (!connection?.supported) return null;

    async function connect(event: FormEvent) {
        event.preventDefault();
        if (busy) return;
        setBusy(true);
        setError(null);
        setKeyError(null);
        const result = await restoFiscalApi.connect(locationId, { apiKey: form.apiKey.trim(), testMode: form.testMode });
        setBusy(false);
        if (!result.ok) {
            const field = result.error.details?.fieldErrors?.apiKey;
            if (field) setKeyError(field);
            else setError(result.error.message);
            return;
        }
        setForm({ apiKey: '', testMode: false });
        setEditing(false);
        setConnection(result.data);
        toast('La boleta electrónica quedó conectada.', 'success');
    }

    async function toggle(method: RestoPaymentMethod, on: boolean) {
        if (!connection) return;
        const before = connection;
        const autoMethods = on ? [...connection.autoMethods, method] : connection.autoMethods.filter((item) => item !== method);
        setConnection({ ...connection, autoMethods });
        setBusy(true);
        const result = await restoFiscalApi.updateSettings(locationId, autoMethods);
        setBusy(false);
        setConnection(result.ok ? result.data : before);
        if (!result.ok) toast(result.error.message, 'error');
    }

    async function disconnect() {
        const accepted = await confirm({
            title: '¿Desconectar la boleta electrónica?',
            message: 'Dejas de emitir boletas desde SimpleResto en todos tus locales. Las que ya se emitieron siguen en OpenFactura y en el SII.',
            confirmLabel: 'Desconectar',
            tone: 'danger',
        });
        if (!accepted) return;
        setBusy(true);
        const result = await restoFiscalApi.disconnect(locationId);
        setBusy(false);
        if (!result.ok) {
            toast(result.error.message, 'error');
            return;
        }
        setConnection(result.data);
    }

    const { connected, issuer, testMode } = connection;
    return (
        <SettingsSection
            id="boleta"
            title="Boleta electrónica"
            badge={<span className="rp-status" data-tone={connected ? (testMode ? 'warning' : 'success') : undefined}>{!connected ? 'Sin conectar' : testMode ? 'Modo de prueba' : 'Conectada'}</span>}
            description={<>Emite boletas ante el SII al cobrar, y la nota de crédito al anular. Usa la cuenta de tu empresa en <a href="https://www.openfactura.cl" target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">OpenFactura</a>, que administra tus folios y tu firma.</>}
        >
            {connected && !editing ? (
                <>
                    <div className="grid gap-4">
                        <div className="flex min-w-0 items-center gap-4">
                            <span className="rp-quick-icon"><IconReceipt size={20} stroke={1.8} /></span>
                            <div className="min-w-0">
                                <p className="truncate text-sm font-semibold">{issuer?.legalName}</p>
                                <p className="truncate text-[13px] text-fg-muted">RUT {issuer?.rut} · {issuer?.address}, {issuer?.commune}</p>
                            </div>
                        </div>
                        <div className="flex gap-2">
                            <PanelButton variant="secondary" className="h-10 px-4" disabled={busy} onClick={() => setEditing(true)}>Cambiar</PanelButton>
                            <PanelButton variant="secondary" className="h-10 px-4" disabled={busy} onClick={() => void disconnect()}>Desconectar</PanelButton>
                        </div>
                    </div>
                    {testMode ? <PanelNotice tone="warning" className="mt-5">Estás en modo de prueba: las boletas no tienen validez ante el SII.</PanelNotice> : null}
                    <div className="mt-6 grid gap-5 border-t border-border pt-5">
                        <p className="text-sm font-semibold">Emitir sola la boleta al cobrar con</p>
                        {METHODS.map(({ id, title, description }) => (
                            <SettingsRow
                                key={id}
                                title={title}
                                description={description}
                                control={<PanelSwitch checked={connection.autoMethods.includes(id)} onChange={(on) => void toggle(id, on)} ariaLabel={`Emitir boleta al cobrar con ${title}`} disabled={busy} />}
                            />
                        ))}
                        <p className="text-[13px] text-fg-muted">Las propinas voluntarias quedan fuera de la boleta. En la caja puedes emitir a mano cualquier cobro que no la tenga.</p>
                    </div>
                </>
            ) : (
                <form onSubmit={connect} noValidate className="grid gap-5">
                    <PanelField label="Llave de API de OpenFactura" required>
                        <FieldControl error={keyError ?? undefined}>
                            <input className="form-input" type="password" autoComplete="off" spellCheck={false} value={form.apiKey} disabled={busy} onChange={(event) => setForm((current) => ({ ...current, apiKey: event.target.value }))} aria-invalid={Boolean(keyError)} />
                        </FieldControl>
                    </PanelField>
                    <SettingsRow
                        title="Es una llave de prueba"
                        description="Las boletas se simulan y no llegan al SII."
                        control={<PanelSwitch checked={form.testMode} onChange={(testModeNext) => setForm((current) => ({ ...current, testMode: testModeNext }))} ariaLabel="Es una llave de prueba" disabled={busy} />}
                    />
                    {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}
                    <div className="flex gap-2">
                        <PanelButton type="submit" variant="primary" className="h-11 px-5" loading={busy} disabled={!form.apiKey.trim()}>Conectar</PanelButton>
                        {editing ? <PanelButton type="button" variant="secondary" className="h-11 px-5" disabled={busy} onClick={() => setEditing(false)}>Volver</PanelButton> : null}
                    </div>
                </form>
            )}
        </SettingsSection>
    );
}
