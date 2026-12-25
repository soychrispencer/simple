'use client';

import type { CSSProperties } from 'react';
import { BUSINESS_CALENDAR_COLORS } from '@simple/utils';
import { PanelField } from './panel-display.js';

export type BusinessCatalogCalendarColorFieldProps = {
    value: string;
    onChange: (color: string) => void;
    className?: string;
    label?: string;
    hint?: string;
};

export function BusinessCatalogCalendarColorField({
    value,
    onChange,
    className = 'md:col-span-2',
    label = 'Color en calendario',
    hint = 'Identifica este servicio en tu agenda y al sincronizar con Google Calendar.',
}: BusinessCatalogCalendarColorFieldProps) {
    return (
        <PanelField
            label={label}
            hint={hint}
            className={className}
        >
            <div className="flex flex-wrap gap-2">
                {BUSINESS_CALENDAR_COLORS.map((color) => (
                    <button
                        key={color}
                        type="button"
                        onClick={() => onChange(color)}
                        aria-label={`Color ${color}`}
                        aria-pressed={value === color}
                        className={`h-8 w-8 rounded-full bg-(--swatch) outline-2 outline-offset-2 transition-transform hover:scale-110 ${value === color ? 'outline-(--swatch)' : 'outline-transparent'}`}
                        style={{ '--swatch': color } as CSSProperties}
                    />
                ))}
            </div>
        </PanelField>
    );
}
