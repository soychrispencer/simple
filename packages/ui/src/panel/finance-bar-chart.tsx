'use client';

export type BarChartData = {
    label: string;
    value: number;
};

export function FinanceBarChart({
    data,
    maxValue,
    formatValue,
}: {
    data: BarChartData[];
    maxValue?: number;
    formatValue?: (value: number) => string;
}) {
    const max = maxValue ?? Math.max(...data.map((d) => d.value), 1);

    return (
        <div className="flex flex-col gap-4">
            {data.map((item) => {
                const pct = max > 0 ? (item.value / max) * 100 : 0;
                return (
                    <div key={item.label} className="flex items-center gap-3">
                        <span className="w-24 shrink-0 truncate text-sm text-(--fg-muted)">
                            {item.label}
                        </span>
                        <div className="flex-1 h-2 rounded-full overflow-hidden bg-(--bg-muted)">
                            <div
                                className="h-full rounded-full transition-[width] duration-300 bg-[color:var(--signal,var(--accent))]"
                                style={{ width: `${item.value > 0 ? Math.max(pct, 2) : 0}%` }}
                            />
                        </div>
                        <span className="w-16 shrink-0 text-sm font-medium text-right text-(--fg)">
                            {formatValue ? formatValue(item.value) : item.value.toLocaleString('es-CL')}
                        </span>
                    </div>
                );
            })}
        </div>
    );
}
