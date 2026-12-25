import { IconChevronLeft, IconChevronRight } from '@tabler/icons-react';
import { monthLabel, moveMonth } from './shared';

export function MonthPicker({ value, max, onChange }: { value: string; max: string; onChange: (month: string) => void }) {
    return (
        <div className="flex items-center gap-1" role="group" aria-label="Mes">
            <button type="button" className="rp-icon-button" aria-label="Mes anterior" onClick={() => onChange(moveMonth(value, -1))}><IconChevronLeft size={18} /></button>
            <span className="min-w-36 text-center text-sm font-semibold first-letter:uppercase" aria-live="polite">{monthLabel(value)}</span>
            <button type="button" className="rp-icon-button disabled:opacity-35" aria-label="Mes siguiente" disabled={value >= max} onClick={() => onChange(moveMonth(value, 1))}><IconChevronRight size={18} /></button>
        </div>
    );
}
