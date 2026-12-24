'use client';

import type { BusinessServiceModality } from '@simple/utils';
import { PanelField } from './panel-display.js';

export type BusinessCatalogModalityFieldProps = {
    values: BusinessServiceModality;
    onChange: <K extends keyof BusinessServiceModality>(key: K, value: BusinessServiceModality[K]) => void;
    className?: string;
};

/** Toggles Online / Presencial — mismos en todas las verticales. */
export function BusinessCatalogModalityField({
    values,
    onChange,
    className,
}: BusinessCatalogModalityFieldProps) {
    return (
        <PanelField label="Modalidad" className={className}>
            <div className="flex gap-3">
                {([['isOnline', 'Online'], ['isPresential', 'Presencial']] as const).map(([key, label]) => (
                    <button
                        key={key}
                        type="button"
                        onClick={() => onChange(key, !values[key])}
                        className={`flex-1 rounded-button border px-3 py-2.5 text-sm transition-colors ${values[key] ? 'border-[color:var(--signal,var(--accent))] bg-[color-mix(in_srgb,var(--signal,var(--accent))_14%,var(--surface))] text-[color:var(--accent-ink,var(--accent))] font-semibold' : 'border-(--border) bg-transparent text-(--fg-secondary) font-normal'}`}
                    >
                        {label}
                    </button>
                ))}
            </div>
        </PanelField>
    );
}
