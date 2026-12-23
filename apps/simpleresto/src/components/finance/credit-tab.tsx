'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { IconPlus, IconSearch, IconUserDollar } from '@tabler/icons-react';
import { FormError, PanelButton, PanelNotice, PanelScrollModal, SkeletonCard, usePanelConfirm, useToast } from '@simple/ui/panel';
import { CustomerFormModal } from '@/components/customers/customer-form-modal';
import { amountText, MoneyInput, parseAmount } from '@/components/till/money-input';
import { customersApi, type RestoCustomer } from '@/lib/customers-api';
import { financeApi, type CreditMethod } from '@/lib/finance-api';
import { createIdempotencyKey } from '@/lib/resto-api';
import { useIdempotentKey } from '@/lib/use-idempotent-key';
import { useFinance, type FinanceProps } from './shared';

const METHOD: Record<CreditMethod, string> = { cash: 'Efectivo', card: 'Tarjeta', transfer: 'Transferencia' };
const balanceText = (balanceMinor: number, money: (amountMinor: number) => string) => (balanceMinor < 0 ? `${money(-balanceMinor)} a favor` : money(balanceMinor));

/** Clientes que consumen hoy y pagan después. */
export function CreditTab(props: FinanceProps) {
    const { location, money } = props;
    const { data, fallback, reload } = useFinance(useCallback(() => financeApi.creditAccounts(location.id), [location.id]));
    const [adding, setAdding] = useState(false);
    const [selected, setSelected] = useState<string | null>(null);
    if (!data) return fallback;
    return (
        <>
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-fg-secondary">{data.owedMinor > 0 ? <>Te deben <strong className="text-fg tabular-nums">{money(data.owedMinor)}</strong> en total.</> : 'Nadie te debe.'}</p>
                <PanelButton variant="primary" className="h-11 px-4" onClick={() => setAdding(true)}><IconPlus size={18} /> Abrir una cuenta</PanelButton>
            </div>
            {data.items.length === 0 ? (
                <div className="rp-empty-hero mt-6 grid justify-items-center gap-2 px-6 py-14 text-center">
                    <span className="rp-empty-icon"><IconUserDollar size={26} stroke={1.6} /></span>
                    <h2 className="mt-3 font-display text-2xl font-semibold tracking-tight">Vende a cuenta sin cuadernos</h2>
                    <p className="max-w-md text-[15px] text-fg-secondary">Dale una cuenta con tope a un cliente o empresa de confianza. Al cobrar eliges “A cuenta” y aquí ves cuánto debe.</p>
                </div>
            ) : (
                <ul className="rp-surface rp-list mt-4">
                    {data.items.map((item) => (
                        <li key={item.customerId}>
                            <button type="button" className="rp-row flex-row! w-full items-center gap-4 px-4 py-3 text-left" onClick={() => setSelected(item.customerId)}>
                                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{item.name}</span><span className="block truncate text-[13px] text-fg-muted tabular-nums">{item.phone} · {item.limitMinor === null ? 'cuenta cerrada' : `tope ${money(item.limitMinor)}`}</span></span>
                                <span className="shrink-0 text-right"><span className="block text-sm font-semibold tabular-nums">{balanceText(item.balanceMinor, money)}</span>{item.limitMinor === null ? null : <span className="block text-[13px] text-fg-muted tabular-nums">puede usar {money(item.availableMinor)}</span>}</span>
                            </button>
                        </li>
                    ))}
                </ul>
            )}
            {adding ? <OpenAccountModal {...props} onClose={() => setAdding(false)} onPicked={(id) => { setAdding(false); setSelected(id); }} /> : null}
            {selected ? <AccountModal key={selected} {...props} id={selected} onClose={() => setSelected(null)} onChanged={() => void reload()} /> : null}
        </>
    );
}

function OpenAccountModal({ location, onClose, onPicked }: FinanceProps & { onClose: () => void; onPicked: (customerId: string) => void }) {
    const [query, setQuery] = useState('');
    const [results, setResults] = useState<RestoCustomer[] | null>(null);
    const [creating, setCreating] = useState(false);
    useEffect(() => {
        let cancelled = false;
        const timer = window.setTimeout(() => void customersApi.list(location.id, query.trim()).then((result) => { if (!cancelled) setResults(result.ok ? result.data.items.slice(0, 20) : []); }), query ? 250 : 0);
        return () => { cancelled = true; window.clearTimeout(timer); };
    }, [location.id, query]);
    if (creating) return <CustomerFormModal location={location} customer={null} initialName={query} onClose={() => setCreating(false)} onSaved={(customer) => onPicked(customer.id)} />;
    return (
        <PanelScrollModal open onClose={onClose} title="¿Para quién es la cuenta?" size="md">
            <div className="grid gap-4">
                <label className="rp-search flex h-11 items-center gap-2 px-3.5"><IconSearch size={18} stroke={1.8} aria-hidden /><input className="h-full min-w-0 flex-1 bg-transparent text-sm outline-none" value={query} autoFocus placeholder="Buscar por nombre o teléfono" aria-label="Buscar cliente" onChange={(event) => setQuery(event.target.value)} /></label>
                {!results ? <SkeletonCard /> : results.length === 0 ? <p className="ro-empty">No encontramos clientes.</p> : (
                    <ul className="rp-surface rp-list">{results.map((item) => <li key={item.id}><button type="button" className="rp-row flex-row! w-full items-center justify-between gap-4 px-4 py-3 text-left text-sm" onClick={() => onPicked(item.id)}><span className="min-w-0 truncate font-semibold">{item.name}</span><span className="shrink-0 text-fg-muted tabular-nums">{item.phone}</span></button></li>)}</ul>
                )}
                <button type="button" className="rp-text-button justify-self-start" onClick={() => setCreating(true)}><IconPlus size={16} stroke={2} /> Cliente nuevo</button>
            </div>
        </PanelScrollModal>
    );
}

function AccountModal({ location, money, id, onClose, onChanged }: FinanceProps & { id: string; onClose: () => void; onChanged: () => void }) {
    const { toast } = useToast();
    const { confirm } = usePanelConfirm();
    const { keyFor, reset } = useIdempotentKey('credit-payment');
    const { data, fallback, reload } = useFinance(useCallback(() => financeApi.creditAccount(location.id, id), [id, location.id]));
    const [mode, setMode] = useState<'pay' | 'limit' | null>(null);
    const [amount, setAmount] = useState('');
    const [method, setMethod] = useState<CreditMethod>('cash');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const date = (iso: string) => new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: location.timezone }).format(new Date(iso));
    const isNew = data !== null && data.limitMinor === null && data.balanceMinor === 0 && data.entries.length === 0;
    const form = mode ?? (isNew ? 'limit' : null);

    async function finish(result: Awaited<ReturnType<typeof financeApi.setCreditLimit>>, done: string) {
        setBusy(false);
        if (!result.ok) return setError(result.error.message);
        reset();
        setError(null);
        setMode(null);
        setAmount('');
        toast(done, 'success');
        onChanged();
        void reload();
    }
    async function submit(event: FormEvent) {
        event.preventDefault();
        const amountMinor = parseAmount(amount, location.currency);
        if (busy) return;
        if (!amountMinor) return setError('Escribe un monto mayor que cero.');
        setBusy(true);
        if (form === 'limit') return finish(await financeApi.setCreditLimit(location.id, id, amountMinor), 'Tope guardado.');
        const body = { amountMinor, method };
        return finish(await financeApi.payCredit(location.id, id, body, keyFor(body)), 'Abono registrado.');
    }
    async function closeAccount() {
        if (!await confirm({ title: '¿Cerrar esta cuenta?', message: 'No se le podrá cargar más. Lo que debe se mantiene hasta que lo pague.', confirmLabel: 'Cerrar cuenta' })) return;
        setBusy(true);
        await finish(await financeApi.setCreditLimit(location.id, id, null), 'Cuenta cerrada.');
    }
    async function voidPayment(entryId: string, cash: boolean) {
        if (!await confirm({ title: '¿Anular este abono?', message: `El cliente vuelve a deber ese monto.${cash ? ' El efectivo sale de la caja abierta.' : ''}`, confirmLabel: 'Anular abono', tone: 'danger' })) return;
        setBusy(true);
        await finish(await financeApi.voidCreditPayment(location.id, entryId, createIdempotencyKey('void-credit')), 'Abono anulado.');
    }
    const open = (next: 'pay' | 'limit') => { setMode(next); setError(null); setAmount(data && next === 'pay' ? amountText(data.balanceMinor, location.currency) : data?.limitMinor ? amountText(data.limitMinor, location.currency) : ''); };

    return (
        <PanelScrollModal open onClose={() => (busy ? undefined : onClose())} title={data ? `Cuenta de ${data.name}` : 'Cuenta'} size="md">
            {!data ? fallback : (
                <div className="grid grid-cols-1 gap-6">
                    {isNew ? null : (
                        <div className="text-center">
                            <p className="text-sm text-fg-secondary">{data.balanceMinor < 0 ? 'Tiene a favor' : 'Debe'}</p>
                            <p className="rt-total">{money(Math.abs(data.balanceMinor))}</p>
                            <p className="mt-1 text-sm text-fg-secondary">{data.limitMinor === null ? 'La cuenta está cerrada.' : `Tope ${money(data.limitMinor)} · puede usar ${money(data.availableMinor)}`}</p>
                        </div>
                    )}
                    {form ? (
                        <form onSubmit={submit} noValidate className="grid gap-4">
                            <div><p className="mb-2 text-sm font-medium">{form === 'limit' ? '¿Hasta cuánto puede deber?' : '¿Cuánto paga?'}</p><MoneyInput value={amount} currency={location.currency} label={form === 'limit' ? 'Tope de la cuenta' : 'Monto del abono'} invalid={Boolean(error)} autoFocus disabled={busy} onChange={setAmount} /></div>
                            {form === 'pay' ? <div className="ro-segment" role="tablist" aria-label="Cómo paga">{(Object.keys(METHOD) as CreditMethod[]).map((item) => <button key={item} type="button" role="tab" aria-selected={method === item} onClick={() => setMethod(item)}>{METHOD[item]}</button>)}</div> : null}
                            {form === 'pay' && method === 'cash' ? <p className="text-[13px] text-fg-muted">El efectivo entra a la caja abierta.</p> : null}
                            {error ? <FormError>{error}</FormError> : null}
                            <div className="flex gap-2"><PanelButton type="submit" variant="primary" className="h-12 flex-1" loading={busy}>{form === 'limit' ? isNew ? 'Abrir cuenta' : 'Guardar tope' : 'Registrar abono'}</PanelButton>{mode ? <PanelButton type="button" variant="secondary" className="h-12 px-5" disabled={busy} onClick={() => { setMode(null); setError(null); }}>Cancelar</PanelButton> : null}</div>
                        </form>
                    ) : (
                        <>
                            {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}
                            <div className="flex flex-wrap gap-2">
                                {data.balanceMinor > 0 ? <PanelButton variant="primary" className="h-11 px-5" onClick={() => open('pay')}>Registrar abono</PanelButton> : null}
                                <PanelButton variant="secondary" className="h-11 px-5" onClick={() => open('limit')}>{data.limitMinor === null ? 'Reabrir cuenta' : 'Cambiar tope'}</PanelButton>
                            </div>
                        </>
                    )}
                    {data.entries.length > 0 ? (
                        <div>
                            <h3 className="mb-2 text-sm font-semibold">Movimientos</h3>
                            <ul className="rp-surface rp-list">
                                {data.entries.map((entry) => (
                                    <li key={entry.id} className="rp-row flex-row! items-center justify-between gap-4 px-4 py-2.5 text-sm">
                                        <span className="min-w-0"><span className="block truncate font-medium">{entry.kind === 'payment' ? `Abono en ${METHOD[entry.method!].toLocaleLowerCase('es')}` : `${entry.kind === 'refund' ? 'Cobro anulado' : 'Consumo'}${entry.orders.length ? ` · ${entry.orders.map((number) => `#${number}`).join(', ')}` : ''}`}{entry.voided ? <span className="text-fg-muted"> · anulado</span> : null}</span><span className="block truncate text-[13px] text-fg-muted">{date(entry.createdAt)}{entry.by ? ` · ${entry.by}` : ''}</span></span>
                                        <span className="flex shrink-0 items-center gap-1 tabular-nums">{entry.kind === 'payment' && !entry.voided ? <button type="button" className="rp-text-button" disabled={busy} onClick={() => void voidPayment(entry.id, entry.method === 'cash')}>Anular</button> : null}<span className={entry.voided ? 'text-fg-muted line-through' : 'font-semibold'}>{entry.kind === 'charge' ? '' : '−'}{money(entry.amountMinor)}</span></span>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    ) : null}
                    {form || data.limitMinor === null ? null : <button type="button" className="rp-text-button justify-self-center" disabled={busy} onClick={() => void closeAccount()}>Cerrar cuenta</button>}
                </div>
            )}
        </PanelScrollModal>
    );
}
