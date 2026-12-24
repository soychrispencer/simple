'use client';

import { useMemo, useState } from 'react';
import { CURRENCY_LOCALE, CURRENCY_MINOR_DIGITS, formatMoney, type CurrencyCode } from '@simple/utils';
import { PanelSegmentedToggle } from '@simple/ui/panel';
import type { RestoSalesReport } from '@/lib/resto-api';

type Slot = { key: string; short: string; long: string; totalMinor: number; count: number };

const DAY_MS = 24 * 60 * 60_000;

/** Todos los tramos del período, también los que no tuvieron ventas. */
function buildSlots({ range, granularity, series }: RestoSalesReport): Slot[] {
    const byKey = new Map(series.map((item) => [item.key, item]));
    const slot = (key: string, short: string, long: string): Slot => ({ key, short, long, totalMinor: byKey.get(key)?.totalMinor ?? 0, count: byKey.get(key)?.count ?? 0 });
    if (granularity === 'hour') {
        const hours = series.map((item) => Number(item.key));
        // De 9 a 21 como mínimo; se amplía si se vendió antes o después.
        const first = Math.min(9, ...hours);
        const last = Math.max(21, ...hours);
        return Array.from({ length: last - first + 1 }, (_, index) => {
            const hour = String(first + index).padStart(2, '0');
            return slot(hour, `${hour} h`, `${hour}:00 a ${hour}:59`);
        });
    }
    const format = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('es-CL', { ...options, timeZone: 'UTC' });
    const short = format(range.days <= 7 ? { weekday: 'short', day: 'numeric' } : { day: 'numeric', month: 'short' });
    const long = format({ weekday: 'long', day: 'numeric', month: 'long' });
    return Array.from({ length: range.days }, (_, index) => {
        const date = new Date(Date.parse(range.from) + index * DAY_MS);
        return slot(date.toISOString().slice(0, 10), short.format(date), long.format(date));
    });
}

/** Tope redondo del eje: 1, 2, 4, 5, 6, 8 o 10 por una potencia de diez. */
function niceMax(value: number): number {
    const power = 10 ** Math.floor(Math.log10(Math.max(value, 1)));
    return ([1, 2, 4, 5, 6, 8, 10].find((step) => step * power >= value) ?? 10) * power;
}

const paymentsLabel = (count: number) => `${count} ${count === 1 ? 'cobro' : 'cobros'}`;

export function SalesChart({ report }: { report: RestoSalesReport }) {
    const [view, setView] = useState('chart');
    const [active, setActive] = useState<string | null>(null);
    const slots = useMemo(() => buildSlots(report), [report]);
    const currency = report.currency as CurrencyCode;
    const money = (amountMinor: number) => formatMoney({ amountMinor, currency });
    const divisor = 10 ** CURRENCY_MINOR_DIGITS[currency];
    const max = niceMax(Math.max(...slots.map((slot) => slot.totalMinor)) / divisor) * divisor;
    const compact = new Intl.NumberFormat(CURRENCY_LOCALE[currency], { notation: 'compact', maximumFractionDigits: 1 });
    const labelEvery = Math.ceil(slots.length / 7);
    const current = slots.find((slot) => slot.key === active) ?? null;
    const hourly = report.granularity === 'hour';

    return (
        <section className="rp-surface p-5 sm:p-6" aria-labelledby="ventas-tramo">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                    <h2 id="ventas-tramo" className="text-base font-semibold tracking-tight">{hourly ? 'Ventas por hora' : 'Ventas por día'}</h2>
                    <p className="mt-1 h-5 text-sm tabular-nums text-fg-secondary" aria-live="polite">
                        {view === 'chart' && current ? <>{current.long}: <strong className="font-semibold text-fg">{money(current.totalMinor)}</strong> en {paymentsLabel(current.count)}</> : view === 'chart' ? 'Toca una barra para ver su detalle.' : null}
                    </p>
                </div>
                <PanelSegmentedToggle items={[{ key: 'chart', label: 'Gráfico' }, { key: 'table', label: 'Tabla' }]} activeKey={view} onChange={setView} />
            </div>

            {view === 'chart' ? (
                <div className="mt-5 flex gap-3">
                    <div className="flex h-56 flex-col justify-between text-right text-sm tabular-nums text-fg-muted" aria-hidden>
                        {[max, max / 2, 0].map((tick) => <span key={tick} className="-translate-y-1/2 leading-none last:translate-y-1/2 first:translate-y-0">{compact.format(tick / divisor)}</span>)}
                    </div>
                    <div className="min-w-0 flex-1">
                        <div className="rr-plot relative flex h-56 items-end" onMouseLeave={() => setActive(null)}>
                            {slots.map((slot) => {
                                const height = (slot.totalMinor / max) * 100;
                                return (
                                    <button
                                        key={slot.key}
                                        type="button"
                                        className="rr-slot"
                                        data-active={active === slot.key}
                                        onMouseEnter={() => setActive(slot.key)}
                                        onFocus={() => setActive(slot.key)}
                                        onBlur={() => setActive(null)}
                                        onClick={() => setActive(slot.key)}
                                        aria-label={`${slot.long}: ${money(slot.totalMinor)} en ${paymentsLabel(slot.count)}`}
                                    >
                                        <svg className="rr-bar" aria-hidden>
                                            {/* El alto completo deja el borde inferior recto y redondea solo la punta. */}
                                            {slot.totalMinor > 0 ? <rect width="100%" y={`${100 - height}%`} height="110%" rx="4" /> : null}
                                        </svg>
                                    </button>
                                );
                            })}
                        </div>
                        <div className="mt-2 flex text-sm text-fg-muted" aria-hidden>
                            {slots.map((slot, index) => (
                                <span key={slot.key} className="relative h-4 min-w-0 flex-1">
                                    {index % labelEvery === 0 ? <span className={`absolute whitespace-nowrap ${slots.length > 31 ? 'left-0' : 'left-1/2 -translate-x-1/2'}`}>{slot.short}</span> : null}
                                </span>
                            ))}
                        </div>
                    </div>
                </div>
            ) : (
                <div className="mt-4 max-h-72 overflow-y-auto">
                    <table className="w-full text-sm tabular-nums">
                        <thead className="text-left text-sm text-fg-muted">
                            <tr><th className="pb-2 font-medium">{hourly ? 'Hora' : 'Día'}</th><th className="pb-2 text-right font-medium">Cobros</th><th className="pb-2 text-right font-medium">Ventas</th></tr>
                        </thead>
                        <tbody>
                            {slots.map((slot) => (
                                <tr key={slot.key} className="border-t border-border">
                                    <td className="py-2 first-letter:uppercase">{slot.long}</td>
                                    <td className="py-2 text-right text-fg-secondary">{slot.count}</td>
                                    <td className="py-2 text-right font-medium">{money(slot.totalMinor)}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </section>
    );
}
