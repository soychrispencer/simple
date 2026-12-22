'use client';

import { useState, type FormEvent } from 'react';
import { PanelButton, PanelField, PanelNotice, PanelScrollModal } from '@simple/ui/panel';
import { FieldControl } from '@/components/ui/field-control';
import { customersApi, type RestoCustomer } from '@/lib/customers-api';
import type { RestoLocation } from '@/lib/resto-api';

export function CustomerFormModal({ location, customer, initialName = '', initialPhone = '', onClose, onSaved }: {
    location: RestoLocation;
    customer: RestoCustomer | null;
    initialName?: string;
    initialPhone?: string;
    onClose: () => void;
    onSaved: (customer: RestoCustomer) => void;
}) {
    const [name, setName] = useState(customer?.name ?? initialName);
    const [phone, setPhone] = useState(customer?.phone ?? initialPhone);
    const [email, setEmail] = useState(customer?.email ?? '');
    const [notes, setNotes] = useState(customer?.notes ?? '');
    const [marketing, setMarketing] = useState(customer?.marketing ?? false);
    const [consent, setConsent] = useState(customer !== null);
    const [busy, setBusy] = useState(false);
    const [errors, setErrors] = useState<Record<string, string>>({});

    async function submit(event: FormEvent) {
        event.preventDefault();
        if (busy) return;
        if (!consent) return setErrors({ consent: 'Pide permiso al cliente antes de guardar sus datos.' });
        setBusy(true);
        setErrors({});
        const input = { name: name.trim(), phone: phone.trim(), email: email.trim() || null, notes: notes.trim() || null, marketing };
        const result = customer ? await customersApi.update(location.id, customer.id, input) : await customersApi.create(location.id, input);
        setBusy(false);
        if (result.ok) onSaved(result.data);
        else setErrors(result.error.details?.fieldErrors ?? { form: result.error.message });
    }

    return (
        <PanelScrollModal open onClose={() => (busy ? undefined : onClose())} title={customer ? 'Editar cliente' : 'Nuevo cliente'} size="md">
            <form onSubmit={submit} noValidate className="grid gap-5">
                <PanelField label="Nombre" required><FieldControl error={errors.name}><input className="form-input" value={name} maxLength={80} autoFocus disabled={busy} onChange={(event) => setName(event.target.value)} aria-invalid={Boolean(errors.name)} /></FieldControl></PanelField>
                <PanelField label="Teléfono" required><FieldControl error={errors.phone}><input className="form-input" type="tel" inputMode="tel" value={phone} maxLength={30} disabled={busy} onChange={(event) => setPhone(event.target.value)} aria-invalid={Boolean(errors.phone)} /></FieldControl></PanelField>
                <PanelField label="Correo (opcional)"><FieldControl error={errors.email}><input className="form-input" type="email" value={email} maxLength={160} disabled={busy} onChange={(event) => setEmail(event.target.value)} aria-invalid={Boolean(errors.email)} /></FieldControl></PanelField>
                <PanelField label="Notas (opcional)"><FieldControl error={errors.notes}><textarea className="form-input min-h-20 resize-none py-3" value={notes} maxLength={500} disabled={busy} placeholder="Ej.: prefiere la terraza, alérgico al maní" onChange={(event) => setNotes(event.target.value)} /></FieldControl></PanelField>
                <div className="grid gap-3 text-sm">
                    {customer ? null : <label className="flex items-start gap-3"><input type="checkbox" className="rt-check mt-0.5" checked={consent} disabled={busy} onChange={(event) => setConsent(event.target.checked)} /><span>El cliente aceptó que guardemos su nombre y teléfono.</span></label>}
                    <label className="flex items-start gap-3"><input type="checkbox" className="rt-check mt-0.5" checked={marketing} disabled={busy} onChange={(event) => setMarketing(event.target.checked)} /><span>También aceptó recibir promociones.</span></label>
                    {errors.consent ? <p role="alert" className="text-(--color-error)">{errors.consent}</p> : null}
                </div>
                {errors.form ? <PanelNotice tone="error">{errors.form}</PanelNotice> : null}
                <PanelButton type="submit" variant="primary" className="h-12 w-full" loading={busy}>{customer ? 'Guardar' : 'Agregar cliente'}</PanelButton>
            </form>
        </PanelScrollModal>
    );
}
