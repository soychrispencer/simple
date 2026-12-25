'use client';

import { useCallback, useEffect, useState } from 'react';
import type { TicketRefundRequestView } from '@simple/types';
import {
    PanelButton,
    PanelCard,
    PanelPageHeader,
    PanelSectionTabs,
    usePanelConfirm,
    useToast,
    PanelAreaField,
    PanelSwitchRow,
} from '@simple/ui/panel';
import { Empty, messageOf } from '@/components/panel/fields';
import { financeTabs } from '@/components/panel/panel-section-tabs';
import { formatClp, formatShortDate, plural } from '@/lib/format';
import { fetchRefundRequests, resolveRefundRequest } from '@/lib/tickets-panel-api';

const STATUS = { pending: 'Por responder', processing: 'En proceso', approved: 'Devuelta', rejected: 'Rechazada' } as const;

export default function RefundRequestsPage() {
    const { toast } = useToast();
    const [requests, setRequests] = useState<TicketRefundRequestView[] | null>(null);
    const load = useCallback(() => fetchRefundRequests().then(setRequests).catch((err) => { setRequests([]); toast(messageOf(err), 'error'); }), [toast]);
    useEffect(() => { void load(); }, [load]);
    const open = requests?.filter((r) => r.status === 'pending' || r.status === 'processing') ?? [];
    const closed = requests?.filter((r) => r.status === 'approved' || r.status === 'rejected') ?? [];
    return (
        <div className="space-y-5">
            <PanelPageHeader title="Finanzas" description="Lo que piden tus compradores desde su orden." />
            <PanelSectionTabs items={financeTabs} activeKey="devoluciones" ariaLabel="Secciones de finanzas" />
            {!requests ? <p className="text-sm text-(--fg-muted)">Cargando…</p> : null}
            {requests && !open.length ? <Empty>No hay solicitudes por responder.</Empty> : null}
            {open.map((r) => <OpenRequest key={r.id} request={r} onDone={load} />)}
            {closed.length ? (
                <PanelCard><h2 className="mb-2 text-xl font-semibold tracking-tight">Respondidas</h2><ul className="divide-y divide-(--border)">{closed.map((r) => <li key={r.id} className="flex items-center justify-between gap-3 py-3 text-sm"><div><p className="text-(--fg)">{r.buyerName}, {r.eventTitle}</p><p className="mt-1 text-sm text-(--fg-muted)">{r.orderPublicId}{r.responseNote ? `, ${r.responseNote}` : ''}</p></div><div className="text-right"><p className="tabular-nums text-(--fg)">{formatClp(r.amount)}</p><span className="mt-1 text-sm text-(--fg-muted)">{STATUS[r.status]}</span></div></li>)}</ul></PanelCard>
            ) : null}
        </div>
    );
}

function OpenRequest({ request: r, onDone }: { request: TicketRefundRequestView; onDone: () => Promise<void> }) {
    const { toast } = useToast();
    const { confirm } = usePanelConfirm();
    const [note, setNote] = useState('');
    const [asCredit, setAsCredit] = useState(false);
    const [busy, setBusy] = useState(false);
    async function resolve(approve: boolean) {
        if (approve && !await confirm({ title: `Devolver ${formatClp(r.amount)}`, message: `${plural(r.ticketCount, 'entrada')} de ${r.buyerName} dejan de servir.${asCredit ? ' Recibe una tarjeta de regalo.' : ''}`, confirmLabel: 'Devolver', tone: 'danger' })) return;
        setBusy(true);
        try {
            const res = await resolveRefundRequest(r.id, { approve, note: note.trim() || null, asCredit });
            toast(!approve ? 'Solicitud rechazada' : res.manual ? 'Aprobada. Devuelve el dinero tú: no fue pagada por Mercado Pago.' : 'Devolución hecha', 'success');
            await onDone();
        } catch (err) {
            toast(messageOf(err), 'error');
        } finally {
            setBusy(false);
        }
    }
    return (
        <PanelCard className="space-y-3">
            <div className="flex items-start justify-between gap-3"><div><p className="font-semibold">{r.buyerName}</p><p className="mt-1 text-sm text-(--fg-muted)">{r.eventTitle}, {r.orderPublicId}, {plural(r.ticketCount, 'entrada')}, {formatShortDate(r.createdAt)}</p></div><strong className="tabular-nums text-lg text-(--fg)">{formatClp(r.amount)}</strong></div>
            {r.reason ? <p className="text-(--fg-muted)">“{r.reason}”</p> : null}
            <PanelAreaField label="Respuesta (opcional)" rows={2} value={note} onChange={setNote} />
            {r.amount > 0 ? <PanelSwitchRow title="Devolver como tarjeta de regalo" detail="Solo si la persona la acepta." checked={asCredit} onChange={setAsCredit} /> : null}
            <div className="flex gap-2"><PanelButton variant="accent" size="sm" disabled={busy} onClick={() => void resolve(true)}>{r.status === 'processing' ? 'Reintentar' : 'Aprobar y devolver'}</PanelButton>{r.status === 'pending' ? <PanelButton size="sm" disabled={busy} onClick={() => void resolve(false)}>Rechazar</PanelButton> : null}</div>
        </PanelCard>
    );
}
