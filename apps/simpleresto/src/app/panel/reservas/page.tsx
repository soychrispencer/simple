'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { IconBellRinging, IconBrandWhatsapp, IconCalendarEvent, IconCheck, IconChevronLeft, IconChevronRight, IconCopy, IconPencil, IconPlus, IconUserOff, IconUsers, IconX } from '@tabler/icons-react';
import { PanelButton, PanelNotice, PanelPageFrame, SkeletonList, usePanelConfirm, useToast } from '@simple/ui/panel';
import { useLiveOrders } from '@/components/live-orders-context';
import { clockLabel, shortElapsedLabel, useNow } from '@/components/orders/use-now';
import { ReservationModal } from '@/components/reservations/reservation-modal';
import { useResto } from '@/components/resto-context';
import { RestoPageHeader } from '@/components/ui/resto-page-header';
import { RowMenu, type RowMenuItem } from '@/components/ui/row-menu';
import { StatTile } from '@/components/ui/stat-tile';
import { customersApi, type ReservationStatus, type RestoReservation } from '@/lib/customers-api';
import { addDays, localToday } from '@/lib/local-time';
import type { RestoResult } from '@/lib/resto-api';

const STATUS: Record<ReservationStatus, { label: string; tone?: string }> = {
    pending: { label: 'Por confirmar', tone: 'accent' },
    confirmed: { label: 'Confirmada', tone: 'info' },
    seated: { label: 'En la mesa', tone: 'success' },
    completed: { label: 'Terminada' },
    cancelled: { label: 'Cancelada' },
    no_show: { label: 'No llegó', tone: 'danger' },
};
const people = (count: number) => `${count} ${count === 1 ? 'persona' : 'personas'}`;
type Editing = { kind: 'booking' | 'waitlist'; reservation: RestoReservation | null };

export default function ReservationsPage() {
    const { activeLocation } = useResto();
    const live = useLiveOrders();
    const { toast } = useToast();
    const { confirm } = usePanelConfirm();
    const now = useNow();
    const timezone = activeLocation?.timezone ?? 'America/Santiago';
    const today = localToday(timezone, new Date(now));
    const [date, setDate] = useState<string | null>(null);
    const [data, setData] = useState<{ bookings: RestoReservation[]; waitlist: RestoReservation[] } | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [editing, setEditing] = useState<Editing | null>(null);
    const [busyId, setBusyId] = useState<string | null>(null);
    const day = date ?? today;
    const locationId = activeLocation?.id ?? null;

    const load = useCallback(async () => {
        if (!locationId) return;
        const result = await customersApi.reservations(locationId, day);
        if (result.ok) setData(result.data);
        setError(result.ok ? null : result.error.message);
    }, [day, locationId]);
    useEffect(() => setData(null), [day, locationId]);
    useEffect(() => void load(), [live.revision, load]);

    if (!activeLocation) return null;
    const location = activeLocation;
    const { reservations: settings } = location.settings;

    async function act(item: RestoReservation, run: () => Promise<RestoResult<RestoReservation>>, success: string) {
        setBusyId(item.id);
        const result = await run();
        setBusyId(null);
        toast(result.ok ? success : result.error.message, result.ok ? 'success' : 'error');
        void load();
        void live.refresh();
    }
    const move = (item: RestoReservation, status: Exclude<ReservationStatus, 'pending'>, success: string) => act(item, () => customersApi.setReservationStatus(location.id, item.id, status), success);
    async function cancel(item: RestoReservation) {
        if (await confirm({ title: item.kind === 'waitlist' ? `¿Sacar a ${item.name} de la lista?` : `¿Cancelar la reserva de ${item.name}?`, message: 'Lo verá en su página. Si no la tiene abierta, avísale por teléfono.', confirmLabel: item.kind === 'waitlist' ? 'Sacar de la lista' : 'Cancelar reserva', tone: 'danger' })) await move(item, 'cancelled', 'Listo.');
    }

    function menuFor(item: RestoReservation): RowMenuItem[] {
        const url = `${window.location.origin}/${location.slug}/reserva/${item.publicToken}`;
        const text = item.kind === 'waitlist' ? `Hola ${item.name}, tu mesa en ${location.name} está lista. ${url}` : `Hola ${item.name}, este es el detalle de tu reserva en ${location.name}: ${url}`;
        const active = item.status === 'pending' || item.status === 'confirmed';
        return [
            { label: 'Escribir por WhatsApp', icon: <IconBrandWhatsapp size={16} stroke={1.8} />, onSelect: () => window.open(`https://wa.me/${item.phone.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`, '_blank', 'noopener') },
            { label: 'Copiar su enlace', icon: <IconCopy size={16} stroke={1.8} />, onSelect: () => void navigator.clipboard.writeText(url).then(() => toast('Enlace copiado.', 'success'), () => toast('No pudimos copiar el enlace.', 'error')) },
            ...(active || item.status === 'seated' ? [{ label: 'Cambiar', icon: <IconPencil size={16} stroke={1.8} />, onSelect: () => setEditing({ kind: item.kind, reservation: item }) }] : []),
            ...(item.status === 'confirmed' ? [{ label: 'No llegó', icon: <IconUserOff size={16} stroke={1.8} />, onSelect: () => void move(item, 'no_show', 'Marcada como no llegó.') }] : []),
            ...(item.status === 'no_show' || item.status === 'seated' ? [{ label: 'Volver a confirmada', icon: <IconCheck size={16} stroke={1.8} />, onSelect: () => void move(item, 'confirmed', 'Reserva confirmada.') }] : []),
            ...(active ? [{ label: item.kind === 'waitlist' ? 'Sacar de la lista' : 'Cancelar', icon: <IconX size={16} stroke={1.8} />, tone: 'danger' as const, onSelect: () => void cancel(item) }] : []),
        ];
    }

    const active = data?.bookings.filter((item) => item.status !== 'cancelled') ?? [];
    const expected = active.filter((item) => item.status === 'pending' || item.status === 'confirmed');
    const covers = active.filter((item) => item.status !== 'no_show').reduce((sum, item) => sum + item.partySize, 0);
    const dayTitle = day === today ? 'Hoy' : day === addDays(today, 1) ? 'Mañana' : new Intl.DateTimeFormat('es-CL', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${day}T12:00:00Z`));
    const primaryFor = (item: RestoReservation) => item.status === 'pending' ? <PanelButton variant="secondary" className="h-10 px-4" onClick={() => void move(item, 'confirmed', 'Reserva confirmada.')}>Confirmar</PanelButton>
        : item.status === 'confirmed' && day === today ? <PanelButton variant="secondary" className="h-10 px-4" onClick={() => void move(item, 'seated', `${item.name} ya está en su mesa.`)}>Llegó</PanelButton>
            : item.status === 'seated' && day === today ? <PanelButton variant="secondary" className="h-10 px-4" onClick={() => void move(item, 'completed', 'Reserva terminada.')}>Terminar</PanelButton> : null;

    return (
        <PanelPageFrame>
            <RestoPageHeader
                eyebrow={<>Salón · {location.name}</>}
                title="Reservas"
                description="Quién viene, a qué hora y quién espera mesa."
                actions={(
                    <>
                        <PanelButton variant="secondary" className="h-11 px-4" onClick={() => setEditing({ kind: 'waitlist', reservation: null })}>Anotar en la espera</PanelButton>
                        <PanelButton variant="primary" className="h-11 px-4" onClick={() => setEditing({ kind: 'booking', reservation: null })}><IconPlus size={18} /> Nueva reserva</PanelButton>
                    </>
                )}
            />
            {!settings.enabled && !settings.waitlist ? <PanelNotice tone="neutral" className="mt-6">Tus clientes todavía no pueden reservar en línea. <Link href="/panel/ajustes#reservas" className="font-semibold underline underline-offset-4">Activar en Ajustes</Link></PanelNotice> : null}

            {data && data.waitlist.length > 0 ? (
                <section className="mt-8" aria-label="Lista de espera">
                    <h2 className="mb-3 flex items-baseline gap-2 font-display text-lg font-semibold tracking-tight">Esperan mesa <span className="text-sm font-normal text-fg-muted tabular-nums">{data.waitlist.length}</span></h2>
                    <ol className="rp-surface rp-list">
                        {data.waitlist.map((item, index) => (
                            <li key={item.id} className="rp-row flex-row! flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3" data-busy={busyId === item.id}>
                                <span className="ro-qty shrink-0">{index + 1}</span>
                                <div className="min-w-0 flex-1 basis-40"><p className="truncate text-sm font-semibold">{item.name} · {people(item.partySize)}</p><p className="truncate text-[13px] text-fg-muted">Espera hace {shortElapsedLabel(item.createdAt, now)}{item.notifiedAt ? ` · avisado a las ${clockLabel(item.notifiedAt, timezone)}` : ''}{item.note ? ` · ${item.note}` : ''}</p></div>
                                <div className="flex items-center gap-2">
                                    {item.notifiedAt ? null : <PanelButton variant="secondary" className="h-10 px-4" onClick={() => void act(item, () => customersApi.notifyReservation(location.id, item.id), 'Lo verá en su página. Si no la tiene abierta, escríbele desde el menú.')}><IconBellRinging size={16} stroke={1.8} /> Avisar</PanelButton>}
                                    <PanelButton variant="secondary" className="h-10 px-4" onClick={() => void move(item, 'seated', `${item.name} ya está en su mesa.`)}>Sentar</PanelButton>
                                    <RowMenu label={`Más acciones para ${item.name}`} disabled={busyId !== null} items={menuFor(item)} />
                                </div>
                            </li>
                        ))}
                    </ol>
                </section>
            ) : null}

            <section className="mt-8" aria-label="Reservas del día">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2 className="font-display text-lg font-semibold tracking-tight first-letter:uppercase">{dayTitle}</h2>
                    <div className="flex items-center gap-2">
                        <PanelButton variant="secondary" className="h-11 w-11 p-0!" ariaLabel="Día anterior" onClick={() => setDate(addDays(day, -1))}><IconChevronLeft size={18} /></PanelButton>
                        <input type="date" className="form-input w-40" value={day} aria-label="Día" onChange={(event) => event.target.value && setDate(event.target.value)} />
                        <PanelButton variant="secondary" className="h-11 w-11 p-0!" ariaLabel="Día siguiente" onClick={() => setDate(addDays(day, 1))}><IconChevronRight size={18} /></PanelButton>
                    </div>
                </div>
                {error ? <PanelNotice tone="error" className="mt-4">{error}</PanelNotice> : null}
                {!data ? error ? null : <div className="mt-4" role="status"><span className="sr-only">Cargando reservas…</span><SkeletonList /></div> : data.bookings.length === 0 ? (
                    <div className="rp-empty-hero mt-4 grid justify-items-center gap-2 px-6 py-14 text-center">
                        <span className="rp-empty-icon"><IconCalendarEvent size={26} stroke={1.6} /></span>
                        <h3 className="mt-3 font-display text-xl font-semibold tracking-tight">Sin reservas para este día</h3>
                        <p className="max-w-md text-[15px] text-fg-secondary">{settings.enabled ? <>Comparte tu enlace: <Link className="font-semibold underline underline-offset-4" href={`/${location.slug}/reservar`} target="_blank">/{location.slug}/reservar</Link></> : 'Las que anotes aparecen aquí, ordenadas por hora.'}</p>
                    </div>
                ) : (
                    <>
                        <div className="mt-4 grid grid-cols-2 gap-3 sm:max-w-lg">
                            <StatTile label="Por llegar" value={expected.length} hint={expected.length === 1 ? 'reserva' : 'reservas'} />
                            <StatTile label="Personas" value={covers} hint="en todo el día" />
                        </div>
                        <ul className="rp-surface rp-list mt-4">
                            {data.bookings.map((item) => (
                                <li key={item.id} className="rp-row flex-row! flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3" data-busy={busyId === item.id}>
                                    <span className="w-12 shrink-0 font-display text-lg font-semibold tabular-nums">{clockLabel(item.startsAt, timezone)}</span>
                                    <div className="min-w-0 flex-1 basis-40">
                                        <p className="flex items-center gap-2 text-sm font-semibold"><span className="truncate">{item.name}</span><span className="ro-status" data-tone={STATUS[item.status].tone}>{STATUS[item.status].label}</span></p>
                                        <p className="flex items-center gap-1 truncate text-[13px] text-fg-muted"><IconUsers size={14} stroke={1.8} aria-hidden /> {item.partySize}{item.table ? ` · ${item.table.name}` : ''}{item.note ? ` · ${item.note}` : ''}</p>
                                    </div>
                                    <div className="flex items-center gap-2">{primaryFor(item)}<RowMenu label={`Más acciones para la reserva de ${item.name}`} disabled={busyId !== null} items={menuFor(item)} /></div>
                                </li>
                            ))}
                        </ul>
                    </>
                )}
            </section>
            {editing ? <ReservationModal location={location} tables={live.tables} kind={editing.kind} reservation={editing.reservation} date={day < today ? today : day} onClose={() => setEditing(null)} onSaved={(saved) => {
                setEditing(null);
                if (saved.kind === 'booking') setDate(localToday(timezone, new Date(saved.startsAt)));
                toast(editing.reservation ? 'Reserva actualizada.' : saved.kind === 'booking' ? 'Reserva guardada.' : `${saved.name} quedó en la lista.`, 'success');
                void load();
                void live.refresh();
            }} /> : null}
        </PanelPageFrame>
    );
}
