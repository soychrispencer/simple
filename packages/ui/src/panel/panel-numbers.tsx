'use client';

import type { ReactNode } from 'react';
import { PanelSignalCard, type PanelSignalCardProps } from './panel-home.js';

export type PanelNumberRow = { label: ReactNode; value: ReactNode };

/** Dinero y resultados, iguales en todas las apps: el número que importa en color y el resto en una sola tarjeta. */
export function PanelNumbers({ signal, rows, label = 'Detalle', note }: { signal: PanelSignalCardProps; rows: PanelNumberRow[]; label?: string; note?: ReactNode }) {
    return (
        <div className={`grid grid-cols-[minmax(0,1fr)] gap-4 ${rows.length ? 'lg:grid-cols-3' : ''}`}>
            <div className="grid min-w-0 [&_.simple-card]:h-full"><PanelSignalCard {...signal} /></div>
            {rows.length ? (
                <div className="simple-card flex min-w-0 flex-col justify-center px-5 py-2 lg:col-span-2">
                    <dl aria-label={label}>
                        {rows.map((row, index) => (
                            <div key={index} className="flex min-h-12 items-center justify-between gap-4 border-b border-(--border) last:border-b-0">
                                <dt className="min-w-0 text-(--fg-muted)">{row.label}</dt>
                                <dd className="text-right font-semibold tabular-nums">{row.value}</dd>
                            </div>
                        ))}
                    </dl>
                    {note ? <p className="border-t border-(--border) py-3 text-sm text-(--fg-muted)">{note}</p> : null}
                </div>
            ) : null}
        </div>
    );
}

export type PanelBarItem = { key: string; label: ReactNode; value: ReactNode; hint?: ReactNode; amount: number };

/** Lista con una barra por fila, proporcional al mayor valor (o a `of`, si es parte de un total). */
export function PanelBars({ items, of }: { items: PanelBarItem[]; of?: number }) {
    const max = Math.max(of ?? 0, 1, ...(of ? [] : items.map((item) => item.amount)));
    return (
        <ol className="grid gap-4">
            {items.map((item) => (
                <li key={item.key} className="grid gap-1.5">
                    <span className="flex items-baseline justify-between gap-4">
                        <span className="min-w-0 truncate">{item.label}</span>
                        <span className="shrink-0 tabular-nums">
                            {item.hint ? <span className="mr-2 text-sm text-(--fg-muted)">{item.hint}</span> : null}
                            <span className="font-semibold">{item.value}</span>
                        </span>
                    </span>
                    <progress className="simple-progress" value={item.amount} max={max} aria-hidden />
                </li>
            ))}
        </ol>
    );
}

/** Una tarjeta con su título y su lista de barras. */
export function PanelBarsCard({ title, detail, empty, children, ...bars }: { title: string; detail?: string; /** Qué decir cuando no hay filas. */ empty?: string; items: PanelBarItem[]; of?: number; children?: ReactNode }) {
    return (
        <section className="simple-card min-w-0 p-5">
            <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
            {detail ? <p className="mt-1 text-sm text-(--fg-muted)">{detail}</p> : null}
            <div className="mt-4">{bars.items.length ? <PanelBars {...bars} /> : <p className="text-(--fg-muted)">{empty}</p>}</div>
            {children}
        </section>
    );
}

export type PanelMonth = { key: string; label: string; amount: number; /** El monto escrito. */ text: string };

/** Meses en columnas. El último, que sigue en curso, va en negro. */
export function PanelMonthsCard({ title, months, empty }: { title: string; months: PanelMonth[]; empty: string }) {
    const max = Math.max(0, ...months.map((month) => month.amount));
    return (
        <section className="simple-card min-w-0 p-5">
            <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
            {max === 0 ? <p className="mt-4 text-(--fg-muted)">{empty}</p> : (
                <ol className="mt-5 flex gap-2">
                    {months.map((month, index) => {
                        const height = month.amount > 0 ? Math.max(6, (month.amount / max) * 100) : 2;
                        return (
                            <li key={month.key} className="max-w-20 min-w-0 flex-1" title={`${month.label}: ${month.text}`}>
                                <span className="sr-only">{month.text} en </span>
                                <svg className="block h-32 w-full" aria-hidden>
                                    <rect
                                        x="0"
                                        width="100%"
                                        y={`${100 - height}%`}
                                        height={`${height}%`}
                                        rx="8"
                                        className={month.amount === 0 ? 'fill-(--bg-muted)' : index === months.length - 1 ? 'fill-(--fg)' : 'fill-(--signal,var(--fg-muted))'}
                                    />
                                </svg>
                                <span className="mt-2 block truncate text-center text-sm text-(--fg-muted) first-letter:uppercase">{month.label}</span>
                            </li>
                        );
                    })}
                </ol>
            )}
        </section>
    );
}
