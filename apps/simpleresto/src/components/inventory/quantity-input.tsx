'use client';

import { PanelSelect } from '@simple/ui/panel';
import type { RestoUnit } from '@/lib/inventory-api';
import { displayUnit, unitsFor } from '@/lib/units';

export type QuantityDraft = { text: string; unitId: string };

/** Cantidad con su unidad al lado: se escribe en kilos o gramos, como venga. */
export function QuantityInput({ value, unit, label, invalid = false, disabled = false, autoFocus = false, onChange }: {
    value: QuantityDraft;
    unit: RestoUnit;
    label: string;
    invalid?: boolean;
    disabled?: boolean;
    autoFocus?: boolean;
    onChange: (value: QuantityDraft) => void;
}) {
    const units = unitsFor(unit);
    return (
        <div className="flex gap-2">
            <input
                className="form-input min-w-0 flex-1 tabular-nums"
                inputMode="decimal"
                autoComplete="off"
                aria-label={label}
                aria-invalid={invalid}
                placeholder="0"
                maxLength={14}
                value={value.text}
                disabled={disabled}
                autoFocus={autoFocus}
                onChange={(event) => onChange({ ...value, text: event.target.value.replace(/[^\d.,]/g, '') })}
            />
            {units.length > 1 ? (
                <div className="w-20 shrink-0">
                    <PanelSelect value={displayUnit(value.unitId).id} aria-label={`Unidad de ${label.toLowerCase()}`} disabled={disabled} onChange={(event) => onChange({ ...value, unitId: event.target.value })}>
                        {units.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
                    </PanelSelect>
                </div>
            ) : <span className="flex w-10 shrink-0 items-center text-sm text-fg-muted">{units[0].label}</span>}
        </div>
    );
}
