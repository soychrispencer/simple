'use client';

import { useCallback, useState } from 'react';
import { IconArrowDownRight, IconArrowUpRight, IconReceipt, IconScale, IconWallet } from '@tabler/icons-react';
import { PanelNotice } from '@simple/ui/panel';
import { RankedBars } from '@/components/reports/ranked-bars';
import { StatTile } from '@/components/ui/stat-tile';
import { EXPENSE_CATEGORY, financeApi, type FinanceMonth } from '@/lib/finance-api';
import { MonthPicker } from './month-picker';
import { monthLabel, useFinance, type FinanceProps } from './shared';

const SOURCE: Record<FinanceMonth['cashIn'][number]['source'], string> = {
    cash: 'Efectivo', card_manual: 'Tarjeta', mercadopago: 'Mercado Pago', other: 'Otro medio', platform: 'Apps de delivery', credit_payments: 'Abonos de clientes', gift_cards_sold: 'Tarjetas de regalo vendidas',
    gift_card: 'Tarjeta de regalo', customer_credit: 'A cuenta',
};

export function SummaryTab({ location, money, today }: FinanceProps) {
    const thisMonth = today.slice(0, 7);
    const [month, setMonth] = useState(thisMonth);
    const { data, fallback } = useFinance(useCallback(() => financeApi.summary(location.id, month), [location.id, month]));
    const signed = (amountMinor: number) => (amountMinor < 0 ? `−${money(-amountMinor)}` : money(amountMinor));
    const picker = <div className="mt-6"><MonthPicker value={month} max={thisMonth} onChange={setMonth} /></div>;
    if (!data) return <>{picker}{fallback}</>;

    const now = data.months[data.months.length - 1];
    const flow = now.cashInMinor - now.cashOutMinor;
    const share = (amountMinor: number) => (now.netSalesMinor > 0 ? `${Math.round((amountMinor / now.netSalesMinor) * 100)}%` : '–');
    const lines: Array<{ label: string; amount: number; total?: boolean; gross?: boolean }> = [
        { label: 'Ventas', amount: now.salesMinor, gross: true },
        ...(now.salesTaxMinor ? [{ label: 'Impuesto incluido en las ventas', amount: -now.salesTaxMinor, gross: true }] : []),
        { label: 'Ventas netas', amount: now.netSalesMinor, total: true },
        { label: 'Ingredientes de lo vendido', amount: -now.foodCostMinor },
        ...(now.wasteMinor ? [{ label: 'Mermas', amount: -now.wasteMinor }] : []),
        ...now.expenses.map((item) => ({ label: EXPENSE_CATEGORY[item.category], amount: -item.totalMinor })),
        { label: now.resultMinor < 0 ? 'Pérdida del mes' : 'Ganancia del mes', amount: now.resultMinor, total: true },
    ];
    return (
        <>
            {picker}
            <div className="mt-5 grid gap-3 sm:grid-cols-3">
                <StatTile label="Ventas netas" value={<span className="rr-figure">{money(now.netSalesMinor)}</span>} hint="Sin impuesto ni propinas" icon={<IconReceipt size={16} stroke={2} />} />
                <StatTile label={now.resultMinor < 0 ? 'Pérdida' : 'Ganancia'} value={<span className="rr-figure">{signed(now.resultMinor)}</span>} hint={now.netSalesMinor > 0 ? `${share(now.resultMinor)} de la venta neta` : 'Todavía sin ventas'} icon={<IconScale size={16} stroke={2} />} tone={now.resultMinor < 0 ? 'warning' : 'accent'} />
                <StatTile label="Dinero que quedó" value={<span className="rr-figure">{signed(flow)}</span>} hint={`Entró ${money(now.cashInMinor)}, salió ${money(now.cashOutMinor)}`} icon={<IconWallet size={16} stroke={2} />} tone={flow < 0 ? 'warning' : 'default'} />
            </div>
            {data.withoutRecipePercent > 0 && now.netSalesMinor > 0 ? <PanelNotice tone="info" className="mt-4">El {data.withoutRecipePercent}% de lo vendido no tiene receta, así que su costo no está descontado. La ganancia real es menor.</PanelNotice> : null}

            <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
                <div className="grid grid-cols-1 gap-6">
                <section className="rp-surface p-5 sm:p-6">
                    <h2 className="text-base font-semibold tracking-tight">Estado de resultados</h2>
                    <p className="mb-4 mt-1 text-sm text-fg-secondary">Lo que ganaste, aunque todavía no lo hayas cobrado o pagado.</p>
                    <table className="w-full text-sm tabular-nums">
                        <thead className="sr-only"><tr><th>Concepto</th><th>Monto</th><th>Parte de la venta neta</th></tr></thead>
                        <tbody>
                            {lines.map((line) => (
                                <tr key={line.label} className={line.total ? 'border-t border-border font-semibold' : 'text-fg-secondary'}>
                                    <th scope="row" className={`py-2.5 pr-3 text-left ${line.total ? '' : 'font-normal'}`}>{line.label}</th>
                                    <td className="py-2.5 text-right">{signed(line.amount)}</td>
                                    <td className="w-14 py-2.5 text-right text-[13px] text-fg-muted">{line.gross ? '' : share(Math.abs(line.amount))}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </section>
                <ResultChart months={data.months.slice(Math.min(4, Math.max(0, data.months.findIndex((item) => item.salesMinor || item.expensesMinor))))} signed={signed} />
                </div>
                    <section className="rp-surface p-5 sm:p-6">
                        <h2 className="text-base font-semibold tracking-tight">Flujo de caja</h2>
                        <p className="mb-5 mt-1 text-sm text-fg-secondary">El dinero que de verdad entró y salió, con impuesto.</p>
                        <h3 className="mb-3 flex items-center gap-1.5 text-sm font-semibold"><IconArrowDownRight size={16} aria-hidden /> Entró {money(now.cashInMinor)}</h3>
                        {now.cashIn.length ? <RankedBars of={now.cashInMinor} items={now.cashIn.map((row) => ({ key: row.source, label: SOURCE[row.source], amount: row.totalMinor, value: money(row.totalMinor) }))} /> : <p className="text-sm text-fg-muted">Nada todavía.</p>}
                        <h3 className="mb-3 mt-7 flex items-center gap-1.5 text-sm font-semibold"><IconArrowUpRight size={16} aria-hidden /> Salió {money(now.cashOutMinor)}</h3>
                        {now.cashOut.length ? <RankedBars of={now.cashOutMinor} items={now.cashOut.map((row) => ({ key: row.category, label: EXPENSE_CATEGORY[row.category], amount: row.totalMinor, value: money(row.totalMinor) }))} /> : <p className="text-sm text-fg-muted">Nada todavía.</p>}
                        {data.tipsMinor > 0 ? <p className="mt-6 text-[13px] text-fg-muted">Las propinas ({money(data.tipsMinor)}) no se incluyen: son del equipo.</p> : null}
                    </section>
            </div>
            <p className="mt-6 text-[13px] text-fg-muted">Te ayuda a decidir; no reemplaza tu contabilidad. Los retiros de caja no cuentan como gasto hasta que los registras en Gastos.</p>
        </>
    );
}

/** Resultado de cada mes sobre o bajo cero, con su monto escrito. */
function ResultChart({ months, signed }: { months: FinanceMonth[]; signed: (amountMinor: number) => string }) {
    const top = Math.max(0, ...months.map((item) => item.resultMinor));
    const bottom = Math.min(0, ...months.map((item) => item.resultMinor));
    const span = top - bottom || 1;
    const zero = (top / span) * 100;
    return (
        <section className="rp-surface p-5 sm:p-6">
            <h2 className="text-base font-semibold tracking-tight">Resultado por mes</h2>
            <p className="mb-5 mt-1 text-sm text-fg-secondary">Sobre la línea ganaste; bajo la línea perdiste.</p>
            <svg className="block h-32 w-full overflow-visible" role="img" aria-label={months.map((item) => `${monthLabel(item.month)}: ${signed(item.resultMinor)}`).join('. ')}>
                {months.map((item, index) => {
                    const height = (Math.abs(item.resultMinor) / span) * 100;
                    return (
                        <rect key={item.month} className="rr-result" data-negative={item.resultMinor < 0} x={`${(index + 0.5) * (100 / months.length) - 3.5}%`} width="7%" y={`${item.resultMinor < 0 ? zero : zero - height}%`} height={`${height}%`} rx="4">
                            <title>{`${monthLabel(item.month)}: ${signed(item.resultMinor)}`}</title>
                        </rect>
                    );
                })}
                <line className="rr-zero" x1="0" x2="100%" y1={`${zero}%`} y2={`${zero}%`} />
            </svg>
            <table className="mt-4 w-full text-sm tabular-nums">
                <thead className="sr-only"><tr><th>Mes</th><th>Resultado</th></tr></thead>
                <tbody>{[...months].reverse().map((item) => <tr key={item.month} className="text-fg-secondary"><th scope="row" className="py-1 text-left font-normal first-letter:uppercase">{monthLabel(item.month)}</th><td className="py-1 text-right font-medium text-fg">{signed(item.resultMinor)}</td></tr>)}</tbody>
            </table>
        </section>
    );
}
