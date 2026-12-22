'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { FormError, PanelButton, PanelField, PanelNotice, PanelScrollModal } from '@simple/ui/panel';
import { FieldControl } from '@/components/ui/field-control';
import { restoOrderingApi, type RestoTable } from '@/lib/resto-api';
import { useIdempotentKey } from '@/lib/use-idempotent-key';

type Mode = 'many' | 'one';

export function AddTablesModal({
    open,
    locationId,
    suggestedFrom,
    onClose,
    onCreated,
}: {
    open: boolean;
    locationId: string;
    suggestedFrom: number;
    onClose: () => void;
    onCreated: (tables: RestoTable[]) => void;
}) {
    const batchKey = useIdempotentKey('create-tables-batch');
    const oneKey = useIdempotentKey('create-table');
    const [mode, setMode] = useState<Mode>('many');
    const [prefix, setPrefix] = useState('Mesa');
    const [from, setFrom] = useState(String(suggestedFrom));
    const [count, setCount] = useState('6');
    const [name, setName] = useState('');
    const [zone, setZone] = useState('');
    const [capacity, setCapacity] = useState('');
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

    useEffect(() => {
        if (!open) return;
        setFrom(String(suggestedFrom));
        setError(null);
        setFieldErrors({});
    }, [open, suggestedFrom]);

    const fromNumber = Number(from);
    const countNumber = Number(count);
    const preview = mode === 'many' && Number.isInteger(fromNumber) && Number.isInteger(countNumber) && countNumber > 0
        ? countNumber === 1 ? `${prefix.trim() || 'Mesa'} ${fromNumber}` : `${prefix.trim() || 'Mesa'} ${fromNumber} a ${prefix.trim() || 'Mesa'} ${fromNumber + countNumber - 1}`
        : null;

    async function handleSubmit(event: FormEvent) {
        event.preventDefault();
        if (saving) return;
        const capacityValue = capacity.trim() ? Number(capacity) : null;
        if (capacityValue !== null && (!Number.isInteger(capacityValue) || capacityValue < 1 || capacityValue > 99)) {
            setFieldErrors({ capacity: 'Usa un número entre 1 y 99.' });
            return;
        }
        setSaving(true);
        setError(null);
        setFieldErrors({});
        if (mode === 'many') {
            if (!Number.isInteger(fromNumber) || fromNumber < 1 || !Number.isInteger(countNumber) || countNumber < 1 || countNumber > 50) {
                setSaving(false);
                setFieldErrors({ count: 'Crea entre 1 y 50 mesas, desde el número 1 en adelante.' });
                return;
            }
            const body = { prefix: prefix.trim() || 'Mesa', from: fromNumber, count: countNumber, zone: zone.trim() || null, capacity: capacityValue };
            const result = await restoOrderingApi.createTablesBatch(locationId, body, batchKey.keyFor(body));
            setSaving(false);
            if (!result.ok) {
                setError(result.error.message);
                setFieldErrors(result.error.details?.fieldErrors ?? {});
                return;
            }
            batchKey.reset();
            onCreated(result.data);
            return;
        }
        const body = { name: name.trim(), zone: zone.trim() || null, capacity: capacityValue };
        if (!body.name) {
            setSaving(false);
            setFieldErrors({ name: 'Escribe el nombre de la mesa.' });
            return;
        }
        const result = await restoOrderingApi.createTable(locationId, body, oneKey.keyFor(body));
        setSaving(false);
        if (!result.ok) {
            setError(result.error.details?.fieldErrors ? null : result.error.message);
            setFieldErrors(result.error.details?.fieldErrors ?? {});
            return;
        }
        oneKey.reset();
        setName('');
        onCreated([result.data]);
    }

    return (
        <PanelScrollModal
            open={open}
            onClose={() => (saving ? undefined : onClose())}
            title="Agregar mesas"
            size="lg"
            footer={(
                <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                    <PanelButton variant="secondary" onClick={onClose} disabled={saving} className="h-11 w-full sm:w-auto">Cancelar</PanelButton>
                    <PanelButton type="submit" variant="primary" loading={saving} className="h-11 w-full px-5 sm:w-auto" onClick={(event) => void handleSubmit(event)}>
                        {mode === 'many' ? `Crear ${Number.isInteger(countNumber) && countNumber > 0 ? countNumber : ''} mesas`.replace('  ', ' ') : 'Crear mesa'}
                    </PanelButton>
                </div>
            )}
        >
            <form onSubmit={handleSubmit} noValidate className="grid gap-6">
                <div className="ro-segment" role="tablist" aria-label="Cómo agregar">
                    <button type="button" role="tab" aria-selected={mode === 'many'} onClick={() => setMode('many')}>Varias numeradas</button>
                    <button type="button" role="tab" aria-selected={mode === 'one'} onClick={() => setMode('one')}>Una con nombre</button>
                </div>

                {mode === 'many' ? (
                    <div className="grid gap-5 sm:grid-cols-3">
                        <PanelField label="Nombre base">
                            <input className="form-input" value={prefix} onChange={(event) => setPrefix(event.target.value)} maxLength={30} />
                        </PanelField>
                        <PanelField label="Desde el número">
                            <input className="form-input tabular-nums" inputMode="numeric" value={from} onChange={(event) => setFrom(event.target.value.replace(/\D/g, ''))} />
                        </PanelField>
                        <PanelField label="Cantidad">
                            <input className="form-input tabular-nums" inputMode="numeric" value={count} onChange={(event) => setCount(event.target.value.replace(/\D/g, ''))} aria-invalid={Boolean(fieldErrors.count || fieldErrors.from)} />
                        </PanelField>
                        {preview ? <p className="text-sm sm:col-span-3 text-fg-secondary">Se crearán <strong className="text-fg">{preview}</strong>. Las que ya existan se omiten.</p> : null}
                        {fieldErrors.count || fieldErrors.from ? <FormError className="sm:col-span-3">{fieldErrors.count ?? fieldErrors.from}</FormError> : null}
                    </div>
                ) : (
                    <PanelField label="Nombre" required hint="Ej.: Barra 2, Terraza o Ventana">
                        <FieldControl error={fieldErrors.name}>
                            <input className="form-input" value={name} onChange={(event) => setName(event.target.value)} maxLength={40} autoFocus aria-invalid={Boolean(fieldErrors.name)} />
                        </FieldControl>
                    </PanelField>
                )}

                <div className="grid gap-5 sm:grid-cols-2">
                    <PanelField label="Zona" hint="Opcional. Agrupa las mesas en el mapa.">
                        <input className="form-input" value={zone} onChange={(event) => setZone(event.target.value)} maxLength={40} placeholder="Ej.: Salón, Terraza" />
                    </PanelField>
                    <PanelField label="Personas" hint="Opcional">
                        <FieldControl error={fieldErrors.capacity}>
                            <input className="form-input tabular-nums" inputMode="numeric" value={capacity} onChange={(event) => setCapacity(event.target.value.replace(/\D/g, ''))} placeholder="4" aria-invalid={Boolean(fieldErrors.capacity)} />
                        </FieldControl>
                    </PanelField>
                </div>

                {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}
            </form>
        </PanelScrollModal>
    );
}
