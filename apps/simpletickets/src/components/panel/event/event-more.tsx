'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { IconPlus, IconTrash } from '@tabler/icons-react';
import type { TicketCashlessSummary, TicketEventCancelSummary, TicketEventView } from '@simple/types';
import { PanelButton, PanelCard, usePanelConfirm, useToast, PanelTextField, PanelSwitchRow } from '@simple/ui/panel';
import { formatClp, plural } from '@/lib/format';
import { cancelOrganizerEvent } from '@/lib/tickets-api';
import { addDates, fetchCashless } from '@/lib/tickets-panel-api';
import { fromLocalInput, messageOf, toLocalInput } from '../fields';

const DAY = 86_400_000;

export function EventMore({ event, onChange }: { event: TicketEventView; onChange: (event: TicketEventView) => void }) {
    return (
        <div className="space-y-5">
            <EventDates event={event} />
            {event.settings?.cashlessEnabled ? <CashlessSummary eventId={event.id} /> : null}
            <CancelEvent event={event} onChange={onChange} />
        </div>
    );
}

function EventDates({ event }: { event: TicketEventView }) {
    const { toast } = useToast();
    const duration = new Date(event.endsAt).getTime() - new Date(event.startsAt).getTime();
    const next = (from: string, days: number) => toLocalInput(new Date(new Date(from).getTime() + days * DAY).toISOString());
    const [dates, setDates] = useState<string[]>([]);
    const [busy, setBusy] = useState(false);
    const [created, setCreated] = useState(0);
    async function save() {
        setBusy(true);
        try {
            const list = dates.map(fromLocalInput).filter((d): d is string => Boolean(d));
            await addDates(event.id, list.map((startsAt) => ({ startsAt, endsAt: new Date(new Date(startsAt).getTime() + duration).toISOString() })));
            setCreated(list.length);
            setDates([]);
        } catch (err) {
            toast(messageOf(err), 'error');
        } finally {
            setBusy(false);
        }
    }
    return (
        <PanelCard className="space-y-3">
            <div className="flex items-center justify-between gap-3"><div><h2 className="text-xl font-semibold tracking-tight">Más fechas</h2><p className="mt-1 text-sm text-(--fg-muted)">Cada función tiene sus propios cupos y ventas. En la página se puede cambiar entre ellas.</p></div>
                <PanelButton size="sm" disabled={dates.length >= 30} onClick={() => setDates((prev) => [...prev, next(fromLocalInput(prev.at(-1) ?? '') ?? event.startsAt, 7)])}><IconPlus size={14} />Fecha</PanelButton></div>
            {dates.map((d, i) => <div key={i} className="flex items-end gap-2"><PanelTextField className="flex-1 sm:max-w-xs" label={`Función ${i + 1}`} type="datetime-local" value={d} onChange={(v) => setDates((prev) => prev.map((x, n) => (n === i ? v : x)))} /><button type="button" aria-label="Quitar fecha" className="simple-round simple-round--muted" onClick={() => setDates((prev) => prev.filter((_, n) => n !== i))}><IconTrash size={15} /></button></div>)}
            {dates.length ? <PanelButton variant="accent" size="sm" disabled={busy || dates.some((d) => !d)} onClick={() => void save()}>{busy ? 'Creando…' : `Crear ${plural(dates.length, 'fecha')}`}</PanelButton> : null}
            {created ? <p role="status" className="simple-notice bg-(--bg-subtle)">Se crearon {plural(created, 'fecha')}. <Link href="/panel/eventos" className="font-semibold underline">Ver en tus eventos</Link></p> : null}
        </PanelCard>
    );
}

function CashlessSummary({ eventId }: { eventId: string }) {
    const [data, setData] = useState<TicketCashlessSummary | null>(null);
    useEffect(() => { void fetchCashless(eventId).then(setData).catch(() => {}); }, [eventId]);
    if (!data) return null;
    return (
        <PanelCard className="space-y-4">
            <h2 className="text-xl font-semibold tracking-tight">Consumo con la entrada</h2>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">{([['Cargado', data.loaded], ['Consumido', data.charged], ['Devuelto', data.refunded], ['Saldo por usar', data.outstanding]] as const).map(([label, value]) => <div key={label}><dt className="text-sm text-(--fg-muted)">{label}</dt><dd className="tabular-nums text-lg font-semibold text-(--fg)">{formatClp(value)}</dd></div>)}</dl>
            {data.byProduct.length ? <table><thead><tr><th>Producto</th><th>Ventas</th><th>Total</th></tr></thead><tbody>{data.byProduct.map((p) => <tr key={p.description}><td>{p.description}</td><td>{p.count}</td><td>{formatClp(p.total)}</td></tr>)}</tbody></table> : null}
        </PanelCard>
    );
}

function CancelEvent({ event, onChange }: { event: TicketEventView; onChange: (event: TicketEventView) => void }) {
    const { toast } = useToast();
    const { confirm } = usePanelConfirm();
    const [reason, setReason] = useState('');
    const [refund, setRefund] = useState(true);
    const [busy, setBusy] = useState(false);
    const [summary, setSummary] = useState<TicketEventCancelSummary | null>(null);
    async function cancel() {
        if (!await confirm({ title: `Cancelar "${event.title}"`, message: refund ? 'Se cierra la venta, se anulan las entradas y se devuelve el dinero por Mercado Pago. No se puede deshacer.' : 'Se cierra la venta y se avisa a quienes compraron. Las devoluciones quedan a tu cargo. No se puede deshacer.', confirmLabel: 'Sí, cancelar evento', tone: 'danger' })) return;
        setBusy(true);
        try {
            const res = await cancelOrganizerEvent(event.id, { reason: reason.trim(), confirm: true, refundPaidOrders: refund });
            setSummary(res.summary);
            onChange(res.event);
        } catch (err) {
            toast(messageOf(err), 'error');
        } finally {
            setBusy(false);
        }
    }
    if (event.status === 'cancelled') return (
        <PanelCard className="space-y-2"><h2 className="text-(--color-error-text) text-xl font-semibold tracking-tight">Evento cancelado</h2><p className="text-(--fg-muted)">Ya no vende ni recibe ingresos.</p>
            {summary ? <p className="text-(--fg-muted)">{summary.refundsApproved} devoluciones hechas, {summary.refundsReview} por revisar en Finanzas, {summary.freeOrdersVoided} gratuitas anuladas.</p> : null}</PanelCard>
    );
    return (
        <PanelCard className="space-y-3">
            <h2 className="text-xl font-semibold tracking-tight">Cancelar evento</h2>
            <PanelTextField label="Motivo que verán los asistentes" value={reason} onChange={setReason} />
            <PanelSwitchRow title="Devolver el dinero por Mercado Pago" detail="Las ventas por transferencia o en efectivo quedan marcadas para que las devuelvas tú." checked={refund} onChange={setRefund} />
            <PanelButton variant="danger" size="sm" disabled={busy || reason.trim().length < 3} onClick={() => void cancel()}>{busy ? 'Cancelando…' : 'Cancelar evento'}</PanelButton>
        </PanelCard>
    );
}
