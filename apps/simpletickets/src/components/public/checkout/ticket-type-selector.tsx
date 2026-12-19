'use client';

import { IconMinus, IconPlus } from '@tabler/icons-react';
import type { TicketTicketTypeView } from '@simple/types';
import { formatClp } from '@/lib/format';

export function TicketTypeSelector({
    ticketTypes,
    quantities,
    onUpdateQty,
}: {
    ticketTypes: TicketTicketTypeView[];
    quantities: Record<string, number>;
    onUpdateQty: (typeId: string, delta: number, maxAvailable: number, maxPerOrder: number) => void;
}) {
    return (
        <div className="space-y-2.5">
            {ticketTypes.map((tt) => {
                const available = Math.max(0, tt.available ?? (tt.quantity - tt.sold - tt.reserved));
                const qty = quantities[tt.id] ?? 0;

                return (
                    <div
                        key={tt.id}
                        className={`flex items-center justify-between gap-3 rounded-xl border p-3.5 transition ${
                            qty > 0
                                ? 'border-(--accent-border) bg-(--accent-soft)'
                                : 'border-(--border) bg-(--bg-subtle)'
                        }`}
                    >
                        <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold text-(--fg)">{tt.name}</p>
                            {tt.description ? (
                                <p className="mt-0.5 text-xs text-(--fg-muted)">{tt.description}</p>
                            ) : null}
                            <div className="mt-1.5 flex flex-wrap items-center gap-2">
                                <span className="tickets-nums text-sm font-semibold text-(--fg)">
                                    {tt.price === 0 ? 'Gratis' : formatClp(tt.price)}
                                </span>
                                {available > 0 && available <= 15 ? (
                                    <span className="tickets-nums rounded-full bg-(--accent-soft) px-2 py-0.5 text-[11px] font-semibold text-(--accent-ink)">
                                        Últimas {available}
                                    </span>
                                ) : available === 0 ? (
                                    <span className="rounded-full bg-(--color-error-bg) px-2 py-0.5 text-[11px] font-semibold text-(--color-error-text)">
                                        Agotada
                                    </span>
                                ) : null}
                            </div>
                        </div>

                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                disabled={qty === 0}
                                onClick={() => onUpdateQty(tt.id, -1, available, tt.maxPerOrder)}
                                aria-label={`Quitar ${tt.name}`}
                                className="flex h-9 w-9 items-center justify-center rounded-lg border border-(--border) bg-(--surface) text-(--fg) transition hover:border-(--border-strong) disabled:opacity-40"
                            >
                                <IconMinus size={14} />
                            </button>
                            <span className="tickets-nums w-6 text-center text-sm font-semibold text-(--fg)">
                                {qty}
                            </span>
                            <button
                                type="button"
                                disabled={available === 0 || qty >= Math.min(available, tt.maxPerOrder)}
                                onClick={() => onUpdateQty(tt.id, 1, available, tt.maxPerOrder)}
                                aria-label={`Agregar ${tt.name}`}
                                className="flex h-9 w-9 items-center justify-center rounded-lg border border-(--border) bg-(--surface) text-(--fg) transition hover:border-(--border-strong) disabled:opacity-40"
                            >
                                <IconPlus size={14} />
                            </button>
                        </div>
                    </div>
                );
            })}
        </div>
    );
}
