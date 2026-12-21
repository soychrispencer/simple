'use client';

import { useState, type FormEvent } from 'react';
import { FormError, PanelButton } from '@simple/ui/panel';
import { restoTillApi, type RestoLocation } from '@/lib/resto-api';
import { useIdempotentKey } from '@/lib/use-idempotent-key';
import { MoneyInput, parseAmount } from './money-input';

/** Abrir caja: con cuánto efectivo parte el turno. */
export function OpenShiftForm({ location, onOpened }: { location: RestoLocation; onOpened: () => void }) {
    const { keyFor, reset } = useIdempotentKey('open-shift');
    const [amount, setAmount] = useState('');
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function submit(event: FormEvent) {
        event.preventDefault();
        if (saving) return;
        // Vacío = se parte sin sencillo.
        const float = amount.trim() ? parseAmount(amount, location.currency) : 0;
        if (float === null) {
            setError('Escribe un monto válido.');
            return;
        }
        setSaving(true);
        setError(null);
        const result = await restoTillApi.openShift(location.id, float, keyFor(float));
        setSaving(false);
        // Otra persona la abrió primero: ya está abierta, que es lo que se quería.
        if (!result.ok && result.error.code !== 'conflict') {
            setError(result.error.message);
            return;
        }
        reset();
        onOpened();
    }

    return (
        <form onSubmit={submit} noValidate className="grid gap-4">
            <div>
                <p className="mb-2 text-sm font-medium">Efectivo inicial</p>
                <MoneyInput value={amount} currency={location.currency} onChange={setAmount} label="Efectivo inicial" invalid={Boolean(error)} disabled={saving} />
                {error ? <FormError className="mt-1.5">{error}</FormError> : <p className="mt-1.5 text-[13px] text-fg-muted">El sencillo que dejas para dar vuelto.</p>}
            </div>
            <PanelButton type="submit" variant="primary" className="h-12 w-full" loading={saving}>Abrir caja</PanelButton>
        </form>
    );
}
