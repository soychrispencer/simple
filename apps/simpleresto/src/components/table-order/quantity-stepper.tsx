import { IconMinus, IconPlus, IconTrash } from '@tabler/icons-react';
import { MAX_QUANTITY } from './use-table-cart';

export function QuantityStepper({ value, min = 1, label, onChange }: { value: number; min?: 0 | 1; label: string; onChange: (value: number) => void }) {
    return (
        <div className="rm-stepper" role="group" aria-label={`Cantidad de ${label}`}>
            <button type="button" onClick={() => onChange(value - 1)} disabled={value <= min} aria-label={min === 0 && value === 1 ? `Quitar ${label}` : 'Uno menos'}>
                {min === 0 && value === 1 ? <IconTrash size={16} stroke={1.8} /> : <IconMinus size={16} stroke={2} />}
            </button>
            <span aria-live="polite">{value}</span>
            <button type="button" onClick={() => onChange(value + 1)} disabled={value >= MAX_QUANTITY} aria-label="Uno más">
                <IconPlus size={16} stroke={2} />
            </button>
        </div>
    );
}
