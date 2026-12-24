'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { TicketAccessRequestView, TicketCourtesyResponse, TicketEventView, TicketWaitlistEntryView } from '@simple/types';
import { PanelButton, PanelCard, useToast, PanelTextField, PanelAreaField, PanelSelectField } from '@simple/ui/panel';
import { formatShortDate, plural } from '@/lib/format';
import { fetchEventWaitlist, notifyEventWaitlist } from '@/lib/tickets-api';
import { fetchAccessRequests, resolveAccessRequests, sendCourtesies } from '@/lib/tickets-panel-api';
import { Empty, messageOf } from '../fields';

/** Acepta "Nombre, correo", "Nombre; correo", tabulaciones o "Nombre <correo>", una persona por línea. */
export function parseGuests(text: string): { guests: Array<{ name: string; email: string }>; invalid: string[] } {
    const guests: Array<{ name: string; email: string }> = [];
    const invalid: string[] = [];
    for (const line of text.split('\n').map((l) => l.trim()).filter(Boolean)) {
        const email = line.match(/[^\s,;<>]+@[^\s,;<>]+\.[^\s,;<>]+/)?.[0];
        const name = email ? line.replace(email, '').replace(/[,;<>\t"]+/g, ' ').replace(/\s+/g, ' ').trim() : '';
        if (email && name.length >= 2) guests.push({ name, email });
        else invalid.push(line);
    }
    return { guests, invalid };
}

export function EventCourtesies({ event }: { event: TicketEventView }) {
    const { toast } = useToast();
    const [typeId, setTypeId] = useState(event.ticketTypes[0]?.id ?? '');
    const [text, setText] = useState('');
    const [note, setNote] = useState('');
    const [busy, setBusy] = useState(false);
    const [result, setResult] = useState<TicketCourtesyResponse | null>(null);
    const batchKey = useRef(crypto.randomUUID());
    const { guests, invalid } = parseGuests(text);
    const edit = (apply: () => void) => { batchKey.current = crypto.randomUUID(); apply(); };

    async function send() {
        setBusy(true);
        try {
            const res = await sendCourtesies(event.id, { ticketTypeId: typeId, note: note.trim() || null, guests, batchKey: batchKey.current });
            setResult(res);
            if (!res.failed.length) edit(() => setText(''));
        } catch (err) {
            toast(messageOf(err), 'error');
        } finally {
            setBusy(false);
        }
    }

    return (
        <PanelCard className="space-y-4">
            <div><h2 className="text-xl font-semibold tracking-tight">Lista de invitados</h2><p className="mt-1 text-sm text-(--fg-muted)">Cada persona recibe su entrada por correo. Se descuentan de los cupos.</p></div>
            <PanelSelectField label="Entrada" value={typeId} onChange={(v) => edit(() => setTypeId(v))} options={event.ticketTypes.map((t) => ({ value: t.id, label: t.name }))} />
            <PanelAreaField label="Invitados, uno por línea" rows={6} value={text} onChange={(v) => edit(() => setText(v))} placeholder={'Ana Pérez, ana@ejemplo.cl\nLuis Soto, luis@ejemplo.cl'} hint="Puedes pegar dos columnas desde una planilla: nombre y correo." />
            {invalid.length ? <p className="simple-notice simple-notice--error">Falta el nombre o el correo en: {invalid.slice(0, 3).join(', ')}{invalid.length > 3 ? ` y ${invalid.length - 3} más` : ''}</p> : null}
            <PanelTextField label="Nota interna (opcional)" value={note} onChange={(v) => edit(() => setNote(v))} />
            <PanelButton variant="accent" size="sm" disabled={busy || !guests.length || invalid.length > 0 || guests.length > 200} onClick={() => void send()}>{busy ? 'Enviando…' : guests.length ? `Enviar ${plural(guests.length, 'entrada')}` : 'Enviar entradas'}</PanelButton>
            {guests.length > 200 ? <p className="mt-1 text-sm text-(--fg-muted)">Envía hasta 200 personas por vez.</p> : null}
            {result ? <div role="status" className={result.failed.length ? 'simple-notice simple-notice--error flex-col' : 'simple-notice bg-(--bg-subtle)'}><p>{plural(result.created, 'entrada emitida', 'entradas emitidas')}.</p>{result.failed.map((f) => <p key={f.email}>{f.email}: {f.error}</p>)}</div> : null}
        </PanelCard>
    );
}

const REQUEST_STATUS = { pending: 'Por revisar', approved: 'Aprobada, sin comprar', rejected: 'Rechazada', used: 'Compró' } as const;

export function EventAccessRequests({ event }: { event: TicketEventView }) {
    const { toast } = useToast();
    const [requests, setRequests] = useState<TicketAccessRequestView[] | null>(null);
    const [selected, setSelected] = useState<string[]>([]);
    const [busy, setBusy] = useState(false);
    const load = useCallback(() => fetchAccessRequests(event.id).then(setRequests).catch((err) => { setRequests([]); toast(messageOf(err), 'error'); }), [event.id, toast]);
    useEffect(() => { void load(); }, [load]);
    async function resolve(approve: boolean) {
        setBusy(true);
        try {
            await resolveAccessRequests(event.id, selected, approve);
            setSelected([]);
            await load();
            toast(approve ? 'Aprobadas. Ya pueden comprar desde su correo.' : 'Solicitudes rechazadas', 'success');
        } catch (err) {
            toast(messageOf(err), 'error');
        } finally {
            setBusy(false);
        }
    }
    const pending = requests?.filter((r) => r.status === 'pending') ?? [];
    return (
        <PanelCard className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl font-semibold tracking-tight">Solicitudes para comprar</h2>
                <div className="flex gap-2">
                    {pending.length ? <button type="button" className="simple-chip simple-chip--soft" onClick={() => setSelected(selected.length === pending.length ? [] : pending.map((r) => r.id).slice(0, 200))}>{selected.length === pending.length ? 'Quitar selección' : 'Elegir todas'}</button> : null}
                    <PanelButton size="sm" disabled={busy || !selected.length} onClick={() => void resolve(false)}>Rechazar</PanelButton>
                    <PanelButton size="sm" variant="accent" disabled={busy || !selected.length} onClick={() => void resolve(true)}>Aprobar{selected.length ? ` (${selected.length})` : ''}</PanelButton>
                </div></div>
            {!requests ? <p className="text-sm text-(--fg-muted)">Cargando…</p> : !requests.length ? <Empty>Aquí llegan las solicitudes de las entradas que marcaste con aprobación.</Empty> : (
                <ul className="divide-y divide-(--border)">
                    {requests.map((r) => (
                        <li key={r.id} className="py-3"><label className="flex items-start gap-3">
                            <input type="checkbox" aria-label={`Elegir a ${r.fullName}`} className="mt-1 h-4 w-4 accent-(--accent)" disabled={r.status !== 'pending'} checked={selected.includes(r.id)} onChange={(e) => setSelected((prev) => (e.target.checked ? [...prev, r.id] : prev.filter((id) => id !== r.id)))} />
                            <span className="min-w-0 flex-1"><span className="block font-semibold">{r.fullName}, {r.quantity} × {r.ticketTypeName}</span><span className="mt-1 text-sm text-(--fg-muted) block">{r.email}, {formatShortDate(r.createdAt)}</span>{r.message ? <span className="mt-1 block text-(--fg-muted)">{r.message}</span> : null}</span>
                            <span className="simple-tag">{REQUEST_STATUS[r.status]}</span>
                        </label></li>
                    ))}
                </ul>
            )}
        </PanelCard>
    );
}

const WAIT_STATUS: Record<string, string> = { waiting: 'Esperando', notified: 'Avisada', converted: 'Compró', cancelled: 'Retirada', expired: 'Venció' };

export function EventWaitlist({ event }: { event: TicketEventView }) {
    const { toast } = useToast();
    const [list, setList] = useState<TicketWaitlistEntryView[] | null>(null);
    const [busy, setBusy] = useState(false);
    const load = useCallback(() => fetchEventWaitlist(event.id).then(setList).catch((err) => { setList([]); toast(messageOf(err), 'error'); }), [event.id, toast]);
    useEffect(() => { void load(); }, [load]);
    async function notify() {
        setBusy(true);
        try {
            const res = await notifyEventWaitlist(event.id);
            toast(`Avisamos a ${plural(res.notifiedCount, 'persona')}`, 'success');
            await load();
        } catch (err) {
            toast(messageOf(err), 'error');
        } finally {
            setBusy(false);
        }
    }
    return (
        <PanelCard className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-semibold tracking-tight">Lista de espera</h2><p className="mt-1 text-sm text-(--fg-muted)">{event.settings?.autoWaitlist === false ? 'El aviso automático está apagado.' : 'Al liberarse cupos, avisamos solos por orden de llegada.'}</p></div>
                {list?.some((w) => w.status === 'waiting') ? <PanelButton size="sm" disabled={busy} onClick={() => void notify()}>{busy ? 'Avisando…' : 'Avisar ahora'}</PanelButton> : null}</div>
            {!list ? <p className="text-sm text-(--fg-muted)">Cargando…</p> : !list.length ? <Empty>Nadie se ha anotado. La opción aparece cuando se agota una entrada.</Empty> : (
                <div className="simple-table"><table><thead><tr><th>Persona</th><th>Entrada</th><th>Cantidad</th><th>Estado</th><th>Se anotó</th></tr></thead>
                    <tbody>{list.map((w) => <tr key={w.id}><td><span className="font-medium text-(--fg)">{w.fullName}</span><br />{w.email}</td><td>{w.ticketTypeName ?? 'Cualquiera'}</td><td>{w.quantity}</td><td>{WAIT_STATUS[w.status] ?? w.status}</td><td>{formatShortDate(w.createdAt)}</td></tr>)}</tbody></table></div>
            )}
        </PanelCard>
    );
}
