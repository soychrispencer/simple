'use client';

import { WEEKDAY_LABEL, WEEKDAYS } from '@/lib/opening-hours';
import type { RestoSchedule } from '@/lib/resto-api';

const INITIAL: Record<number, string> = { 1: 'L', 2: 'M', 3: 'X', 4: 'J', 5: 'V', 6: 'S', 7: 'D' };
export const EVERY_DAY: RestoSchedule = { days: [...WEEKDAYS], from: '18:00', to: '20:00' };

export function scheduleLabel({ days, from, to }: RestoSchedule): string {
    const names = days.length === 7 ? 'Todos los días' : days.map((day) => WEEKDAY_LABEL[day].slice(0, 3).toLowerCase()).join(', ');
    return `${names} · ${from === to ? 'todo el día' : `${from} a ${to}`}`;
}

/** Días y horas en que algo rige. */
export function ScheduleFields({ value, disabled = false, onChange }: { value: RestoSchedule; disabled?: boolean; onChange: (value: RestoSchedule) => void }) {
    return (
        <div className="grid gap-3">
            <div className="rf-days" role="group" aria-label="Días">
                {WEEKDAYS.map((day) => (
                    <button key={day} type="button" aria-pressed={value.days.includes(day)} aria-label={WEEKDAY_LABEL[day]} disabled={disabled}
                        onClick={() => onChange({ ...value, days: value.days.includes(day) ? value.days.filter((item) => item !== day) : [...value.days, day].sort() })}>{INITIAL[day]}</button>
                ))}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-sm">
                <input type="time" className="form-input w-32" value={value.from} disabled={disabled} aria-label="Desde" onChange={(event) => onChange({ ...value, from: event.target.value })} />
                <span>a</span>
                <input type="time" className="form-input w-32" value={value.to} disabled={disabled} aria-label="Hasta" onChange={(event) => onChange({ ...value, to: event.target.value })} />
                {value.from && value.to && value.to < value.from ? <span className="text-fg-muted">del día siguiente</span> : null}
            </div>
        </div>
    );
}
