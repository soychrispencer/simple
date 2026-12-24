'use client';

import { useState } from 'react';
import { IconPlus, IconTrash } from '@tabler/icons-react';
import type { TicketEventView } from '@simple/types';
import { PanelButton, PanelCard, useToast, PanelTextField, PanelSelectField } from '@simple/ui/panel';
import { saveOrganizerSeatMap } from '@/lib/tickets-api';
import { Empty, messageOf, newId } from '../fields';

const COLORS = ['#0E7490', '#B45309', '#4D7C0F', '#9F1239', '#4338CA', '#0F766E'];
const clamp = (value: string, max: number) => Math.min(max, Math.max(1, Math.round(Number(value) || 1)));

export function EventSeatMap({ event, onSaved }: { event: TicketEventView; onSaved: (event: TicketEventView) => void }) {
    const { toast } = useToast();
    const [stageLabel, setStageLabel] = useState(event.seatMap?.stageLabel || 'Escenario');
    const [sections, setSections] = useState(() => (event.seatMap?.sections ?? []).map((s) => ({ ...s, ticketTypeId: s.ticketTypeId ?? '' })));
    const [busy, setBusy] = useState(false);
    const set = (index: number, patch: Partial<(typeof sections)[number]>) => setSections((prev) => prev.map((s, i) => (i === index ? { ...s, ...patch } : s)));
    const count = sections.reduce((sum, s) => sum + s.rows * s.cols, 0);

    async function save() {
        setBusy(true);
        try {
            const seatMap = await saveOrganizerSeatMap(event.id, { name: event.seatMap?.name || 'Mapa principal', stageLabel: stageLabel.trim() || 'Escenario', sections: sections.map((s) => ({ ...s, ticketTypeId: s.ticketTypeId || null })) });
            onSaved({ ...event, seatMap });
            toast(`Mapa guardado con ${seatMap.seats.length} butacas`, 'success');
        } catch (err) {
            toast(messageOf(err), 'error');
        } finally {
            setBusy(false);
        }
    }

    return (
        <PanelCard className="space-y-4">
            <div className="flex items-center justify-between gap-3"><div><h2 className="text-xl font-semibold tracking-tight">Butacas y mesas numeradas</h2><p className="mt-1 text-sm text-(--fg-muted)">Cada sector tiene filas y puestos. Quien compra elige el suyo en el mapa.</p></div>
                <PanelButton size="sm" onClick={() => setSections((prev) => [...prev, { id: newId(), name: prev.length ? `Sector ${prev.length + 1}` : 'Platea', color: COLORS[prev.length % COLORS.length]!, rows: 4, cols: 8, ticketTypeId: event.ticketTypes[0]?.id ?? '' }])}><IconPlus size={14} />Sector</PanelButton></div>
            {!sections.length ? <Empty>Este evento vende entrada general, sin puestos asignados.</Empty> : (
                <>
                    <PanelTextField label="Qué hay al frente" value={stageLabel} onChange={setStageLabel} className="max-w-xs" />
                    {sections.map((s, i) => (
                        <div key={s.id} className="rounded-(--radius-small) bg-(--bg-subtle) p-4 grid grid-cols-1 items-end gap-3 sm:grid-cols-[1.3fr_5rem_5rem_1.4fr_3.5rem_auto]">
                            <PanelTextField label="Sector" value={s.name} onChange={(name) => set(i, { name })} />
                            <PanelTextField label="Filas" type="number" min={1} max={40} value={s.rows} onChange={(v) => set(i, { rows: clamp(v, 40) })} />
                            <PanelTextField label="Por fila" type="number" min={1} max={50} value={s.cols} onChange={(v) => set(i, { cols: clamp(v, 50) })} />
                            <PanelSelectField label="Entrada" value={s.ticketTypeId} onChange={(ticketTypeId) => set(i, { ticketTypeId })} options={[{ value: '', label: 'Cualquiera' }, ...event.ticketTypes.map((t) => ({ value: t.id, label: t.name }))]} />
                            <PanelTextField label="Color" type="color" value={s.color} onChange={(color) => set(i, { color })} className="[&_input]:p-1" />
                            <button type="button" aria-label={`Quitar ${s.name}`} className="simple-round simple-round--muted" onClick={() => setSections((prev) => prev.filter((_, x) => x !== i))}><IconTrash size={15} /></button>
                        </div>
                    ))}
                    <div className="flex items-center justify-between gap-3"><p className="mt-1 text-sm text-(--fg-muted)">{count} puestos en total</p><PanelButton variant="accent" size="sm" disabled={busy} onClick={() => void save()}>{busy ? 'Guardando…' : 'Guardar mapa'}</PanelButton></div>
                </>
            )}
        </PanelCard>
    );
}
