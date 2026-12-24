'use client';

import { useRef, useState } from 'react';
import type { TicketWalletView } from '@simple/types';
import { PanelButton, useToast } from '@simple/ui/panel';
import { formatClp, formatShortDate } from '@/lib/format';
import { moveWallet, type WalletMovement } from '@/lib/tickets-panel-api';
import { Field, messageOf, SelectField } from '../fields';

const KIND = { load: 'Cargar', charge: 'Cobrar', refund: 'Devolver saldo' } as const;

export function WalletDesk({ eventId, wallet, onChange }: { eventId: string; wallet: TicketWalletView; onChange: (wallet: TicketWalletView | null) => void }) {
    const { toast } = useToast();
    const [kind, setKind] = useState<WalletMovement['kind']>('charge');
    const [amount, setAmount] = useState('');
    const [description, setDescription] = useState('');
    const [method, setMethod] = useState<'cash' | 'card'>('cash');
    const [busy, setBusy] = useState(false);
    const key = useRef(crypto.randomUUID());
    const edit = (apply: () => void) => { key.current = crypto.randomUUID(); apply(); };
    const value = Math.round(Number(amount) || 0);

    async function submit(e: React.FormEvent) {
        e.preventDefault();
        setBusy(true);
        try {
            // Se usa el código y no el QR: el que cambia solo ya pudo vencer mientras se escribe el monto.
            const next = await moveWallet(eventId, { qrPayload: wallet.code, source: 'manual', movement: { kind, amount: kind === 'refund' ? undefined : value, method: kind === 'charge' ? null : method, description: description.trim() || undefined, idempotencyKey: key.current } });
            edit(() => { setAmount(''); setDescription(''); });
            onChange(next);
            toast(`${KIND[kind]}: listo. Saldo ${formatClp(next.balance)}`, 'success');
        } catch (err) {
            toast(messageOf(err, 'Sin conexión. Los saldos solo se mueven en línea.'), 'error');
        } finally {
            setBusy(false);
        }
    }

    return (
        <div className="tk-panel space-y-4">
            <div className="flex items-start justify-between gap-3"><div><p className="text-sm font-medium text-(--fg)">{wallet.attendeeName}</p><p className="tk-hint font-mono">{wallet.code}</p></div><div className="text-right"><p className="tk-hint">Saldo</p><p className="tickets-nums text-2xl font-semibold text-(--fg)">{formatClp(wallet.balance)}</p></div></div>
            <div className="grid grid-cols-3 gap-2">{(Object.keys(KIND) as Array<keyof typeof KIND>).map((k) => <button key={k} type="button" aria-pressed={kind === k} className="tk-btn-ghost !px-2" onClick={() => edit(() => setKind(k))}>{KIND[k]}</button>)}</div>
            <form onSubmit={submit} className="space-y-3">
                {kind !== 'refund' ? <Field label="Monto" type="number" inputMode="numeric" min={1} value={amount} onChange={(v) => edit(() => setAmount(v))} /> : <p className="text-sm text-(--fg-secondary)">Entrega {formatClp(wallet.balance)} a la persona y registra la devolución.</p>}
                {kind === 'charge' ? <Field label="Producto" value={description} placeholder="Cerveza" onChange={(v) => edit(() => setDescription(v))} /> : <SelectField label="Medio" value={method} onChange={(v) => edit(() => setMethod(v as 'cash' | 'card'))} options={[{ value: 'cash', label: 'Efectivo' }, { value: 'card', label: 'Tarjeta en tu máquina' }]} />}
                <div className="flex gap-2"><PanelButton type="submit" variant="accent" disabled={busy || (kind === 'refund' ? wallet.balance <= 0 : value <= 0 || (kind === 'charge' && value > wallet.balance))}>{KIND[kind]}</PanelButton><PanelButton onClick={() => onChange(null)}>Siguiente persona</PanelButton></div>
                {kind === 'charge' && value > wallet.balance ? <p className="tk-hint">El saldo no alcanza.</p> : null}
            </form>
            {wallet.movements.length ? <ul className="space-y-1 border-t border-(--border) pt-3">{wallet.movements.slice(0, 5).map((m) => <li key={m.id} className="flex justify-between text-xs text-(--fg-secondary)"><span>{m.description || KIND[m.kind]} · {formatShortDate(m.createdAt)}</span><span className="tickets-nums">{m.kind === 'load' ? '+' : '−'}{formatClp(Math.abs(m.amount))}</span></li>)}</ul> : null}
        </div>
    );
}
