'use client';

import { localDateKey } from '@simple/utils';
import { joinClasses } from '../shared/join-classes';

function addDays(date: Date, days: number): Date {
    const next = new Date(date);
    next.setDate(next.getDate() + days);
    return next;
}

/** Los siete días de una semana para tocar, con un punto en los que tienen algo. */
export function PanelWeekStrip({ weekStart, selectedKey, todayKey, countOn, unit, onPick, compact = false, className }: {
    /** El lunes de esa semana. */
    weekStart: Date;
    /** Día elegido, como AAAA-MM-DD. */
    selectedKey: string;
    todayKey: string;
    /** Cuántas cosas hay ese día. */
    countOn: (key: string) => number;
    /** Cómo se llaman, en singular y plural: «cita», «citas». */
    unit: readonly [string, string];
    onPick: (day: Date) => void;
    /** Pegada, sobre el fondo de la página: el celular. */
    compact?: boolean;
    className?: string;
}) {
    return (
        <div className={joinClasses(compact ? 'flex gap-1.5' : 'simple-week', className)} role="group" aria-label="Elegir día">
            {Array.from({ length: 7 }, (_, index) => addDays(weekStart, index)).map((date) => {
                const key = localDateKey(date);
                const count = countOn(key);
                return (
                    <button
                        key={key}
                        type="button"
                        className="simple-day"
                        aria-pressed={key === selectedKey}
                        aria-current={key === todayKey ? 'date' : undefined}
                        aria-label={`${date.toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long' })}${count > 0 ? `, ${count} ${unit[count === 1 ? 0 : 1]}` : ''}`}
                        onClick={() => onPick(date)}
                    >
                        {date.toLocaleDateString('es-CL', { weekday: 'short' }).replace('.', '')}
                        <strong>{date.getDate()}</strong>
                        <span className="simple-day__mark" data-busy={count > 0 || undefined} aria-hidden />
                    </button>
                );
            })}
        </div>
    );
}
