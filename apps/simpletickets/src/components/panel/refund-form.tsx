'use client';

import { useState } from 'react';
import type { TicketSaleOrderDetail } from '@simple/types';
import { PanelButton, usePanelConfirm, useToast, PanelTextField, PanelSwitchRow } from '@simple/ui/panel';
import { formatClp, plural } from '@/lib/format';
import { refundOrder } from '@/lib/tickets-panel-api';
import { messageOf } from './fields';

export function RefundForm({ order, onDone }: { order: TicketSaleOrderDetail; onDone: (order: TicketSaleOrderDetail) => void }) {
    const { toast } = useToast();
    const { confirm } = usePanelConfirm();
    const retry = order.refundEligibility.action === 'retry';
    const options = (order.tickets ?? []).filter((t) => ['valid', 'used'].includes(t.status));
    const [open, setOpen] = useState(false);
    const [selected, setSelected] = useState<string[]>(() => options.map((t) => t.id));
    const [asCredit, setAsCredit] = useState(false);
    const [reason, setReason] = useState('');
    const [busy, setBusy] = useState(false);
    const all = selected.length === options.length;
    const inReview = order.status === 'payment_review';
    const amount = inReview ? order.receivedAmount ?? order.total : all ? order.total - (order.refundedAmount ?? 0) : options.filter((t) => selected.includes(t.id)).reduce((sum, t) => sum + t.refundable, 0);
    const manual = order.paymentMethod !== 'mercadopago' && !asCredit;

    async function refund() {
        if (!await confirm({
            title: `Devolver ${formatClp(amount)}`,
            message: `${inReview ? 'No se entregaron entradas.' : `${all ? 'Todas las entradas' : `${plural(selected.length, 'entrada')}`} dejarán de servir.`} ${asCredit ? 'La persona recibe una tarjeta de regalo por ese monto.' : manual ? 'El pago no fue por Mercado Pago: debes devolver el dinero tú.' : 'El dinero vuelve por Mercado Pago al mismo medio de pago.'}`,
            confirmLabel: 'Devolver', tone: 'danger',
        })) return;
        setBusy(true);
        try {
            onDone(await refundOrder(order.publicId, { reason: reason.trim() || 'Devolución del organizador', confirm: true, asCredit, ...(all || retry ? {} : { ticketIds: selected }) }));
            toast('Devolución registrada', 'success');
        } catch (err) {
            toast(messageOf(err), 'error');
        } finally {
            setBusy(false);
        }
    }

    if (!open) return <div className="flex justify-end"><PanelButton size="sm" onClick={() => setOpen(true)}>{retry && !inReview ? 'Reintentar devolución' : 'Devolver'}</PanelButton></div>;
    return (
        <section className="rounded-(--radius-small) bg-(--bg-subtle) p-4 space-y-3">
            <h4 className="text-xl font-semibold tracking-tight">Devolver</h4>
            {inReview ? <p className="mt-1 text-sm text-(--fg-muted)">{amount === order.total ? 'El pago llegó cuando ya no quedaban entradas.' : `Se recibieron ${formatClp(amount)} y la orden era por ${formatClp(order.total)}.`} No se entregaron entradas.</p> : null}
            {!retry && options.length > 1 ? <div className="space-y-2">{options.map((t) => <label key={t.id} className="simple-check justify-between"><span className="flex gap-2"><input type="checkbox" className="h-4 w-4 accent-(--accent)" checked={selected.includes(t.id)} onChange={(e) => setSelected((prev) => (e.target.checked ? [...prev, t.id] : prev.filter((id) => id !== t.id)))} />{t.attendeeName}, {t.typeName}{t.seatLabel ? `, ${t.seatLabel}` : ''}{t.status === 'used' ? ', Ya entró' : ''}</span><span className="tabular-nums">{formatClp(t.refundable)}</span></label>)}</div> : null}
            {!retry && order.total > 0 ? <PanelSwitchRow title="Devolver como tarjeta de regalo" detail="Conserva la venta y la persona la usa en otro evento tuyo. Ofrécela solo si la acepta." checked={asCredit} onChange={setAsCredit} /> : null}
            <PanelTextField label="Motivo" value={reason} onChange={setReason} />
            {manual && order.total > 0 ? <p className="mt-1 text-sm text-(--fg-muted)">Este pago no fue por Mercado Pago. Devuelve el dinero tú; aquí queda el registro.</p> : null}
            <div className="flex gap-2"><PanelButton variant="danger" size="sm" disabled={busy || (!retry && options.length > 0 && !selected.length)} onClick={() => void refund()}>{busy ? 'Procesando…' : `Devolver ${formatClp(amount)}`}</PanelButton><PanelButton size="sm" onClick={() => setOpen(false)}>Cerrar</PanelButton></div>
        </section>
    );
}
