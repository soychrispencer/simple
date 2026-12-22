'use client';

import { useState } from 'react';
import { IconCopy, IconPencil, IconPlus, IconTrash } from '@tabler/icons-react';
import { PanelButton, PanelEmptyState, usePanelConfirm, useToast } from '@simple/ui/panel';
import { clockLabel } from '@/components/orders/use-now';
import { RowMenu } from '@/components/ui/row-menu';
import { teamApi, type TeamWeek, type TimeEntry, type WorkShift } from '@/lib/growth-api';
import { addDays, localToday } from '@/lib/local-time';
import type { RestoLocation } from '@/lib/resto-api';
import { dayLabel, hoursLabel } from '@/lib/team-week';
import { EntryModal, ShiftModal } from './team-modals';

type Props = { location: RestoLocation; week: TeamWeek; monday: string; onChanged: () => void };
const minutes = (shift: WorkShift) => Math.round((Date.parse(shift.endsAt) - Date.parse(shift.startsAt)) / 60_000);

/** Quién trabaja cada día. Quien administra toca una celda para agregar o cambiar. */
export function Schedule({ location, week, monday, onChanged }: Props) {
    const { toast } = useToast();
    const [editing, setEditing] = useState<{ userId: string; date: string; item: WorkShift | null } | null>(null);
    const [copying, setCopying] = useState(false);
    const { timezone } = location;
    const days = Array.from({ length: 7 }, (_, index) => addDays(monday, index));
    const today = localToday(timezone);
    const active = week.members.filter((member) => member.active);
    const hour = (iso: string) => clockLabel(iso, timezone);

    async function copyPrevious() {
        setCopying(true);
        const result = await teamApi.copyWeek(location.id, addDays(monday, -7), monday);
        setCopying(false);
        if (!result.ok) return toast(result.error.message, 'error');
        const { copied, skipped } = result.data;
        toast(copied === 0 && skipped === 0 ? 'La semana anterior no tiene turnos.' : `${copied} ${copied === 1 ? 'turno copiado' : 'turnos copiados'}${skipped ? `, ${skipped} sin copiar porque se cruzan` : ''}.`, copied ? 'success' : 'info');
        onChanged();
    }

    return (
        <>
            {week.canManage ? (
                <div className="mt-5 flex justify-end"><PanelButton variant="secondary" className="h-10 px-4" loading={copying} onClick={() => void copyPrevious()}><IconCopy size={16} stroke={1.8} /> Copiar la semana anterior</PanelButton></div>
            ) : null}
            <div className="rp-surface rq-week-frame mt-4">
                <table className="rq-week">
                    <thead>
                        <tr>
                            <th scope="col">Equipo</th>
                            {days.map((day) => <th key={day} scope="col" data-today={day === today}><span>{dayLabel(day, { weekday: 'short' })}</span><strong>{Number(day.slice(8))}</strong></th>)}
                        </tr>
                    </thead>
                    <tbody>
                        {week.members.map((member) => {
                            const shifts = week.shifts.filter((shift) => shift.userId === member.userId);
                            const total = shifts.reduce((sum, shift) => sum + minutes(shift), 0);
                            return (
                                <tr key={member.userId}>
                                    <th scope="row"><span className="block truncate">{member.name}</span><small>{total ? hoursLabel(total) : member.active ? 'Sin turnos' : 'Ya no está'}</small></th>
                                    {days.map((day) => (
                                        <td key={day} data-today={day === today}>
                                            {shifts.filter((shift) => localToday(timezone, new Date(shift.startsAt)) === day).map((shift) => (
                                                <button key={shift.id} type="button" className="rq-shift" disabled={!week.canManage} title={shift.note ?? undefined} onClick={() => setEditing({ userId: member.userId, date: day, item: shift })}>
                                                    <span className="tabular-nums">{hour(shift.startsAt)}–{hour(shift.endsAt)}</span>
                                                    {shift.note ? <small className="truncate">{shift.note}</small> : null}
                                                </button>
                                            ))}
                                            {week.canManage && member.active ? <button type="button" className="rq-add" aria-label={`Agregar turno a ${member.name} el ${dayLabel(day, { weekday: 'long', day: 'numeric' })}`} onClick={() => setEditing({ userId: member.userId, date: day, item: null })}><IconPlus size={16} stroke={2} aria-hidden /></button> : null}
                                        </td>
                                    ))}
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
            {editing ? <ShiftModal location={location} members={active} {...editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); toast('Listo.', 'success'); onChanged(); }} /> : null}
        </>
    );
}

/** Horas trabajadas de la semana, por persona, junto a lo que estaba planificado. */
export function Attendance({ location, week, monday, onChanged }: Props) {
    const { toast } = useToast();
    const { confirm } = usePanelConfirm();
    const [editing, setEditing] = useState<{ userId: string; date: string; item: TimeEntry | null } | null>(null);
    const { timezone } = location;
    const today = localToday(timezone);
    async function remove(entry: TimeEntry, name: string) {
        if (!await confirm({ title: `¿Borrar estas horas de ${name}?`, message: 'No se pueden recuperar.', confirmLabel: 'Borrar', tone: 'danger' })) return;
        const result = await teamApi.deleteEntry(location.id, entry.id);
        if (!result.ok) toast(result.error.message, 'error');
        onChanged();
    }
    const groups = week.members.map((member) => ({
        member,
        entries: week.entries.filter((entry) => entry.userId === member.userId),
        planned: week.shifts.filter((shift) => shift.userId === member.userId).reduce((sum, shift) => sum + minutes(shift), 0),
    })).filter((group) => group.entries.length > 0);
    return (
        <>
            {week.canManage ? <div className="mt-5 flex justify-end"><PanelButton variant="secondary" className="h-10 px-4" onClick={() => setEditing({ userId: week.members[0]?.userId ?? '', date: today < monday || today > addDays(monday, 6) ? monday : today, item: null })}><IconPlus size={16} stroke={2} /> Agregar horas</PanelButton></div> : null}
            {groups.length === 0 ? <div className="mt-4"><PanelEmptyState title="Sin horas esta semana" description={week.canManage ? 'Aparecen cuando alguien marca su entrada desde esta página.' : 'Aparecen cuando marcas tu entrada.'} /></div> : null}
            <div className="mt-4 grid gap-4">
                {groups.map(({ member, entries, planned }) => (
                    <section key={member.userId} className="rp-surface p-5">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <h2 className="text-base font-semibold tracking-tight">{member.name}</h2>
                            <p className="text-sm text-fg-secondary"><strong className="text-fg tabular-nums">{hoursLabel(entries.reduce((sum, entry) => sum + entry.workedMinutes, 0))}</strong>{planned ? ` de ${hoursLabel(planned)} planificadas` : ''}</p>
                        </div>
                        <ul className="mt-3 divide-y divide-border">
                            {entries.map((entry) => (
                                <li key={entry.id} className="flex items-center gap-4 py-3 text-sm">
                                    <span className="w-24 shrink-0 text-fg-secondary first-letter:uppercase">{dayLabel(localToday(timezone, new Date(entry.startedAt)), { weekday: 'short', day: 'numeric' })}</span>
                                    <span className="min-w-0 flex-1">
                                        <span className="font-medium tabular-nums">{clockLabel(entry.startedAt, timezone)} – {entry.endedAt ? clockLabel(entry.endedAt, timezone) : entry.onBreakSince ? 'en pausa' : 'en turno'}</span>
                                        <span className="block truncate text-[13px] text-fg-muted">{[entry.breakMinutes ? `${entry.breakMinutes} min de pausa` : null, entry.edited ? 'Corregido a mano' : null, entry.note].filter(Boolean).join(' · ')}</span>
                                    </span>
                                    <span className="shrink-0 tabular-nums">{hoursLabel(entry.workedMinutes)}</span>
                                    {week.canManage ? <RowMenu label={`Más acciones de ${member.name}`} items={[
                                        { label: 'Corregir', icon: <IconPencil size={16} stroke={1.8} />, onSelect: () => setEditing({ userId: member.userId, date: today, item: entry }) },
                                        { label: 'Borrar', icon: <IconTrash size={16} stroke={1.8} />, tone: 'danger', onSelect: () => void remove(entry, member.name) },
                                    ]} /> : null}
                                </li>
                            ))}
                        </ul>
                    </section>
                ))}
            </div>
            {editing ? <EntryModal location={location} members={editing.item ? week.members : week.members.filter((member) => member.active)} {...editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); toast('Horas guardadas.', 'success'); onChanged(); }} /> : null}
        </>
    );
}
