'use client';

import { useState, type FormEvent } from 'react';
import { PanelButton, PanelField, PanelNotice, PanelScrollModal, PanelSelect } from '@simple/ui/panel';
import { clockLabel } from '@/components/orders/use-now';
import { FieldControl } from '@/components/ui/field-control';
import { teamApi, type TeamMember, type TimeEntry, type WorkShift } from '@/lib/growth-api';
import { localToday } from '@/lib/local-time';
import type { RestoLocation } from '@/lib/resto-api';
import { endDate } from '@/lib/team-week';
import { useIdempotentKey } from '@/lib/use-idempotent-key';

type Props<T> = { location: RestoLocation; members: TeamMember[]; userId: string; date: string; item: T | null; onClose: () => void; onSaved: () => void };

/** Persona, día y horas: lo común entre planificar un turno y corregir una marca. */
function useRange(location: RestoLocation, initial: { userId: string; date: string; from: string; to: string }, from?: string, to?: string | null) {
    const { timezone } = location;
    const [value, setValue] = useState({
        userId: initial.userId,
        date: from ? localToday(timezone, new Date(from)) : initial.date,
        from: from ? clockLabel(from, timezone) : initial.from,
        to: from ? (to ? clockLabel(to, timezone) : '') : initial.to,
    });
    return { value, set: (patch: Partial<typeof value>) => setValue((current) => ({ ...current, ...patch })) };
}

function RangeFields({ range, members, lockPerson, busy, errors, openEnd }: { range: ReturnType<typeof useRange>; members: TeamMember[]; lockPerson: boolean; busy: boolean; errors: Record<string, string>; openEnd?: boolean }) {
    const { value, set } = range;
    const overnight = value.to !== '' && value.to <= value.from;
    return (
        <>
            <PanelField label="Persona" required>
                <PanelSelect value={value.userId} disabled={busy || lockPerson} onChange={(event: { target: { value: string } }) => set({ userId: event.target.value })}>
                    {members.map((member) => <option key={member.userId} value={member.userId}>{member.name}</option>)}
                </PanelSelect>
            </PanelField>
            <PanelField label="Día" required><FieldControl error={errors.startsAt ?? errors.startedAt}><input type="date" className="form-input" value={value.date} disabled={busy} onChange={(event) => set({ date: event.target.value })} /></FieldControl></PanelField>
            <div className="grid grid-cols-2 gap-3">
                <PanelField label="Entrada" required><input type="time" className="form-input" value={value.from} disabled={busy} onChange={(event) => set({ from: event.target.value })} /></PanelField>
                <PanelField label="Salida" required={!openEnd} hint={overnight ? 'Termina al día siguiente' : openEnd && !value.to ? 'Vacía: sigue en turno' : undefined}><FieldControl error={errors.endsAt ?? errors.endedAt}><input type="time" className="form-input" value={value.to} disabled={busy} onChange={(event) => set({ to: event.target.value })} /></FieldControl></PanelField>
            </div>
        </>
    );
}

export function ShiftModal({ location, members, userId, date, item, onClose, onSaved }: Props<WorkShift>) {
    const { keyFor } = useIdempotentKey('work-shift');
    const range = useRange(location, { userId, date, from: '10:00', to: '18:00' }, item?.startsAt, item?.endsAt);
    const [note, setNote] = useState(item?.note ?? '');
    const [busy, setBusy] = useState(false);
    const [errors, setErrors] = useState<Record<string, string>>({});
    const run = async (action: () => Promise<{ ok: true } | { ok: false; error: { message: string; details?: { fieldErrors?: Record<string, string> } } }>) => {
        setBusy(true);
        const result = await action();
        setBusy(false);
        if (result.ok) onSaved();
        else setErrors({ ...result.error.details?.fieldErrors, form: result.error.message });
    };
    function submit(event: FormEvent) {
        event.preventDefault();
        const { value } = range;
        if (busy) return;
        if (!value.date || !value.from || !value.to) return setErrors({ form: 'Elige el día, la entrada y la salida.' });
        const input = { userId: value.userId, startsAt: `${value.date}T${value.from}`, endsAt: `${endDate(value.date, value.from, value.to)}T${value.to}`, note: note.trim() || null };
        void run(() => teamApi.saveShift(location.id, item?.id ?? null, input, keyFor(input)));
    }
    return (
        <PanelScrollModal open onClose={() => (busy ? undefined : onClose())} title={item ? 'Cambiar turno' : 'Nuevo turno'} size="md">
            <form onSubmit={submit} noValidate className="grid grid-cols-1 gap-5">
                <RangeFields range={range} members={members} lockPerson={false} busy={busy} errors={errors} />
                <PanelField label="Nota (opcional)"><input className="form-input" value={note} maxLength={140} disabled={busy} placeholder="Ej.: barra, cierre" onChange={(event) => setNote(event.target.value)} /></PanelField>
                {errors.form ? <PanelNotice tone="error">{errors.form}</PanelNotice> : null}
                <div className="flex gap-2">
                    {item ? <PanelButton variant="secondary" className="h-12 px-5" disabled={busy} onClick={() => void run(() => teamApi.deleteShift(location.id, item.id))}>Quitar</PanelButton> : null}
                    <PanelButton type="submit" variant="primary" className="h-12 flex-1" loading={busy}>Guardar turno</PanelButton>
                </div>
            </form>
        </PanelScrollModal>
    );
}

export function EntryModal({ location, members, userId, date, item, onClose, onSaved }: Props<TimeEntry>) {
    const { keyFor } = useIdempotentKey('time-entry');
    const range = useRange(location, { userId, date, from: '10:00', to: '18:00' }, item?.startedAt, item?.endedAt);
    const [pause, setPause] = useState(String(item?.breakMinutes ?? 0));
    const [note, setNote] = useState(item?.note ?? '');
    const [busy, setBusy] = useState(false);
    const [errors, setErrors] = useState<Record<string, string>>({});
    async function submit(event: FormEvent) {
        event.preventDefault();
        const { value } = range;
        if (busy) return;
        if (!value.date || !value.from) return setErrors({ form: 'Elige el día y la hora de entrada.' });
        const input = { userId: value.userId, startedAt: `${value.date}T${value.from}`, endedAt: value.to ? `${endDate(value.date, value.from, value.to)}T${value.to}` : null, breakMinutes: Number(pause || 0), note: note.trim() || null };
        setBusy(true);
        const result = await teamApi.saveEntry(location.id, item?.id ?? null, input, keyFor(input));
        setBusy(false);
        if (result.ok) onSaved();
        else setErrors({ ...result.error.details?.fieldErrors, form: result.error.message });
    }
    return (
        <PanelScrollModal open onClose={() => (busy ? undefined : onClose())} title={item ? 'Corregir horas' : 'Agregar horas'} size="md">
            <form onSubmit={submit} noValidate className="grid grid-cols-1 gap-5">
                <RangeFields range={range} members={members} lockPerson={item !== null} busy={busy} errors={errors} openEnd />
                <PanelField label="Pausa (minutos)"><FieldControl error={errors.breakMinutes}><input className="form-input tabular-nums" inputMode="numeric" maxLength={3} value={pause} disabled={busy} onChange={(event) => setPause(event.target.value.replace(/\D/g, ''))} /></FieldControl></PanelField>
                <PanelField label="Nota (opcional)"><input className="form-input" value={note} maxLength={140} disabled={busy} placeholder="Ej.: olvidó marcar la salida" onChange={(event) => setNote(event.target.value)} /></PanelField>
                {errors.form ? <PanelNotice tone="error">{errors.form}</PanelNotice> : null}
                <p className="text-[13px] text-fg-muted">Queda señalado que lo escribió quien administra.</p>
                <PanelButton type="submit" variant="primary" className="h-12 w-full" loading={busy}>Guardar horas</PanelButton>
            </form>
        </PanelScrollModal>
    );
}
