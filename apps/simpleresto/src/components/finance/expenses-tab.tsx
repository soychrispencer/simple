'use client';

import { useCallback, useState } from 'react';
import { IconPlus, IconReceipt2, IconRepeat } from '@tabler/icons-react';
import { PanelButton, PanelNotice, usePanelConfirm, useToast } from '@simple/ui/panel';
import { EXPENSE_CATEGORY, EXPENSE_SOURCE, financeApi, type RestoExpense } from '@/lib/finance-api';
import { createIdempotencyKey, type RestoResult } from '@/lib/resto-api';
import { ExpenseModal, PayExpenseModal } from './expense-modal';
import { MonthPicker } from './month-picker';
import { dayLabel, useFinance, type FinanceProps } from './shared';

export function ExpensesTab(props: FinanceProps) {
    const { location, money, today } = props;
    const { toast } = useToast();
    const { confirm } = usePanelConfirm();
    const [view, setView] = useState<'pending' | 'paid'>('pending');
    const [month, setMonth] = useState(today.slice(0, 7));
    const [editing, setEditing] = useState<RestoExpense | 'new' | null>(null);
    const [paying, setPaying] = useState<RestoExpense | null>(null);
    const [error, setError] = useState<string | null>(null);
    const period = view === 'pending' ? null : month;
    const { data, fallback, reload } = useFinance(useCallback(() => financeApi.expenses(location.id, period), [location.id, period]));

    async function act(run: () => Promise<RestoResult<unknown>>, done: string) {
        setError(null);
        const result = await run();
        if (!result.ok) return setError(result.error.message);
        toast(done, 'success');
        void reload();
    }
    async function reopen(item: RestoExpense) {
        const cash = item.paidFrom === 'till' ? ' El efectivo vuelve a la caja abierta.' : '';
        if (await confirm({ title: '¿Deshacer este pago?', message: `El gasto vuelve a quedar por pagar.${cash}`, confirmLabel: 'Deshacer pago' })) await act(() => financeApi.reopenExpense(location.id, item.id, createIdempotencyKey('reopen-expense')), 'El gasto quedó por pagar.');
    }
    async function remove(item: RestoExpense) {
        if (await confirm({ title: '¿Borrar este gasto?', message: 'Queda anotado en la auditoría.', confirmLabel: 'Borrar', tone: 'danger' })) await act(() => financeApi.deleteExpense(location.id, item.id), 'Gasto borrado.');
    }
    const saved = (message: string) => { setEditing(null); setPaying(null); toast(message, 'success'); void reload(); };

    return (
        <>
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
                <div className="ro-segment" role="tablist" aria-label="Gastos">
                    <button type="button" role="tab" aria-selected={view === 'pending'} onClick={() => setView('pending')}>Por pagar</button>
                    <button type="button" role="tab" aria-selected={view === 'paid'} onClick={() => setView('paid')}>Pagados</button>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                    {view === 'paid' ? <MonthPicker value={month} max={today.slice(0, 7)} onChange={setMonth} /> : null}
                    <PanelButton variant="primary" className="h-11 px-4" onClick={() => setEditing('new')}><IconPlus size={18} /> Registrar gasto</PanelButton>
                </div>
            </div>
            {error ? <PanelNotice tone="error" className="mt-4">{error}</PanelNotice> : null}
            {!data ? fallback : (
                <>
                    {view === 'pending' && data.pendingMinor > 0 ? (
                        <p className="mt-6 text-sm text-fg-secondary">Debes <strong className="text-fg tabular-nums">{money(data.pendingMinor)}</strong>{data.overdueMinor > 0 ? <> · <span className="font-semibold text-(--color-error)">{money(data.overdueMinor)} ya vencidos</span></> : ' y nada está vencido'}.</p>
                    ) : null}
                    {view === 'pending' && data.owed.filter((item) => item.supplier).length > 1 ? <div className="mt-3 flex flex-wrap gap-2">{data.owed.filter((item) => item.supplier).slice(0, 6).map((item) => <span key={item.supplier} className="ro-status">{item.supplier} · {money(item.totalMinor)}</span>)}</div> : null}
                    {data.items.length === 0 ? (
                        <div className="rp-empty-hero mt-6 grid justify-items-center gap-2 px-6 py-14 text-center">
                            <span className="rp-empty-icon"><IconReceipt2 size={26} stroke={1.6} /></span>
                            <h2 className="mt-3 font-display text-2xl font-semibold tracking-tight">{view === 'pending' ? 'No debes nada' : 'Sin pagos este mes'}</h2>
                            <p className="max-w-md text-[15px] text-fg-secondary">Registra arriendo, sueldos y servicios para saber cuánto ganas de verdad. Las compras de Inventario llegan solas.</p>
                        </div>
                    ) : (
                        <ul className="rp-surface rp-list mt-4">
                            {data.items.map((item) => (
                                <li key={item.id} className="rp-row flex-row! flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                                    <span className="min-w-0 flex-1 basis-52">
                                        <span className="flex flex-wrap items-center gap-2 text-sm font-semibold"><span className="truncate">{item.supplier ?? item.description}</span>{item.overdue ? <span className="ro-status" data-tone="danger">Venció el {dayLabel(item.dueOn as string)}</span> : null}{item.repeats ? <IconRepeat size={15} className="text-fg-muted" aria-label="Se repite cada mes" /> : null}</span>
                                        <span className="block truncate text-[13px] text-fg-muted">
                                            {EXPENSE_CATEGORY[item.category]}{item.supplier && item.description ? ` · ${item.description}` : ''}{item.documentNumber ? ` · N.º ${item.documentNumber}` : ''}
                                            {item.paidOn ? ` · ${dayLabel(item.paidOn)}, ${EXPENSE_SOURCE[item.paidFrom!].toLocaleLowerCase('es')}` : item.dueOn && !item.overdue ? ` · vence el ${dayLabel(item.dueOn)}` : ''}
                                        </span>
                                    </span>
                                    <span className="text-sm font-semibold tabular-nums">{money(item.amountMinor)}</span>
                                    <span className="flex items-center gap-1">
                                        {item.fromPurchase ? null : <button type="button" className="rp-text-button" onClick={() => setEditing(item)}>Editar</button>}
                                        {item.paidOn ? <button type="button" className="rp-text-button" onClick={() => void reopen(item)}>Deshacer</button> : (
                                            <>
                                                {item.fromPurchase ? null : <button type="button" className="rp-text-button" onClick={() => void remove(item)}>Borrar</button>}
                                                <PanelButton variant="secondary" className="h-10 px-4" onClick={() => setPaying(item)}>Pagar</PanelButton>
                                            </>
                                        )}
                                    </span>
                                </li>
                            ))}
                        </ul>
                    )}
                </>
            )}
            {editing ? <ExpenseModal {...props} expense={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => saved('Gasto guardado.')} /> : null}
            {paying ? <PayExpenseModal {...props} expense={paying} onClose={() => setPaying(null)} onPaid={() => saved('Pago registrado.')} /> : null}
        </>
    );
}
