'use client';

import { useState } from 'react';
import { IconBan, IconLoader2 } from '@tabler/icons-react';
import { ModernDateInput, ModernTimeSelect, buildTimeSlotOptions } from '@simple/ui';
import { createBlockedSlot, type BlockedSlot } from '@/lib/agenda-api';
import { AgendaScrollModal } from '@/components/panel/agenda-scroll-modal';

const TIME_OPTIONS = buildTimeSlotOptions(6, 23, 15);
const pad = (n: number) => String(n).padStart(2, '0');

/** «YYYY-MM-DD» y «HH:mm» del momento elegido en el calendario (hora local de la grilla). */
function splitLocal(date: Date): { day: string; time: string } {
    return {
        day: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
        time: `${pad(date.getHours())}:${pad(date.getMinutes())}`,
    };
}

function addMinutesToTime(time: string, minutes: number): string {
    const [h, m] = time.split(':').map(Number);
    const total = Math.min((h ?? 0) * 60 + (m ?? 0) + minutes, 23 * 60 + 45);
    return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
}

const REASONS = ['Almuerzo', 'Trámite personal', 'Vacaciones', 'Capacitación'];

/** Bloquea un horario desde la agenda: nadie podrá reservar en ese rango. */
export function AgendaBlockSlotModal({ start, onClose, onCreated }: {
    start: Date;
    onClose: () => void;
    onCreated: (slot: BlockedSlot) => void;
}) {
    const initial = splitLocal(start);
    const [day, setDay] = useState(initial.day);
    const [fromTime, setFromTime] = useState(initial.time);
    const [toTime, setToTime] = useState(addMinutesToTime(initial.time, 60));
    const [allDay, setAllDay] = useState(false);
    const [reason, setReason] = useState('');
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');

    const submit = async () => {
        setError('');
        const startsAt = `${day}T${allDay ? '00:00' : fromTime}`;
        const endsAt = `${day}T${allDay ? '23:59' : toTime}`;
        if (!allDay && toTime <= fromTime) {
            setError('La hora de término debe ser después de la de inicio.');
            return;
        }
        setSaving(true);
        const result = await createBlockedSlot({ startsAt, endsAt, reason: reason.trim() || undefined });
        setSaving(false);
        if (!result.ok || !result.slot) {
            setError(result.error ?? 'No pudimos bloquear el horario.');
            return;
        }
        onCreated(result.slot);
    };

    return (
        <AgendaScrollModal
            title="Bloquear horario"
            onClose={onClose}
            size="md"
            footer={(
                <div className="flex justify-end gap-2">
                    <button type="button" onClick={onClose} className="agenda-panel-btn-outline border px-4 transition-colors hover:bg-(--bg-subtle) inline-flex items-center justify-center h-10 rounded-button text-sm font-medium">
                        Cancelar
                    </button>
                    <button
                        type="button"
                        onClick={() => void submit()}
                        disabled={saving}
                        className="agenda-panel-btn-accent inline-flex items-center gap-1.5 px-4 disabled:opacity-60 justify-center h-10 rounded-button text-sm font-medium"
                    >
                        {saving ? <IconLoader2 size={15} className="animate-spin" aria-hidden /> : <IconBan size={15} aria-hidden />}
                        {saving ? 'Bloqueando…' : 'Bloquear'}
                    </button>
                </div>
            )}
        >
            <div className="flex flex-col gap-4">
                <p className="text-sm agenda-panel-muted">Nadie podrá reservar online en este horario. Tus citas ya agendadas no cambian.</p>
                <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-medium">Día</label>
                    <ModernDateInput value={day} onChange={setDay} placeholder="Seleccionar día" />
                </div>
                <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={allDay} onChange={(event) => setAllDay(event.target.checked)} />
                    Todo el día
                </label>
                {!allDay && (
                    <div className="grid grid-cols-2 gap-3">
                        <div className="flex flex-col gap-1.5">
                            <label className="text-xs font-medium">Desde</label>
                            <ModernTimeSelect value={fromTime} onChange={(value) => {
                                setFromTime(value);
                                if (toTime <= value) setToTime(addMinutesToTime(value, 60));
                            }} options={TIME_OPTIONS} placeholder="Desde" />
                        </div>
                        <div className="flex flex-col gap-1.5">
                            <label className="text-xs font-medium">Hasta</label>
                            <ModernTimeSelect value={toTime} onChange={setToTime} options={TIME_OPTIONS} placeholder="Hasta" />
                        </div>
                    </div>
                )}
                <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-medium" htmlFor="block-reason">Motivo (opcional, solo lo ves tú)</label>
                    <input
                        id="block-reason"
                        className="field-input"
                        value={reason}
                        maxLength={160}
                        onChange={(event) => setReason(event.target.value)}
                        placeholder="Ej: almuerzo"
                    />
                    <div className="flex flex-wrap gap-1.5">
                        {REASONS.map((item) => (
                            <button
                                key={item}
                                type="button"
                                onClick={() => setReason(item)}
                                className="rounded-full border border-(--border) px-2.5 py-1 text-xs agenda-panel-muted hover:bg-(--bg-subtle)"
                            >
                                {item}
                            </button>
                        ))}
                    </div>
                </div>
                {error ? <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p> : null}
            </div>
        </AgendaScrollModal>
    );
}
