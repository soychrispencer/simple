'use client';

import { formatClp } from '@simple/utils';
import { useState } from 'react';
import Link from 'next/link';
import { IconLock, IconTarget } from '@tabler/icons-react';
import { saveAgendaProfile, type AgendaMonthGoal, type AgendaMonthGoalKind } from '@/lib/agenda-api';

/** Monto exacto en pesos (la meta se escribe exacta, sin abreviar a miles). */
const digits = (value: string) => value.replace(/\D/g, '').slice(0, 10);
const withThousands = (value: string) => (value ? Number(value).toLocaleString('es-CL') : '');
const plural = (n: number, one: string, many: string) => `${n.toLocaleString('es-CL')} ${n === 1 ? one : many}`;

type Props = {
    goal: AgendaMonthGoal | null | undefined;
    hasProAccess: boolean;
    loading: boolean;
    /** Vuelve a cargar el resumen del mes después de guardar. */
    onSaved: () => void;
};

/** Meta del mes, dentro de la tarjeta «Este mes»: ingresos (Pro) o citas, con el avance del mes. */
export function MonthGoalCard({ goal, hasProAccess, loading, onSaved }: Props) {
    const [editing, setEditing] = useState(false);
    const [kind, setKind] = useState<AgendaMonthGoalKind>('appointments');
    const [target, setTarget] = useState('');
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');

    if (loading) return null;

    const startEditing = () => {
        const initialKind = goal?.kind === 'revenue' && hasProAccess ? 'revenue' : goal?.kind === 'appointments' ? 'appointments' : hasProAccess ? 'revenue' : 'appointments';
        setKind(initialKind);
        setTarget(goal && goal.kind === initialKind ? String(goal.target) : '');
        setError('');
        setEditing(true);
    };

    const save = async (next: { kind: AgendaMonthGoalKind; target: number } | null) => {
        setSaving(true);
        setError('');
        try {
            const result = await saveAgendaProfile({ monthlyGoal: next });
            if (!result.ok) {
                setError(result.error ?? 'No pudimos guardar la meta.');
                return;
            }
            setEditing(false);
            onSaved();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No pudimos guardar la meta.');
        } finally {
            setSaving(false);
        }
    };

    if (editing) {
        const value = Number(target || 0);
        return (
            <form
                className="grid gap-4 border-t border-(--border) pt-5"
                onSubmit={(event) => {
                    event.preventDefault();
                    if (value < 1) {
                        setError(kind === 'revenue' ? 'Escribe cuánto quieres ganar este mes.' : 'Escribe cuántas citas quieres tener este mes.');
                        return;
                    }
                    void save({ kind, target: value });
                }}
            >
                <p className="font-semibold">Tu meta para este mes</p>
                <div className="flex gap-2" role="group" aria-label="Tipo de meta">
                    {([['revenue', 'Ingresos'], ['appointments', 'Citas']] as const).map(([value, label]) => {
                        const locked = value === 'revenue' && !hasProAccess;
                        return (
                            <button
                                key={value}
                                type="button"
                                aria-pressed={kind === value}
                                disabled={locked || saving}
                                onClick={() => { setKind(value); setTarget(''); setError(''); }}
                                className="simple-chip flex-1 disabled:opacity-50"
                                title={locked ? 'La meta de ingresos es parte de Pro' : undefined}
                            >
                                {locked ? <IconLock size={16} aria-hidden /> : null}
                                {label}
                            </button>
                        );
                    })}
                </div>
                <label className="text-sm text-(--fg-muted)" htmlFor="month-goal-target">
                    {kind === 'revenue' ? 'Cuánto quieres cobrar este mes' : 'Cuántas citas quieres tener este mes'}
                </label>
                <div className="flex items-center gap-2">
                    {kind === 'revenue' ? <span className="font-semibold">$</span> : null}
                    <input
                        id="month-goal-target"
                        inputMode="numeric"
                        autoComplete="off"
                        value={withThousands(target)}
                        onChange={(event) => { setTarget(digits(event.target.value)); setError(''); }}
                        placeholder={kind === 'revenue' ? '1.500.000' : '40'}
                        className="field-input min-w-0 flex-1"
                        disabled={saving}
                        autoFocus
                    />
                    {kind === 'appointments' ? <span className="text-(--fg-muted)">citas</span> : null}
                </div>
                {error ? <p role="alert" className="text-sm text-error">{error}</p> : null}
                <div className="flex flex-wrap items-center gap-2">
                    <button type="submit" disabled={saving} className="simple-chip simple-chip--ink disabled:opacity-60">
                        {saving ? 'Guardando…' : 'Guardar'}
                    </button>
                    <button type="button" disabled={saving} onClick={() => setEditing(false)} className="simple-chip">
                        Cancelar
                    </button>
                    {goal ? (
                        <button type="button" disabled={saving} onClick={() => void save(null)} className="ml-auto text-sm text-(--fg-muted) underline">
                            Quitar meta
                        </button>
                    ) : null}
                </div>
            </form>
        );
    }

    if (!goal) {
        return (
            <button
                type="button"
                onClick={startEditing}
                className="simple-chip w-full"
            >
                <IconTarget size={20} aria-hidden /> Ponte una meta para este mes
            </button>
        );
    }

    const editButton = (
        <button type="button" onClick={startEditing} className="text-sm text-(--fg-muted)">
            Cambiar
        </button>
    );

    if (goal.locked) {
        return (
            <div className="border-t border-(--border) pt-5">
                <div className="flex items-baseline justify-between gap-2">
                    <p className="font-semibold">Meta del mes</p>
                    {editButton}
                </div>
                <p className="mt-1 text-sm text-(--fg-muted)">
                    Tu meta de ingresos ({formatClp(goal.target)}) es parte de Pro. Cámbiala por una meta de citas o{' '}
                    <Link href="/panel/configuracion/plan" className="font-semibold text-(--fg) underline">activa Pro</Link>.
                </p>
            </div>
        );
    }

    const isRevenue = goal.kind === 'revenue';
    const pct = Math.round((goal.current / goal.target) * 100);
    const withScheduled = goal.current + goal.scheduled;
    const scheduledPct = Math.round((withScheduled / goal.target) * 100);
    const reached = goal.current >= goal.target;
    const daysLeft = Math.max(0, goal.daysInMonth - goal.day);
    const format = (n: number) => (isRevenue ? formatClp(n) : plural(n, 'cita', 'citas'));
    const targetLabel = isRevenue ? formatClp(goal.target) : goal.target.toLocaleString('es-CL');

    let hint: string;
    if (reached) hint = '¡Cumpliste tu meta del mes!';
    else if (isRevenue && goal.scheduled > 0) hint = `Con las citas agendadas que faltan llegarías a ${formatClp(withScheduled)} (${scheduledPct} %). Quedan ${plural(daysLeft, 'día', 'días')}.`;
    else hint = `Te faltan ${format(goal.target - goal.current)}. Quedan ${plural(daysLeft, 'día', 'días')}.`;

    return (
        <div className="border-t border-(--border) pt-5">
            <div className="flex items-baseline justify-between gap-2">
                <p className="font-semibold">Meta: {targetLabel}{isRevenue ? '' : ' citas'}</p>
                {editButton}
            </div>
            <progress className="simple-progress mt-3" value={Math.min(goal.current, goal.target)} max={goal.target} aria-label="Avance de la meta del mes" aria-valuetext={`${pct} %`} />
            <p className="mt-2 text-sm text-(--fg-muted)">{hint}</p>
        </div>
    );
}
