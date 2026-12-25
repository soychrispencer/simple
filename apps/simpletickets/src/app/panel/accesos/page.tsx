'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { NoEvents } from '@/components/panel/no-events';
import { IconAlertTriangle, IconBolt, IconCamera, IconCameraOff, IconCameraRotate, IconCheck, IconPlus, IconVolume, IconVolumeOff, IconWifiOff, IconX } from '@tabler/icons-react';
import type { TicketAttendeeView, TicketCheckinResult, TicketCheckinView, TicketEventView, TicketWalletView } from '@simple/types';
import { PanelButton, PanelCard, useToast, PanelTextField, PanelSelectField } from '@simple/ui/panel';
import { useDoor, type DoorScan } from '@/components/panel/door/use-door';
import { useQrCamera } from '@/components/panel/door/use-qr-camera';
import { WalletDesk } from '@/components/panel/door/wallet-desk';
import { Empty, messageOf } from '@/components/panel/fields';
import { isMovement } from '@/lib/door-offline';
import { formatShortDate } from '@/lib/format';
import { createAccessPoint, fetchEventAttendees, fetchOrganizerEvents } from '@/lib/tickets-api';
import { moveWallet, redeemAddon } from '@/lib/tickets-panel-api';

type Mode = 'in' | 'out' | 'wallet';
const RESULT: Record<TicketCheckinResult, { title: string; detail: string; recent: string }> = {
    admitted: { title: 'Puede entrar', detail: '', recent: 'Entró' },
    readmitted: { title: 'Puede volver a entrar', detail: '', recent: 'Reingresó' },
    checked_out: { title: 'Salida registrada', detail: '', recent: 'Salió' },
    not_inside: { title: 'No figura adentro', detail: 'No hay un ingreso registrado para marcar su salida.', recent: 'No estaba adentro' },
    already_used: { title: 'Ya entró', detail: 'Esta entrada se usó antes.', recent: 'Ya usada' },
    void: { title: 'Entrada anulada', detail: 'Fue devuelta, transferida o revendida.', recent: 'Anulada' },
    wrong_event: { title: 'Es de otro evento', detail: 'Revisa el evento elegido arriba.', recent: 'Otro evento' },
    invalid: { title: 'No es válida', detail: 'Si es una captura de pantalla, pide que abra la entrada en su celular.', recent: 'No válida' },
};

function playTone(ok: boolean) {
    try {
        const ctx = new AudioContext();
        (ok ? [880, 1175] : [310, 220]).forEach((freq, i) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.frequency.value = freq;
            gain.gain.setValueAtTime(0.14, ctx.currentTime + i * 0.09);
            gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.09 + 0.12);
            osc.connect(gain).connect(ctx.destination);
            osc.start(ctx.currentTime + i * 0.09);
            osc.stop(ctx.currentTime + i * 0.09 + 0.13);
        });
        window.setTimeout(() => void ctx.close(), 400);
    } catch { /* El sonido es solo una ayuda. */ }
}

export default function DoorPage() {
    const { toast } = useToast();
    const [events, setEvents] = useState<TicketEventView[]>([]);
    const [ready, setReady] = useState(false);
    const [eventId, setEventId] = useState('');
    const [doorId, setDoorId] = useState('');
    const [newDoor, setNewDoor] = useState('');
    const [mode, setMode] = useState<Mode>('in');
    const [sound, setSound] = useState(true);
    const [code, setCode] = useState('');
    const [last, setLast] = useState<DoorScan | null>(null);
    const [wallet, setWallet] = useState<TicketWalletView | null>(null);
    const [busy, setBusy] = useState(false);
    const working = useRef(false);
    const door = useDoor(eventId, doorId);
    const event = events.find((e) => e.id === eventId);

    useEffect(() => {
        const saved = 'simpletickets:puerta:eventos';
        const choose = (list: TicketEventView[]) => {
            const asked = new URLSearchParams(window.location.search).get('eventId');
            const active = list.filter((e) => !['draft', 'cancelled'].includes(e.status));
            // Primero el evento en curso o el próximo.
            const next = [...active].sort((a, b) => a.startsAt.localeCompare(b.startsAt)).find((e) => new Date(e.endsAt) > new Date());
            setReady(true);
            setEvents(active.length ? active : list);
            setEventId((prev) => prev || list.find((e) => e.id === asked)?.id || next?.id || list[0]?.id || '');
        };
        fetchOrganizerEvents().then((list) => { choose(list); localStorage.setItem(saved, JSON.stringify(list)); })
            .catch((err) => {
                const copy = localStorage.getItem(saved);
                if (copy) choose(JSON.parse(copy) as TicketEventView[]);
                else toast(messageOf(err), 'error');
            });
    }, [toast]);
    const doors = door.overview?.accessPoints;
    useEffect(() => { if (doors) setDoorId((prev) => (doors.some((d) => d.id === prev) ? prev : doors.find((d) => d.status === 'active')?.id ?? '')); }, [doors]);

    const read = useCallback(async (value: string, source: 'camera' | 'manual' | 'attendee_list') => {
        if (!value.trim() || !eventId || working.current) return false;
        working.current = true;
        setBusy(true);
        try {
            if (mode === 'wallet') {
                setWallet(await moveWallet(eventId, { qrPayload: value.trim(), source: source === 'camera' ? 'camera' : 'manual' }));
                return true;
            }
            const result = await door.scan(value, source, mode);
            const ok = isMovement(result.view.result);
            setLast(result);
            if (sound) playTone(ok);
            navigator.vibrate?.(ok ? [80] : [120, 60, 120]);
            return ok;
        } catch (err) {
            toast(messageOf(err), 'error');
            return false;
        } finally {
            working.current = false;
            setBusy(false);
        }
    }, [door, eventId, mode, sound, toast]);
    const camera = useQrCamera((value) => { if (!wallet) void read(value, 'camera'); });

    async function addDoor(e: React.FormEvent) {
        e.preventDefault();
        try {
            const created = await createAccessPoint(eventId, newDoor.trim());
            setNewDoor('');
            await door.refresh();
            setDoorId(created.id);
        } catch (err) {
            toast(messageOf(err), 'error');
        }
    }
    const allowReentry = door.overview?.allowReentry ?? event?.settings?.allowReentry ?? false;
    const cashless = event?.settings?.cashlessEnabled ?? false;
    const modes: Array<{ value: Mode; label: string }> = [{ value: 'in', label: 'Entrada' }, ...(allowReentry ? [{ value: 'out' as const, label: 'Salida' }] : []), ...(cashless ? [{ value: 'wallet' as const, label: 'Consumo' }] : [])];
    const totals = door.overview?.totals;

    if (ready && events.length === 0) return <NoEvents title="Puerta" detail="Aquí escaneas las entradas y ves quién ya entró." />;

    return (
        <div className="simple-enter grid grid-cols-[minmax(0,1fr)] gap-5">
            <header className="grid gap-1">
                <div className="flex items-center justify-between gap-3">
                    <h1 className="type-page-title">Puerta</h1>
                    <span role="status" className={door.online ? 'simple-tag simple-tag--ink' : 'simple-tag'}>{door.online ? <IconCheck size={16} aria-hidden /> : <IconWifiOff size={16} aria-hidden />}{door.online ? 'En línea' : 'Sin conexión'}{door.pending ? `, ${door.pending} por enviar` : ''}</span>
                </div>
                {event ? <p className="text-(--fg-muted)">{event.title}, {formatShortDate(event.startsAt, event.timezone)}</p> : null}
            </header>

            {!door.online ? <p className="rounded-(--radius-small) bg-(--bg-subtle) p-4 text-(--fg-muted)">{door.copyAt ? `Puedes seguir escaneando con la lista guardada (${formatShortDate(door.copyAt)}). Al volver la conexión se envía todo. Mientras tanto usa un solo equipo: dos teléfonos sin conexión no saben lo que hizo el otro.` : 'Este teléfono todavía no tiene la lista del evento. Conéctate un momento para descargarla.'}</p> : null}
            {door.conflicts.length ? <div role="alert" className="simple-notice simple-notice--error justify-between"><div><p className="font-semibold">Revisa estos ingresos hechos sin conexión</p>{door.conflicts.map((c, i) => <p key={i}>{c}</p>)}</div><button type="button" aria-label="Cerrar aviso" onClick={door.clearConflicts}><IconX size={16} /></button></div> : null}

            <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[1.2fr_1fr]">
                <PanelCard className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex gap-2">{modes.length > 1 ? modes.map((m) => <button key={m.value} type="button" aria-pressed={mode === m.value} className="simple-chip simple-chip--soft" onClick={() => { setMode(m.value); setLast(null); setWallet(null); }}>{m.label}</button>) : null}</div>
                        <div className="flex gap-2">
                            <button type="button" className="simple-round simple-round--muted" aria-label={sound ? 'Silenciar' : 'Activar sonido'} onClick={() => setSound(!sound)}>{sound ? <IconVolume size={22} /> : <IconVolumeOff size={22} />}</button>
                            {camera.active ? <>
                                <button type="button" className="simple-round simple-round--muted" aria-label="Cambiar de cámara" onClick={() => void camera.start(camera.facing === 'environment' ? 'user' : 'environment')}><IconCameraRotate size={22} /></button>
                                {camera.torch !== null ? <button type="button" className="simple-round simple-round--muted" aria-pressed={camera.torch} aria-label="Linterna" onClick={() => void camera.toggleTorch()}><IconBolt size={22} /></button> : null}
                                <button type="button" className="simple-round simple-round--muted" aria-label="Apagar cámara" onClick={camera.stop}><IconCameraOff size={22} /></button>
                            </> : null}
                        </div>
                    </div>
                    <div className="relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-(--radius-small) bg-neutral-950">
                        {camera.active ? <video ref={camera.videoRef} className="h-full w-full object-cover" playsInline muted /> : (
                            <button type="button" className="simple-card simple-card--signal grid size-36 place-items-center content-center gap-2 font-semibold disabled:opacity-50" disabled={!eventId} onClick={() => void camera.start(camera.facing)}><IconCamera size={40} aria-hidden />Escanear</button>
                        )}
                    </div>
                    {camera.error ? <p className="simple-notice simple-notice--error">{camera.error}</p> : null}
                    {last ? <ScanResult scan={last} eventId={eventId} onView={(view) => setLast({ ...last, view })} /> : null}
                    {wallet ? <WalletDesk eventId={eventId} wallet={wallet} onChange={setWallet} /> : null}
                    <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); void read(code, 'manual').then(() => setCode('')); }}>
                        <PanelTextField label="O escribe el código" className="flex-1" value={code} placeholder="ST-" autoCapitalize="characters" autoComplete="off" onChange={setCode} />
                        <PanelButton type="submit" variant="primary" disabled={busy || !code.trim()}>Validar</PanelButton>
                    </form>
                </PanelCard>

                <div className="space-y-5">
                    <PanelCard className="space-y-3">
                        <PanelSelectField label="Evento" value={eventId} onChange={(v) => { setEventId(v); setLast(null); setWallet(null); setMode('in'); }} options={events.map((e) => ({ value: e.id, label: `${e.title}, ${formatShortDate(e.startsAt, e.timezone)}` }))} />
                        {doors?.length ? <PanelSelectField label="Puerta" value={doorId} onChange={setDoorId} options={doors.filter((d) => d.status === 'active').map((d) => ({ value: d.id, label: d.name }))} /> : null}
                        <form onSubmit={addDoor} className="flex items-end gap-2"><PanelTextField className="flex-1" label="Agregar otra puerta" value={newDoor} onChange={setNewDoor} /><button type="submit" className="simple-round simple-round--muted" aria-label="Agregar puerta" disabled={newDoor.trim().length < 2}><IconPlus size={22} /></button></form>
                        {door.copyAt ? <p className="mt-1 text-sm text-(--fg-muted)">Lista guardada en este teléfono: {formatShortDate(door.copyAt)}. {door.pending === 0 ? <button type="button" className="underline" onClick={() => void door.forget()}>Borrarla</button> : null}</p> : null}
                    </PanelCard>
                    {totals ? (
                        <dl className="grid grid-cols-3 gap-3">{([['Entraron', totals.admitted], [allowReentry ? 'Adentro' : 'Emitidas', allowReentry ? totals.inside : totals.issued], ['Faltan', totals.remaining]] as const).map(([label, value]) => <PanelCard key={label} size="sm" className="text-center"><dt className="text-sm text-(--fg-muted)">{label}</dt><dd className="tabular-nums mt-1 text-2xl font-semibold text-(--fg)">{value}</dd></PanelCard>)}</dl>
                    ) : null}
                    {mode === 'in' ? <Lookup eventId={eventId} busy={busy} onAdmit={(value) => read(value, 'attendee_list')} /> : null}
                    <PanelCard>
                        <h2 className="mb-2 text-xl font-semibold tracking-tight">Últimos movimientos</h2>
                        {!door.overview?.recent.length ? <Empty>Aquí verás cada ingreso.</Empty> : <ul className="divide-y divide-(--border)">{door.overview.recent.slice(0, 12).map((r) => <li key={r.id} className="flex justify-between gap-3 py-2"><div className="min-w-0"><p className="font-semibold">{RESULT[r.result]?.recent ?? r.result}, {r.attendeeName ?? 'Sin identificar'}</p><p className="truncate text-sm text-(--fg-muted)">{[r.ticketTypeName, r.accessPointName].filter(Boolean).join(', ')}</p></div><time className="shrink-0 text-sm text-(--fg-muted)">{formatShortDate(r.receivedAt)}</time></li>)}</ul>}
                    </PanelCard>
                </div>
            </div>
        </div>
    );
}

function ScanResult({ scan, eventId, onView }: { scan: DoorScan; eventId: string; onView: (view: TicketCheckinView) => void }) {
    const { toast } = useToast();
    const { view, offline } = scan;
    const ok = isMovement(view.result);
    const warn = view.result === 'already_used' || view.result === 'not_inside';
    const text = RESULT[view.result];
    const pending = view.addons?.filter((a) => a.redeemed < a.quantity) ?? [];
    async function deliver(id: string) {
        try {
            await redeemAddon(eventId, id);
            onView({ ...view, addons: view.addons?.map((a) => (a.id === id ? { ...a, redeemed: a.redeemed + 1 } : a)) });
        } catch (err) {
            toast(messageOf(err), 'error');
        }
    }
    return (
        <div>
            <div role="alert" className={`flex items-start gap-3 rounded-2xl p-5 text-white ${ok ? 'bg-success-solid' : warn ? 'bg-warning-solid' : 'bg-error-solid'}`}>
                {ok ? <IconCheck size={30} stroke={2.5} /> : warn ? <IconAlertTriangle size={30} /> : <IconX size={30} />}
                <div className="min-w-0"><p className="text-2xl font-semibold tracking-tight">{text.title}</p>
                    {view.ticket ? <p className="mt-1 text-sm">{view.ticket.attendeeName ?? 'Asistente'}, {view.ticket.ticketTypeName}{view.ticket.seatLabel ? `, ${view.ticket.seatLabel}` : ''}</p> : null}
                    {!ok && text.detail ? <p className="mt-1 text-sm">{text.detail}{view.result === 'already_used' && view.ticket?.checkedInAt ? ` Entró el ${formatShortDate(view.ticket.checkedInAt)}.` : ''}</p> : null}
                    {offline ? <p className="mt-1 text-sm">Revisado con la lista guardada.</p> : null}</div>
            </div>
            {ok && pending.length ? <ul className="rounded-(--radius-small) bg-(--bg-subtle) p-4 mt-3 space-y-2">{pending.map((a) => <li key={a.id} className="flex items-center justify-between gap-3 text-sm text-(--fg)"><span>{a.name}: quedan {a.quantity - a.redeemed}</span><button type="button" className="simple-chip simple-chip--soft" onClick={() => void deliver(a.id)}>Entregar 1</button></li>)}</ul> : null}
        </div>
    );
}

function Lookup({ eventId, busy, onAdmit }: { eventId: string; busy: boolean; onAdmit: (code: string) => Promise<boolean> }) {
    const [q, setQ] = useState('');
    const [found, setFound] = useState<TicketAttendeeView[] | null>(null);
    useEffect(() => {
        if (!eventId || q.trim().length < 2) { setFound(null); return; }
        let active = true;
        const timer = setTimeout(() => void fetchEventAttendees(eventId, { q: q.trim(), status: 'pending' }).then((r) => { if (active) setFound(r.attendees.slice(0, 8)); }).catch(() => { if (active) setFound([]); }), 220);
        return () => { active = false; clearTimeout(timer); };
    }, [eventId, q]);
    return (
        <PanelCard className="space-y-3">
            <PanelTextField label="Buscar por nombre o correo" type="search" value={q} onChange={setQ} />
            {found && !found.length ? <p className="mt-1 text-sm text-(--fg-muted)">Nadie pendiente de entrar coincide.</p> : null}
            {found?.length ? <ul className="divide-y divide-(--border)">{found.map((a) => <li key={a.id} className="flex items-center justify-between gap-3 py-2"><div className="min-w-0"><p className="truncate font-semibold">{a.attendeeName ?? 'Asistente'}</p><p className="mt-1 text-sm text-(--fg-muted) truncate">{a.ticketTypeName}{a.seatLabel ? `, ${a.seatLabel}` : ''}</p></div><button type="button" disabled={busy} className="simple-chip simple-chip--soft" onClick={() => void onAdmit(a.code).then((ok) => { if (ok) setFound((prev) => prev?.filter((x) => x.id !== a.id) ?? null); })}>Dejar entrar</button></li>)}</ul> : null}
        </PanelCard>
    );
}
