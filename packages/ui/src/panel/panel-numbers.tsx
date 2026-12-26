'use client';

import { useState, type ReactNode } from 'react';
import { IconArrowDownRight, IconArrowUpRight } from '@tabler/icons-react';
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

export type PanelColumn = {
    key: string;
    /** Lo que va debajo de la columna. */
    label: string;
    /** Cómo se nombra al señalarla: «del 8 al 14». Sin esto, se usa `label`. */
    name?: string;
    amount: number;
    /** El valor escrito. */
    text: string;
    /** La que se destaca en negro. Si ninguna la lleva, es la última. */
    strong?: boolean;
};

/** Columnas de un solo color. Al pasar o tocar una se lee su valor; `compact` deja solo el dibujo, para una tarjeta con otros números. */
export function PanelColumns({ items, compact = false }: { items: PanelColumn[]; compact?: boolean }) {
    const [active, setActive] = useState<string | null>(null);
    const max = Math.max(1, ...items.map((item) => item.amount));
    const strongKey = (items.find((item) => item.strong) ?? items.at(-1))?.key;
    const read = items.find((item) => item.key === (active ?? strongKey));
    return (
        <div>
            {compact || !read ? null : (
                <p className="mb-4 flex flex-wrap items-baseline gap-x-2" aria-hidden>
                    <span className="text-lg font-semibold tabular-nums">{read.text}</span>
                    <span className="text-sm text-(--fg-muted)">{read.name ?? read.label}</span>
                </p>
            )}
            <ol className="flex" onPointerLeave={() => setActive(null)}>
                {items.map((item) => {
                    const height = item.amount > 0 ? Math.max(6, (item.amount / max) * 100) : 2;
                    return (
                        <li
                            key={item.key}
                            className="min-w-0 flex-1"
                            title={compact ? `${item.name ?? item.label}: ${item.text}` : undefined}
                            onPointerEnter={() => setActive(item.key)}
                            onClick={() => setActive(item.key)}
                        >
                            <span className="sr-only">{`${item.name ?? item.label}: ${item.text}`}</span>
                            <svg className={`mx-auto block w-2/3 max-w-14 ${compact ? 'h-14' : 'h-32'}`} aria-hidden>
                                <rect
                                    width="100%"
                                    y={`${100 - height}%`}
                                    height={`${height}%`}
                                    rx={compact ? 5 : 6}
                                    className={`transition-opacity ${active && active !== item.key ? 'opacity-50' : ''} ${item.amount === 0 ? 'fill-(--bg-muted)' : item.key === strongKey ? 'fill-(--fg)' : 'fill-(--app-color,var(--fg-muted))'}`}
                                />
                            </svg>
                            <span className={`block truncate text-center text-(--fg-muted) first-letter:uppercase ${compact ? 'mt-1.5 text-xs' : 'mt-2 text-sm'}`} aria-hidden>{item.label}</span>
                        </li>
                    );
                })}
            </ol>
        </div>
    );
}

/** Una tarjeta con su título y sus columnas. */
export function PanelColumnsCard({ title, detail, items, empty, children }: { title: string; detail?: ReactNode; items: PanelColumn[]; empty: string; children?: ReactNode }) {
    const blank = items.every((item) => item.amount === 0);
    return (
        <section className="simple-card min-w-0 p-5">
            <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
            {detail && !blank ? <p className="mt-1 text-sm text-(--fg-muted)">{detail}</p> : null}
            <div className="mt-4">{blank ? <p className="text-(--fg-muted)">{empty}</p> : <PanelColumns items={items} />}</div>
            {blank ? null : children}
        </section>
    );
}

/** Cómo va un número frente al período anterior. En montos dice el porcentaje; en cantidades, la diferencia. Sin nada con qué comparar, no sale. */
export function PanelTrend({ current, previous, than, count = false }: { current: number; previous: number; /** «que en noviembre»; se omite si la tarjeta ya lo dice. */ than?: string; count?: boolean }) {
    if (previous === 0 && (current === 0 || !count)) return null;
    const change = count ? current - previous : Math.round(((current - previous) / previous) * 100);
    if (change === 0) return <>{than ? `Igual ${than}` : 'Igual que antes'}</>;
    const Arrow = change > 0 ? IconArrowUpRight : IconArrowDownRight;
    return (
        <span className="inline-flex items-start gap-1">
            <Arrow size={16} className="mt-px shrink-0" aria-hidden />
            <span>{`${!count && change >= 200 ? `${Math.round(current / previous)} veces` : `${Math.abs(change).toLocaleString('es-CL')}${count ? '' : '%'}`} ${change > 0 ? 'más' : 'menos'}${than ? ` ${than}` : ''}`}</span>
        </span>
    );
}
