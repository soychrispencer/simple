'use client';

import { useCallback, useEffect, useState } from 'react';
import { IconGift, IconSearch, IconTicket, IconUserPlus, IconX } from '@tabler/icons-react';
import { FormError, PanelButton, useToast } from '@simple/ui/panel';
import { CustomerFormModal } from '@/components/customers/customer-form-modal';
import { customersApi, type RestoCustomer } from '@/lib/customers-api';
import type { RestoLocation, RestoOrder } from '@/lib/resto-api';
import { useIdempotentKey } from '@/lib/use-idempotent-key';

/** De quién es la cuenta: suma puntos, canjea su premio o usa un cupón. */
export function CustomerBenefits({ location, orders, money, disabled, onChanged }: {
    location: RestoLocation;
    orders: RestoOrder[];
    money: (amountMinor: number) => string;
    disabled: boolean;
    onChanged: () => Promise<unknown> | void;
}) {
    const { toast } = useToast();
    const { keyFor } = useIdempotentKey('benefit');
    const [customer, setCustomer] = useState<RestoCustomer | null>(null);
    const [mode, setMode] = useState<'search' | 'coupon' | 'create' | null>(null);
    const [query, setQuery] = useState('');
    const [results, setResults] = useState<RestoCustomer[] | null>(null);
    const [code, setCode] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const { loyalty } = location.settings;
    const attachedId = orders.find((order) => order.customerId)?.customerId ?? null;
    /** El beneficio va al pedido más grande que todavía no tiene descuento ni cobros. */
    const target = [...orders].filter((order) => order.discountMinor === 0 && order.paidMinor === 0).sort((a, b) => b.subtotalMinor - a.subtotalMinor)[0] ?? null;

    const loadCustomer = useCallback(async () => {
        if (!attachedId) return setCustomer(null);
        const result = await customersApi.get(location.id, attachedId);
        if (result.ok) setCustomer(result.data);
    }, [attachedId, location.id]);
    useEffect(() => void loadCustomer(), [loadCustomer]);
    useEffect(() => {
        if (mode !== 'search' || query.trim().length < 3) return setResults(null);
        let cancelled = false;
        const timer = window.setTimeout(() => void customersApi.list(location.id, query.trim()).then((result) => { if (!cancelled) setResults(result.ok ? result.data.items : []); }), 250);
        return () => { cancelled = true; window.clearTimeout(timer); };
    }, [location.id, mode, query]);

    async function attach(customerId: string | null) {
        setBusy(true);
        setError(null);
        for (const order of orders) {
            const result = await customersApi.setOrderCustomer(location.id, order.id, customerId);
            if (!result.ok) { setError(result.error.message); break; }
        }
        setMode(null);
        setQuery('');
        await onChanged();
        setBusy(false);
    }

    async function apply(kind: 'reward' | 'coupon') {
        if (!target) return;
        setBusy(true);
        setError(null);
        const key = keyFor({ kind, order: target.id, version: target.version, code });
        const result = kind === 'reward' ? await customersApi.redeemReward(location.id, target.id, key) : await customersApi.applyCoupon(location.id, target.id, code.trim(), key);
        if (!result.ok) setError(result.error.message);
        else {
            toast(`${result.data.discountReason}: −${money(result.data.discountMinor)}.`, 'success');
            setMode(null);
            setCode('');
            await onChanged();
            await loadCustomer();
        }
        setBusy(false);
    }

    const off = disabled || busy;
    const unit = loyalty.kind === 'visits' ? 'visitas' : 'puntos';
    return (
        <div className="grid gap-3">
            {attachedId && customer ? (
                <div className="flex items-center gap-3 rounded-2xl border border-border px-4 py-3">
                    <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">{customer.name}</p>
                        <p className="text-[13px] text-fg-secondary tabular-nums">{loyalty.enabled ? `${customer.points} de ${loyalty.goal} ${unit}` : `${customer.orders} ${customer.orders === 1 ? 'pedido' : 'pedidos'}`}</p>
                    </div>
                    {loyalty.enabled && customer.points >= loyalty.goal && target ? <PanelButton variant="secondary" className="h-10" loading={busy} disabled={off} onClick={() => void apply('reward')}><IconGift size={16} stroke={1.8} /> Usar premio</PanelButton> : null}
                    <button type="button" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full" aria-label="Quitar cliente de la cuenta" disabled={off} onClick={() => void attach(null)}><IconX size={18} stroke={1.8} /></button>
                </div>
            ) : null}
            {mode === 'search' ? (
                <div className="grid gap-2">
                    <div className="rp-search flex h-11 items-center gap-2 px-3.5"><IconSearch size={18} stroke={1.8} aria-hidden /><input className="h-full min-w-0 flex-1 bg-transparent text-sm outline-none" value={query} autoFocus placeholder="Teléfono o nombre" aria-label="Buscar cliente" onChange={(event) => setQuery(event.target.value)} /></div>
                    {results?.length ? <ul className="rp-surface rp-list">{results.map((item) => <li key={item.id}><button type="button" className="rp-row flex w-full items-center gap-4 px-4 py-3 text-left" disabled={off} onClick={() => void attach(item.id)}><span className="min-w-0 flex-1 truncate text-sm font-semibold">{item.name}</span><span className="text-[13px] text-fg-muted tabular-nums">{item.phone}</span></button></li>)}</ul> : null}
                    {results ? <button type="button" className="rp-text-button justify-self-start" disabled={off} onClick={() => setMode('create')}><IconUserPlus size={16} stroke={1.8} /> Agregar cliente nuevo</button> : null}
                </div>
            ) : mode === 'coupon' ? (
                <form className="flex gap-2" onSubmit={(event) => { event.preventDefault(); if (code.trim() && !off) void apply('coupon'); }}>
                    <input className="form-input min-w-0 flex-1 uppercase" value={code} maxLength={20} autoFocus placeholder="Código del cupón" aria-label="Código del cupón" onChange={(event) => setCode(event.target.value)} />
                    <PanelButton type="submit" variant="secondary" className="h-11" loading={busy} disabled={!code.trim() || off}>Aplicar</PanelButton>
                </form>
            ) : (
                <div className="-my-2 -ml-2 flex flex-wrap">
                    {attachedId ? null : <button type="button" className="rp-text-button" disabled={off} onClick={() => setMode('search')}><IconUserPlus size={16} stroke={1.8} /> {loyalty.enabled ? 'Sumar a un cliente' : 'Asociar a un cliente'}</button>}
                    {target ? <button type="button" className="rp-text-button" disabled={off} onClick={() => setMode('coupon')}><IconTicket size={16} stroke={1.8} /> Usar cupón</button> : null}
                </div>
            )}
            {error ? <FormError>{error}</FormError> : null}
            {mode === 'create' ? <CustomerFormModal location={location} customer={null} initialPhone={/\d{4}/.test(query) ? query : ''} initialName={/\d{4}/.test(query) ? '' : query} onClose={() => setMode('search')} onSaved={(created) => void attach(created.id)} /> : null}
        </div>
    );
}
