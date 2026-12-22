'use client';

import { useState } from 'react';
import { IconClockPlay, IconClockStop, IconCoffee, IconPlayerPlay } from '@tabler/icons-react';
import { PanelButton, usePanelConfirm, useToast } from '@simple/ui/panel';
import { clockLabel, shortElapsedLabel, useNow } from '@/components/orders/use-now';
import { teamApi, type ClockAction, type TeamWeek } from '@/lib/growth-api';
import type { RestoLocation } from '@/lib/resto-api';
import { hoursLabel } from '@/lib/team-week';

const DONE: Record<ClockAction, string> = { in: 'Entrada marcada.', out: 'Salida marcada.', break_start: 'Buen descanso.', break_end: 'De vuelta al turno.' };

/** Marca propia: entrada, pausa y salida. La hora la pone el servidor. */
export function ClockCard({ location, mine, nextShift, onChanged }: { location: RestoLocation; mine: TeamWeek['mine']; nextShift: string | null; onChanged: () => void }) {
    const { toast } = useToast();
    const { confirm } = usePanelConfirm();
    const now = useNow(15_000);
    const [busy, setBusy] = useState(false);
    async function mark(action: ClockAction) {
        if (action === 'out' && !await confirm({ title: '¿Terminar tu turno?', message: 'Se registra tu salida con la hora de ahora.', confirmLabel: 'Marcar salida' })) return;
        setBusy(true);
        const result = await teamApi.clock(location.id, action);
        setBusy(false);
        toast(result.ok ? DONE[action] : result.error.message, result.ok ? 'success' : 'error');
        onChanged();
    }
    const elsewhere = mine && mine.locationId !== location.id ? ` en ${mine.locationName}` : '';
    const worked = mine ? Math.max(0, Math.floor(((mine.onBreakSince ? Date.parse(mine.onBreakSince) : now) - Date.parse(mine.startedAt)) / 60_000) - mine.breakMinutes) : 0;
    return (
        <section className="rp-surface rq-clock" data-on={Boolean(mine)} aria-label="Tu turno">
            <div className="min-w-0 flex-1">
                <p className="text-[13px] font-medium text-fg-secondary">{mine?.onBreakSince ? 'En pausa' : mine ? 'En turno' : 'Tu turno'}{elsewhere}</p>
                <p className="mt-1 font-display text-2xl font-semibold tracking-tight tabular-nums">{mine ? hoursLabel(worked) : nextShift ?? 'Sin marcar'}</p>
                <p className="mt-1 text-[13px] text-fg-muted">
                    {mine ? `Desde las ${clockLabel(mine.startedAt, location.timezone)}${mine.onBreakSince ? ` · pausa de ${shortElapsedLabel(mine.onBreakSince, now)}` : mine.breakMinutes ? ` · ${mine.breakMinutes} min de pausa` : ''}` : nextShift ? 'Es tu próximo turno. Marca al llegar.' : 'Marca al llegar para registrar tus horas.'}
                </p>
            </div>
            <div className="flex flex-wrap gap-2">
                {mine ? (
                    <>
                        <PanelButton variant="secondary" className="h-12 px-5" disabled={busy} onClick={() => void mark(mine.onBreakSince ? 'break_end' : 'break_start')}>{mine.onBreakSince ? <><IconPlayerPlay size={18} stroke={1.8} /> Volver</> : <><IconCoffee size={18} stroke={1.8} /> Pausa</>}</PanelButton>
                        <PanelButton variant="primary" className="h-12 px-6" loading={busy} onClick={() => void mark('out')}><IconClockStop size={18} stroke={1.8} /> Marcar salida</PanelButton>
                    </>
                ) : <PanelButton variant="primary" className="h-12 px-6" loading={busy} onClick={() => void mark('in')}><IconClockPlay size={18} stroke={1.8} /> Marcar entrada</PanelButton>}
            </div>
        </section>
    );
}
