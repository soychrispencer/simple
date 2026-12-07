'use client';

import { useState } from 'react';
import Link from 'next/link';
import { IconCheck, IconLoader2, IconLock, IconPencil, IconTarget } from '@tabler/icons-react';
import { saveAgendaProfile, type AgendaMonthGoal, type AgendaMonthGoalKind } from '@/lib/agenda-api';

/** Monto exacto en pesos (la meta se escribe exacta, sin abreviar a miles). */
const clp = (amount: number) => new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 }).format(amount);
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

/** Meta del mes en Inicio › Tu mes: ingresos (Pro) o citas, con el avance del mes. */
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
                className="mt-4 space-y-3 rounded-xl border border-(--border) p-3"
                onSubmit={(event) => {
                    event.preventDefault();
                    if (value < 1) {
                        setError(kind === 'revenue' ? 'Escribe cuánto quieres ganar este mes.' : 'Escribe cuántas citas quieres tener este mes.');
                        return;
                    }
                    void save({ kind, target: value });
                }}
            >
                <p className="text-sm font-semibold agenda-home-fg">Tu meta para este mes</p>
                <div className="inline-flex rounded-lg border border-(--border) p-0.5 text-xs font-semibold" role="radiogroup" aria-label="Tipo de meta">
                    {([['revenue', 'Ingresos'], ['appointments', 'Citas']] as const).map(([value, label]) => {
                        const locked = value === 'revenue' && !hasProAccess;
                        const active = kind === value;
                        return (
                            <button
                                key={value}
                                type="button"
                                role="radio"
                                aria-checked={active}
                                disabled={locked || saving}
                                onClick={() => { setKind(value); setTarget(''); setError(''); }}
                                className={`inline-flex items-center gap-1 rounded-button px-3 py-1.5 transition-colors disabled:opacity-50 ${active ? 'bg-(--accent) text-(--accent-contrast)' : 'agenda-home-muted hover:bg-(--bg-subtle)'}`}
                                title={locked ? 'La meta de ingresos es parte de Pro' : undefined}
                            >
                                {locked ? <IconLock size={12} aria-hidden /> : null}
                                {label}
                            </button>
                        );
                    })}
                </div>
                <label className="block text-xs font-medium agenda-home-muted" htmlFor="month-goal-target">
                    {kind === 'revenue' ? 'Cuánto quieres cobrar este mes' : 'Cuántas citas quieres tener este mes'}
                </label>
                <div className="flex items-center gap-2">
                    {kind === 'revenue' ? <span className="text-sm font-semibold agenda-home-fg">$</span> : null}
                    <input
                        id="month-goal-target"
                        inputMode="numeric"
                        autoComplete="off"
                        value={withThousands(target)}
                        onChange={(event) => { setTarget(digits(event.target.value)); setError(''); }}
                        placeholder={kind === 'revenue' ? '1.500.000' : '40'}
                        className="field-input max-w-[12rem]"
                        disabled={saving}
                        autoFocus
                    />
                    {kind === 'appointments' ? <span className="text-sm agenda-home-muted">citas</span> : null}
                </div>
                {error ? <p role="alert" className="text-xs text-red-700 dark:text-red-300">{error}</p> : null}
                <div className="flex flex-wrap items-center gap-2">
                    <button type="submit" disabled={saving} className="agenda-panel-btn-accent inline-flex items-center gap-1.5 px-3 disabled:opacity-60 justify-center h-9 rounded-button text-sm font-medium">
                        {saving ? <IconLoader2 size={13} className="animate-spin" aria-hidden /> : <IconCheck size={13} aria-hidden />}
                        Guardar meta
                    </button>
                    <button type="button" disabled={saving} onClick={() => setEditing(false)} className="inline-flex items-center border border-(--border) px-3 agenda-home-fg hover:bg-(--bg-subtle) agenda-panel-btn-outline justify-center h-9 rounded-button text-sm font-medium">
                        Cancelar
                    </button>
                    {goal ? (
                        <button type="button" disabled={saving} onClick={() => void save(null)} className="ml-auto text-xs font-semibold agenda-home-muted underline">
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
                className="mt-4 flex w-full items-center gap-2 rounded-xl border border-dashed border-(--border) px-3 py-2.5 text-left text-sm font-semibold agenda-home-accent hover:bg-(--bg-subtle)"
            >
                <IconTarget size={16} aria-hidden /> Ponte una meta para este mes
            </button>
        );
    }

    const editButton = (
        <button type="button" onClick={startEditing} className="inline-flex items-center gap-1 text-xs font-semibold agenda-home-accent">
            <IconPencil size={13} aria-hidden /> Cambiar
        </button>
    );

    if (goal.locked) {
        return (
            <div className="mt-4 rounded-xl border border-(--border) px-3 py-2.5 text-sm">
                <div className="flex items-center justify-between gap-2">
                    <p className="flex items-center gap-1.5 font-semibold agenda-home-fg"><IconTarget size={16} aria-hidden /> Meta del mes</p>
                    {editButton}
                </div>
                <p className="mt-1 text-xs agenda-home-muted">
                    Tu meta de ingresos ({clp(goal.target)}) es parte de Pro. Cámbiala por una meta de citas o{' '}
                    <Link href="/panel/configuracion/plan" className="font-semibold agenda-home-accent">activa Pro</Link>.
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
    const format = (n: number) => (isRevenue ? clp(n) : plural(n, 'cita', 'citas'));
    const targetLabel = isRevenue ? clp(goal.target) : goal.target.toLocaleString('es-CL');

    let hint: string;
    if (reached) hint = '¡Cumpliste tu meta del mes!';
    else if (isRevenue && goal.scheduled > 0) hint = `Con las citas agendadas que faltan llegarías a ${clp(withScheduled)} (${scheduledPct} %). Quedan ${plural(daysLeft, 'día', 'días')}.`;
    else hint = `Te faltan ${format(goal.target - goal.current)}. Quedan ${plural(daysLeft, 'día', 'días')}.`;

    return (
        <div className="mt-4 rounded-xl border border-(--border) px-3 py-3">
            <div className="flex items-center justify-between gap-2">
                <p className="flex items-center gap-1.5 text-sm font-semibold agenda-home-fg">
                    <IconTarget size={16} aria-hidden /> Meta del mes: {isRevenue ? 'ingresos' : 'citas'}
                </p>
                {editButton}
            </div>
            <p className="mt-1 text-sm agenda-home-fg">
                <strong>{isRevenue ? clp(goal.current) : goal.current.toLocaleString('es-CL')}</strong> de {targetLabel}
                <span className="agenda-home-muted"> · {pct} %</span>
            </p>
            <div
                className="agenda-home-progress-track relative mt-2 h-2 overflow-hidden rounded-full"
                role="progressbar"
                aria-label="Avance de la meta del mes"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.min(100, pct)}
            >
                {isRevenue && goal.scheduled > 0 ? (
                    <span className="agenda-home-progress-fill absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.min(100, scheduledPct)}%`, opacity: 0.35 }} />
                ) : null}
                <span className="agenda-home-progress-fill absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.min(100, pct)}%` }} />
            </div>
            <p className="mt-2 text-xs agenda-home-muted">{hint}</p>
        </div>
    );
}
