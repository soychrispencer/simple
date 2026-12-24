'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { TicketAddonView, TicketBoxOfficeInput, TicketBoxOfficeResponse, TicketEventView, TicketSeatView } from '@simple/types';
import { PanelButton, PanelCard, useToast, PanelTextField, PanelSelectField, PanelSwitchRow } from '@simple/ui/panel';
import { SeatMapPicker } from '@/components/public/checkout/seat-map-picker';
import { QtyStepper } from '@/components/public/checkout/ticket-type-selector';
import { formatClp, plural } from '@/lib/format';
import { fetchOrganizerEvent } from '@/lib/tickets-api';
import { fetchAddons, sellBoxOffice } from '@/lib/tickets-panel-api';
import { messageOf } from '../fields';

type Method = TicketBoxOfficeInput['paymentMethod'];
const METHODS: Array<{ value: Method; label: string }> = [{ value: 'cash', label: 'Efectivo' }, { value: 'card', label: 'Tarjeta en tu máquina' }, { value: 'bank_transfer', label: 'Transferencia recibida' }, { value: 'courtesy', label: 'Cortesía' }];

export function EventBoxOffice({ event, onSold }: { event: TicketEventView; onSold: (event: TicketEventView) => void }) {
    const { toast } = useToast();
    const [addons, setAddons] = useState<TicketAddonView[]>([]);
    const [qty, setQty] = useState<Record<string, number>>({});
    const [addonQty, setAddonQty] = useState<Record<string, number>>({});
    const [seatIds, setSeatIds] = useState<string[]>([]);
    const [method, setMethod] = useState<Method>('cash');
    const [buyer, setBuyer] = useState({ name: '', email: '', note: '' });
    const [admitNow, setAdmitNow] = useState(false);
    const [busy, setBusy] = useState(false);
    const [sale, setSale] = useState<TicketBoxOfficeResponse | null>(null);
    // La misma clave se reutiliza si se reintenta: nunca se vende dos veces.
    const key = useRef(crypto.randomUUID());
    useEffect(() => { void fetchAddons(event.id).then((list) => setAddons(list.filter((a) => a.isActive))).catch(() => toast('No pudimos cargar los extras. Actualiza la página para venderlos.', 'error')); }, [event.id, toast]);

    const types = event.ticketTypes.filter((t) => t.isActive !== false);
    const seats = event.seatMap?.seats ?? [];
    const seatType = useCallback((seat: TicketSeatView) => seat.ticketTypeId || types[0]?.id || '', [types]);
    const seated = useMemo(() => new Set(seats.map(seatType)), [seats, seatType]);
    const change = () => { key.current = crypto.randomUUID(); };
    const selectSeats = useCallback((next: string[]) => {
        change();
        setSeatIds(next);
        setQty((prev) => {
            const result = { ...prev };
            for (const id of seated) result[id] = Math.ceil(seats.filter((s) => next.includes(s.id) && seatType(s) === id).length / (types.find((t) => t.id === id)?.admitsPerUnit ?? 1));
            return result;
        });
    }, [seated, seats, seatType, types]);

    const items = types.map((t) => ({ type: t, quantity: qty[t.id] ?? 0 })).filter((i) => i.quantity > 0);
    const total = method === 'courtesy' ? 0 : items.reduce((sum, i) => sum + i.type.price * i.quantity, 0) + addons.reduce((sum, a) => sum + a.price * (addonQty[a.id] ?? 0), 0);

    async function sell() {
        setBusy(true);
        try {
            const result = await sellBoxOffice(event.id, {
                buyerName: buyer.name.trim(), buyerEmail: buyer.email.trim() || null, note: buyer.note.trim() || null, paymentMethod: method, admitNow, seatIds, idempotencyKey: key.current,
                items: items.map((i) => ({ ticketTypeId: i.type.id, quantity: i.quantity })),
                addons: Object.entries(addonQty).filter(([, n]) => n > 0).map(([addonId, quantity]) => ({ addonId, quantity })),
            });
            setSale(result);
            setQty({}); setAddonQty({}); setSeatIds([]); setBuyer({ name: '', email: '', note: '' });
            change();
            void fetchOrganizerEvent(event.id).then(onSold).catch(() => {});
        } catch (err) {
            toast(messageOf(err), 'error');
        } finally {
            setBusy(false);
        }
    }

    return (
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[1.3fr_1fr]">
            <PanelCard className="space-y-4">
                <div><h2 className="text-xl font-semibold tracking-tight">Vender en persona</h2><p className="mt-1 text-sm text-(--fg-muted)">Usa los mismos cupos que la venta en línea.</p></div>
                {seats.length ? <SeatMapPicker checkout={{ event, seatIds, selectSeats, seatType, types }} /> : null}
                <ul className="divide-y divide-(--border)">
                    {types.map((t) => {
                        const left = Math.max(0, t.available ?? t.quantity - t.sold - t.reserved);
                        return (
                            <li key={t.id} className="flex items-center justify-between gap-3 py-3">
                                <div><p className="font-semibold">{t.name}</p><p className="mt-1 text-sm text-(--fg-muted)">{t.price ? formatClp(t.price) : 'Gratis'}, quedan {left}</p></div>
                                {seated.has(t.id) ? <span className="simple-tag">{qty[t.id] ?? 0} por butaca</span> : <QtyStepper label={t.name} value={qty[t.id] ?? 0} canAdd={(qty[t.id] ?? 0) < left} onChange={(d) => { change(); setQty((prev) => ({ ...prev, [t.id]: Math.max(0, (prev[t.id] ?? 0) + d) })); }} />}
                            </li>
                        );
                    })}
                    {addons.map((a) => (
                        <li key={a.id} className="flex items-center justify-between gap-3 py-3">
                            <div><p className="text-sm text-(--fg)">{a.name}</p><p className="mt-1 text-sm text-(--fg-muted)">{a.price ? formatClp(a.price) : 'Gratis'}{a.available != null ? `, quedan ${a.available}` : ''}</p></div>
                            <QtyStepper label={a.name} value={addonQty[a.id] ?? 0} canAdd={a.available == null || (addonQty[a.id] ?? 0) < a.available} onChange={(d) => { change(); setAddonQty((prev) => ({ ...prev, [a.id]: Math.max(0, (prev[a.id] ?? 0) + d) })); }} />
                        </li>
                    ))}
                </ul>
            </PanelCard>
            <PanelCard className="space-y-4">
                <PanelSelectField label="Cómo paga" value={method} onChange={(v) => { change(); setMethod(v as Method); }} options={METHODS} hint={method === 'courtesy' ? undefined : 'Cobra primero. Aquí solo queda registrado.'} />
                <PanelTextField label="Nombre (opcional)" value={buyer.name} onChange={(name) => { change(); setBuyer({ ...buyer, name }); }} />
                <PanelTextField label="Correo para enviar las entradas (opcional)" type="email" value={buyer.email} onChange={(email) => { change(); setBuyer({ ...buyer, email }); }} />
                <PanelTextField label="Nota (opcional)" value={buyer.note} onChange={(note) => { change(); setBuyer({ ...buyer, note }); }} />
                <PanelSwitchRow title="Entra ahora" detail="Marca el ingreso al vender, sin escanear." checked={admitNow} onChange={(v) => { change(); setAdmitNow(v); }} />
                <div className="flex items-baseline justify-between border-t border-(--border) pt-4"><span className="text-(--fg-muted)">Total</span><strong className="tabular-nums text-2xl text-(--fg)">{formatClp(total)}</strong></div>
                <PanelButton variant="accent" className="w-full" disabled={busy || !items.length} onClick={() => void sell()}>{busy ? 'Registrando…' : method === 'courtesy' ? 'Entregar cortesía' : 'Registrar venta'}</PanelButton>
                {sale ? <div role="status" className="simple-notice bg-(--bg-subtle) flex-col"><p>Venta {sale.publicId}: {plural(sale.ticketCount, 'entrada')} por {formatClp(sale.total)}.</p><a href={sale.orderUrl} target="_blank" rel="noopener noreferrer" className="font-semibold underline">Abrir entradas para mostrar o imprimir</a></div> : null}
            </PanelCard>
        </div>
    );
}
