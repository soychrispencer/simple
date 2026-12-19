'use client';

import type { TicketSeatMapView, TicketSeatView } from '@simple/types';

export function SeatMapPicker({
    seatMap,
    selectedSeatIds,
    onToggleSeat,
}: {
    seatMap: TicketSeatMapView;
    selectedSeatIds: string[];
    onToggleSeat: (seat: TicketSeatView) => void;
}) {
    return (
        <div className="rounded-xl border border-(--border) bg-(--bg-subtle) p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-(--fg)">Mapa de asientos · {seatMap.name}</span>
                <span className="tickets-nums font-semibold text-(--accent-ink)">
                    {selectedSeatIds.length} seleccionado(s)
                </span>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-[11px] text-(--fg-muted)">
                <span className="inline-flex items-center gap-1.5">
                    <span className="h-3 w-3 rounded border border-(--border) bg-(--surface)" />
                    Disponible
                </span>
                <span className="inline-flex items-center gap-1.5">
                    <span className="h-3 w-3 rounded bg-(--accent)" />
                    Seleccionado
                </span>
                <span className="inline-flex items-center gap-1.5">
                    <span className="h-3 w-3 rounded bg-(--border) opacity-60" />
                    Ocupado
                </span>
            </div>

            <div className="rounded-lg border border-dashed border-(--border) bg-(--surface) py-1.5 text-center text-[10px] font-semibold uppercase tracking-[0.14em] text-(--fg-muted)">
                {seatMap.stageLabel || 'Escenario'}
            </div>

            <div className="max-h-60 space-y-3 overflow-y-auto pr-1">
                {seatMap.sections.map((sec) => {
                    const secSeats = seatMap.seats.filter((s) => s.section === sec.name);
                    return (
                        <div key={sec.id} className="space-y-1.5">
                            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-(--fg-secondary)">
                                <span
                                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                                    style={{ backgroundColor: sec.color || 'var(--accent)' }}
                                />
                                <span>{sec.name}</span>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                                {secSeats.map((seat) => {
                                    const isSelected = selectedSeatIds.includes(seat.id);
                                    const disabled = seat.status !== 'available';
                                    return (
                                        <button
                                            key={seat.id}
                                            type="button"
                                            disabled={disabled}
                                            onClick={() => onToggleSeat(seat)}
                                            aria-pressed={isSelected}
                                            title={`${seat.label} (${seat.status === 'available' ? 'Disponible' : 'No disponible'})`}
                                            className={`tickets-nums h-7 min-w-8 rounded-md px-1.5 text-[11px] font-semibold transition ${
                                                isSelected
                                                    ? 'bg-(--accent) text-(--accent-contrast) shadow-xs'
                                                    : disabled
                                                        ? 'cursor-not-allowed bg-(--border) text-(--fg-muted) opacity-50'
                                                        : 'border border-(--border) bg-(--surface) text-(--fg) hover:border-(--accent)'
                                            }`}
                                        >
                                            {seat.rowLabel}{seat.seatNumber}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}
