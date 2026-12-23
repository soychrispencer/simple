'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { PanelButton, PanelField, PanelNotice, usePanelConfirm, useToast } from '@simple/ui/panel';
import { useResto } from '@/components/resto-context';
import { FieldControl } from '@/components/ui/field-control';
import { SettingsSection } from '@/components/ui/settings-section';
import { restoApi, type RestoApprovals } from '@/lib/resto-api';

/** Clave personal de quien administra: autoriza en el equipo de otra persona sin cerrar su sesión. */
export function ApprovalCard() {
    const { reload } = useResto();
    const { toast } = useToast();
    const { confirm } = usePanelConfirm();
    const [data, setData] = useState<RestoApprovals | null>(null);
    const [editing, setEditing] = useState(false);
    const [pin, setPin] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        void restoApi.approvals().then((result) => (result.ok ? setData(result.data) : setError(result.error.message)));
    }, []);

    async function save(event: FormEvent) {
        event.preventDefault();
        if (busy) return;
        if (pin.length < 4) return setError('Usa entre 4 y 6 números.');
        setBusy(true);
        const result = await restoApi.setApprovalPin(pin);
        setBusy(false);
        if (!result.ok) return setError(result.error.details?.fieldErrors?.pin ?? result.error.message);
        setData(result.data);
        setEditing(false);
        setPin('');
        toast('Tu clave quedó guardada.', 'success');
        void reload();
    }

    async function remove() {
        if (!await confirm({ title: '¿Quitar tu clave?', message: 'Ya no podrás autorizar anulaciones ni descuentos desde la sesión de otra persona.', confirmLabel: 'Quitar clave', tone: 'danger' })) return;
        const result = await restoApi.clearApprovalPin();
        if (!result.ok) return toast(result.error.message, 'error');
        setData(result.data);
        toast('Clave eliminada.', 'success');
        void reload();
    }

    const others = data ? data.people.length - Number(data.mine) : 0;
    return (
        <SettingsSection id="autorizaciones" title="Autorizaciones" description="Tu equipo puede pedir una anulación, una devolución o un descuento, y tú lo autorizas con tu clave en su pantalla.">
            {editing ? (
                <form onSubmit={save} noValidate className="grid gap-4">
                    <PanelField label={data?.mine ? 'Clave nueva' : 'Tu clave'} hint="Entre 4 y 6 números. No uses una fecha ni la clave de tu banco.">
                        <FieldControl error={error}>
                            <input className="form-input rs-pin" type="password" inputMode="numeric" autoComplete="new-password" autoFocus maxLength={6} value={pin} disabled={busy} aria-invalid={Boolean(error)} onChange={(event) => { setPin(event.target.value.replace(/\D/g, '')); setError(null); }} />
                        </FieldControl>
                    </PanelField>
                    <div className="flex gap-2">
                        <PanelButton type="submit" variant="primary" className="h-11 px-5" loading={busy}>Guardar clave</PanelButton>
                        <PanelButton variant="secondary" className="h-11 px-5" disabled={busy} onClick={() => { setEditing(false); setPin(''); setError(null); }}>Cancelar</PanelButton>
                    </div>
                </form>
            ) : error ? <PanelNotice tone="error">{error}</PanelNotice> : (
                <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="min-w-0">
                        <p className="text-sm font-medium">{data?.mine ? 'Tu clave está activa' : 'Aún no tienes clave'}</p>
                        <p className="mt-0.5 text-[13px] text-fg-muted">{others > 0 ? `${others === 1 ? 'Otra persona' : `Otras ${others} personas`} también ${others === 1 ? 'puede' : 'pueden'} autorizar.` : data?.mine ? 'Cada autorización queda en Finanzas › Auditoría.' : 'Sin una clave, solo quien administra puede anular y descontar desde su propia sesión.'}</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                        {data?.mine ? <PanelButton variant="secondary" className="h-11 px-4" onClick={() => void remove()}>Quitar</PanelButton> : null}
                        <PanelButton variant={data?.mine ? 'secondary' : 'primary'} className="h-11 px-5" disabled={!data} onClick={() => setEditing(true)}>{data?.mine ? 'Cambiar clave' : 'Crear clave'}</PanelButton>
                    </div>
                </div>
            )}
        </SettingsSection>
    );
}
