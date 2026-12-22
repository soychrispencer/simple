'use client';

import { useState, type FormEvent } from 'react';
import { PanelButton, PanelField, PanelNotice, PanelScrollModal, PanelSelect } from '@simple/ui/panel';
import { clockLabel } from '@/components/orders/use-now';
import { FieldControl } from '@/components/ui/field-control';
import { customersApi, type RestoReservation } from '@/lib/customers-api';
import { localToday, zonedIso } from '@/lib/local-time';
import type { RestoLocation, RestoTable } from '@/lib/resto-api';
import { useIdempotentKey } from '@/lib/use-idempotent-key';

/** Crear una reserva o anotar a alguien en la espera; o cambiar una reserva. */
export function ReservationModal({ location, tables, kind, date: initialDate, reservation, onClose, onSaved }: {
    location: RestoLocation;
    tables: RestoTable[];
    kind: 'booking' | 'waitlist';
    date: string;
    reservation: RestoReservation | null;
    onClose: () => void;
    onSaved: (saved: RestoReservation) => void;
}) {
    const { keyFor } = useIdempotentKey('reservation');
    const { timezone } = location;
    const [name, setName] = useState(reservation?.name ?? '');
    const [phone, setPhone] = useState(reservation?.phone ?? '');
    const [party, setParty] = useState(String(reservation?.partySize ?? 2));
    const [date, setDate] = useState(reservation ? localToday(timezone, new Date(reservation.startsAt)) : initialDate);
    const [time, setTime] = useState(reservation ? clockLabel(reservation.startsAt, timezone) : '20:00');
    const [tableId, setTableId] = useState(reservation?.table?.id ?? '');
    const [note, setNote] = useState(reservation?.note ?? '');
    const [busy, setBusy] = useState(false);
    const [errors, setErrors] = useState<Record<string, string>>({});
    const booking = kind === 'booking';

    async function submit(event: FormEvent) {
        event.preventDefault();
        if (busy) return;
        const partySize = Number(party);
        const found: Record<string, string> = {};
        if (name.trim().length < 2) found.name = 'Escribe el nombre.';
        if (partySize < 1) found.partySize = 'Mínimo 1 persona.';
        if (booking && (!date || !time)) found.startsAt = 'Elige día y hora.';
        setErrors(found);
        if (Object.keys(found).length > 0) return;
        const startsAt = booking ? zonedIso(date, time, timezone) : null;
        const shared = { name: name.trim(), partySize, note: note.trim() || null, tableId: tableId || null };
        setBusy(true);
        const input = { ...shared, kind, phone: phone.trim(), startsAt };
        const result = reservation
            ? await customersApi.updateReservation(location.id, reservation.id, { ...shared, ...(startsAt && startsAt !== reservation.startsAt ? { startsAt } : {}) })
            : await customersApi.createReservation(location.id, input, keyFor(input));
        setBusy(false);
        if (result.ok) onSaved(result.data);
        else setErrors({ ...result.error.details?.fieldErrors, form: result.error.message });
    }

    return (
        <PanelScrollModal open onClose={() => (busy ? undefined : onClose())} title={reservation ? 'Cambiar reserva' : booking ? 'Nueva reserva' : 'Anotar en la espera'} size="md">
            <form onSubmit={submit} noValidate className="grid grid-cols-1 gap-5">
                <div className="grid grid-cols-[minmax(0,1fr)_96px] gap-3">
                    <PanelField label="Nombre" required><FieldControl error={errors.name}><input className="form-input" value={name} maxLength={80} autoFocus disabled={busy} onChange={(event) => setName(event.target.value)} aria-invalid={Boolean(errors.name)} /></FieldControl></PanelField>
                    <PanelField label="Personas" required><FieldControl error={errors.partySize}><input className="form-input tabular-nums" inputMode="numeric" maxLength={2} value={party} disabled={busy} onChange={(event) => setParty(event.target.value.replace(/\D/g, ''))} aria-invalid={Boolean(errors.partySize)} /></FieldControl></PanelField>
                </div>
                {reservation ? null : <PanelField label="Teléfono" required><FieldControl error={errors.phone}><input className="form-input" type="tel" inputMode="tel" maxLength={30} value={phone} disabled={busy} onChange={(event) => setPhone(event.target.value)} aria-invalid={Boolean(errors.phone)} /></FieldControl></PanelField>}
                {booking ? (
                    <div className="grid grid-cols-2 gap-3">
                        <PanelField label="Día" required><FieldControl error={errors.startsAt}><input type="date" className="form-input" value={date} disabled={busy} onChange={(event) => setDate(event.target.value)} /></FieldControl></PanelField>
                        <PanelField label="Hora" required><input type="time" className="form-input" value={time} step={900} disabled={busy} onChange={(event) => setTime(event.target.value)} /></PanelField>
                    </div>
                ) : null}
                {tables.length > 0 ? (
                    <PanelField label="Mesa (opcional)">
                        <FieldControl error={errors.tableId}>
                            <PanelSelect value={tableId} disabled={busy} onChange={(event: { target: { value: string } }) => setTableId(event.target.value)}>
                                <option value="">La elegimos cuando llegue</option>
                                {tables.map((table) => <option key={table.id} value={table.id}>{table.name}{table.capacity ? ` · ${table.capacity} personas` : ''}</option>)}
                            </PanelSelect>
                        </FieldControl>
                    </PanelField>
                ) : null}
                <PanelField label="Nota (opcional)"><input className="form-input" value={note} maxLength={280} disabled={busy} placeholder="Ej.: cumpleaños, silla de bebé" onChange={(event) => setNote(event.target.value)} /></PanelField>
                {errors.form ? <PanelNotice tone="error">{errors.form}</PanelNotice> : null}
                <PanelButton type="submit" variant="primary" className="h-12 w-full" loading={busy}>{reservation ? 'Guardar' : booking ? 'Reservar' : 'Anotar'}</PanelButton>
            </form>
        </PanelScrollModal>
    );
}
