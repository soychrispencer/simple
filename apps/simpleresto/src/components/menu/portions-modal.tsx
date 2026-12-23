'use client';

import { useState, type FormEvent } from 'react';
import { FormError, PanelButton, PanelField, PanelScrollModal } from '@simple/ui/panel';
import { restoCatalogApi, type RestoProduct } from '@/lib/resto-api';
import { useIdempotentKey } from '@/lib/use-idempotent-key';

/** Cuántas porciones quedan hoy: cada venta descuenta y en 0 queda agotado. */
export function PortionsModal({ locationId, product, onClose, onSaved }: { locationId: string; product: RestoProduct; onClose: () => void; onSaved: (product: RestoProduct) => void }) {
    const key = useIdempotentKey('set-portions');
    const [value, setValue] = useState(product.remaining === null ? '' : String(product.remaining));
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function save(remaining: number | null) {
        setSaving(true);
        const result = await restoCatalogApi.setAvailability(locationId, product.id, true, key.keyFor({ remaining }), remaining);
        setSaving(false);
        if (result.ok) onSaved(result.data);
        else setError(result.error.message);
    }
    function submit(event: FormEvent) {
        event.preventDefault();
        if (value.trim()) void save(Number(value));
    }

    return (
        <PanelScrollModal
            open
            size="sm"
            title={`Porciones de ${product.name}`}
            onClose={() => (saving ? undefined : onClose())}
            footer={(
                <div className="flex w-full justify-end gap-2">
                    {product.remaining !== null ? <PanelButton variant="secondary" className="h-11" disabled={saving} onClick={() => void save(null)}>Dejar de contar</PanelButton> : null}
                    <PanelButton variant="primary" className="h-11 px-5" loading={saving} disabled={!value.trim()} onClick={submit}>Guardar</PanelButton>
                </div>
            )}
        >
            <form onSubmit={submit} className="grid gap-4" noValidate>
                <PanelField label="Quedan">
                    <input className="form-input tabular-nums" inputMode="numeric" value={value} maxLength={4} autoFocus onChange={(event) => setValue(event.target.value.replace(/\D/g, ''))} />
                </PanelField>
                <p className="text-sm text-fg-secondary">Cada venta descuenta. Al llegar a 0 queda agotado y tus clientes ven cuando quedan pocas.</p>
                {error ? <FormError>{error}</FormError> : null}
            </form>
        </PanelScrollModal>
    );
}
