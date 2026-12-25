import type { ReactNode } from 'react';

export type RankedItem = { key: string; label: string; value: ReactNode; hint?: ReactNode; amount: number };

/** Lista con una barra proporcional al mayor valor (o a `of`, si es parte de un total). */
export function RankedBars({ items, of }: { items: RankedItem[]; of?: number }) {
    const max = of ?? Math.max(...items.map((item) => item.amount), 1);
    return (
        <ol className="grid gap-4">
            {items.map((item) => (
                <li key={item.key}>
                    <div className="flex items-baseline justify-between gap-4 text-sm">
                        <span className="min-w-0 truncate font-medium">{item.label}</span>
                        <span className="shrink-0 tabular-nums">
                            {item.hint ? <span className="mr-2 text-fg-muted">{item.hint}</span> : null}
                            <span className="font-semibold">{item.value}</span>
                        </span>
                    </div>
                    <svg className="rr-meter mt-2" aria-hidden>
                        <rect className="rr-meter-track" width="100%" height="100%" rx="3" />
                        <rect className="rr-meter-fill" width={`${(item.amount / max) * 100}%`} height="100%" rx="3" />
                    </svg>
                </li>
            ))}
        </ol>
    );
}
