'use client';

import { useMemo, useState } from 'react';
import { IconSparkles, IconZoomIn, IconZoomOut } from '@tabler/icons-react';
import { findOrphanSeat, type TicketSeatView } from '@simple/types';
import { formatClp } from '@/lib/format';
import type { Checkout } from './use-checkout';

/** Primeras N butacas seguidas, desde la fila más cercana al escenario y lo más al centro posible. */
export function findBestSeats(seats: TicketSeatView[], count: number, preventOrphans = false): string[] {
    const rows = new Map<string, TicketSeatView[]>();
    for (const seat of seats) {
        const key = `${seat.section}|${seat.rowLabel}`;
        rows.set(key, [...(rows.get(key) ?? []), seat]);
    }
    for (const row of rows.values()) {
        row.sort((a, b) => a.posX - b.posX);
        const center = (row[0]!.posX + row.at(-1)!.posX) / 2;
        let best: { ids: string[]; distance: number } | null = null;
        for (let i = 0; i + count <= row.length; i += 1) {
            const block = row.slice(i, i + count);
            if (block.some((s) => s.status !== 'available')) continue;
            if (preventOrphans && findOrphanSeat(row, new Set(block.map((s) => s.id)))) continue;
            const distance = Math.abs((block[0]!.posX + block.at(-1)!.posX) / 2 - center);
            if (!best || distance < best.distance) best = { ids: block.map((s) => s.id), distance };
        }
        if (best) return best.ids;
    }
    return [];
}

export function SeatMapPicker({ checkout }: { checkout: Pick<Checkout, 'event' | 'seatIds' | 'selectSeats' | 'seatType' | 'types'> }) {
    const { event, seatIds, selectSeats, seatType, types } = checkout;
    const map = event.seatMap!;
    const [large, setLarge] = useState(false);
    const [together, setTogether] = useState(2);
    const [message, setMessage] = useState<string | null>(null);

    const sections = useMemo(() => map.sections.map((section) => {
        const rows = new Map<string, TicketSeatView[]>();
        for (const seat of map.seats) if (seat.section === section.name) rows.set(seat.rowLabel, [...(rows.get(seat.rowLabel) ?? []), seat]);
        const seats = [...rows.values()].flat();
        const type = types.find((t) => t.id === (seats[0] ? seatType(seats[0]) : ''));
        return { ...section, price: type?.price ?? null, open: seats.filter((s) => s.status === 'available').length, rows: [...rows.entries()].map(([label, list]) => ({ label, seats: list.sort((a, b) => a.posX - b.posX) })) };
    }), [map, types, seatType]);
    const chosen = map.seats.filter((s) => seatIds.includes(s.id));

    function pickBest() {
        const best = findBestSeats(map.seats, together, event.settings?.preventOrphanSeats);
        setMessage(best.length ? null : `No quedan ${together} butacas juntas. Prueba con menos o elígelas por separado.`);
        if (best.length) selectSeats(best);
    }

    return (
        <div className="tk-panel space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-(--fg)">Elige tus butacas</p>
                <button type="button" className="tk-btn-ghost" onClick={() => setLarge(!large)} aria-pressed={large}>
                    {large ? <IconZoomOut size={14} /> : <IconZoomIn size={14} />}{large ? 'Alejar' : 'Acercar'}
                </button>
            </div>
            <div className="flex items-center gap-2">
                <label className="text-xs text-(--fg-secondary)" htmlFor="together">Butacas juntas</label>
                <select id="together" className="form-input tickets-nums h-10 rounded-[10px] text-xs" value={together} onChange={(e) => setTogether(Number(e.target.value))}>
                    {Array.from({ length: Math.min(10, event.maxTicketsPerOrder ?? 10) }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
                </select>
                <button type="button" className="tk-btn-ghost flex-1" onClick={pickBest}><IconSparkles size={14} className="shrink-0" />Las mejores</button>
            </div>
            {message ? <p role="status" className="tk-hint">{message}</p> : null}

            <div className="rounded-lg border border-dashed border-(--border) bg-(--surface) py-1.5 text-center text-2xs font-semibold uppercase tracking-[0.14em] text-(--fg-muted)">
                {map.stageLabel || 'Escenario'}
            </div>
            <div className="max-h-96 space-y-4 overflow-auto pb-1">
                {sections.map((section) => (
                    <div key={section.id} className="w-max min-w-full space-y-1.5">
                        <p className="sticky left-0 flex items-center gap-1.5 text-2xs font-semibold text-(--fg-secondary)">
                            <svg viewBox="0 0 10 10" aria-hidden className="h-2.5 w-2.5"><circle cx="5" cy="5" r="5" fill={section.color || 'currentColor'} /></svg>
                            {section.name}{section.price != null ? ` · ${section.price ? formatClp(section.price) : 'Gratis'}` : ''}
                            <span className="font-normal text-(--fg-muted)">({section.open} libres)</span>
                        </p>
                        {section.rows.map((row) => (
                            <div key={row.label} className="flex items-center justify-center gap-1">
                                <span className="w-5 shrink-0 text-center text-2xs text-(--fg-muted)">{row.label}</span>
                                {row.seats.map((seat) => {
                                    const selected = seatIds.includes(seat.id);
                                    const taken = seat.status !== 'available';
                                    return (
                                        <button key={seat.id} type="button" disabled={taken} aria-pressed={selected}
                                            aria-label={`${seat.label}${taken ? ', ocupada' : ''}`} title={seat.label}
                                            onClick={() => selectSeats(selected ? seatIds.filter((id) => id !== seat.id) : [...seatIds, seat.id])}
                                            className={`tickets-nums shrink-0 rounded-t-lg rounded-b text-2xs font-semibold transition ${large ? 'h-10 w-10' : 'h-8 w-8 sm:h-7 sm:w-7'} ${
                                                selected ? 'bg-(--button-primary-bg) text-(--accent-contrast)'
                                                    : taken ? 'cursor-not-allowed bg-(--border) text-(--fg-muted) opacity-50'
                                                        : 'border border-(--border) bg-(--surface) text-(--fg) hover:border-(--accent)'}`}>
                                            {seat.seatNumber}
                                        </button>
                                    );
                                })}
                            </div>
                        ))}
                    </div>
                ))}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-(--border) pt-2.5 text-xs text-(--fg-secondary)">
                <span aria-live="polite">{chosen.length ? <><strong className="text-(--fg)">Tus butacas:</strong> {chosen.map((s) => s.label).join(', ')}</> : 'Toca una butaca libre para elegirla.'}</span>
                {chosen.length ? <button type="button" className="font-semibold text-(--accent-ink) underline" onClick={() => selectSeats([])}>Limpiar</button> : null}
            </div>
        </div>
    );
}
