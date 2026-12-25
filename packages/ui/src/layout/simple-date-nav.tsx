'use client';

import { IconChevronLeft, IconChevronRight } from '@tabler/icons-react';

/** ‹ Hoy ›: moverse entre fechas, en una sola pieza. */
export function SimpleDateNav({ onPrevious, onToday, onNext, unit }: {
    onPrevious: () => void;
    onToday: () => void;
    onNext: () => void;
    /** Cuánto avanza cada flecha, para lectores de pantalla: «Semana». */
    unit?: string;
}) {
    return (
        <div className="simple-group" role="group" aria-label="Fecha">
            <button type="button" onClick={onPrevious} aria-label={unit ? `${unit} anterior` : 'Anterior'} className="simple-round"><IconChevronLeft size={20} aria-hidden /></button>
            <button type="button" onClick={onToday} className="simple-chip">Hoy</button>
            <button type="button" onClick={onNext} aria-label={unit ? `${unit} siguiente` : 'Siguiente'} className="simple-round"><IconChevronRight size={20} aria-hidden /></button>
        </div>
    );
}
