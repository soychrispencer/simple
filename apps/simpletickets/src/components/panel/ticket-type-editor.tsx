'use client';

import { useState } from 'react';
import { PanelTextField, PanelAreaField, PanelSelectField, PanelSwitchRow } from '@simple/ui/panel';
import { IconChevronDown, IconPlus, IconTrash } from '@tabler/icons-react';
import type { TicketEventView, TicketPricePhase, TicketTicketTypeInput } from '@simple/types';
import { formatClp } from '@/lib/format';
import { fromLocalInput, newId, toLocalInput } from './fields';

const int = (value: string, min = 0) => Math.max(min, Math.round(Number(value) || 0));

export function TicketTypeEditor({ type, onChange, onRemove, otherEvents, sold }: {
    type: TicketTicketTypeInput; onChange: (patch: Partial<TicketTicketTypeInput>) => void; onRemove: (() => void) | null; otherEvents: TicketEventView[]; sold: number;
}) {
    const [open, setOpen] = useState(false);
    const phases = type.pricePhases ?? [];
    const setPhase = (index: number, patch: Partial<TicketPricePhase>) => onChange({ pricePhases: phases.map((p, i) => (i === index ? { ...p, ...patch } : p)) });
    return (
        <div className="rounded-(--radius-small) bg-(--bg-subtle) p-4 space-y-3 p-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_9rem_7rem]">
                <PanelTextField label="Nombre" value={type.name} placeholder="General, VIP, Mesa" onChange={(name) => onChange({ name })} />
                <PanelTextField label={phases.length ? 'Precio final' : 'Precio'} type="number" min={0} value={type.price} onChange={(v) => onChange({ price: int(v), kind: int(v) === 0 ? 'free' : 'paid' })} hint={type.price === 0 ? 'Gratis' : undefined} />
                <PanelTextField label="Cupos" type="number" min={Math.max(1, sold)} value={type.quantity} onChange={(v) => onChange({ quantity: int(v, 1) })} hint={sold ? `${sold} vendidas` : undefined} />
            </div>
            <div className="flex items-center justify-between gap-3">
                <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="inline-flex items-center gap-1 text-sm font-semibold">
                    <IconChevronDown size={15} className={`transition ${open ? 'rotate-180' : ''}`} />Más opciones
                </button>
                {onRemove ? <button type="button" onClick={onRemove} aria-label={`Quitar ${type.name || 'entrada'}`} className="simple-round simple-round--muted"><IconTrash size={15} /></button> : null}
            </div>
            {open ? (
                <div className="space-y-4 border-t border-(--border) pt-4">
                    <PanelAreaField label="Descripción" rows={2} value={type.description ?? ''} onChange={(description) => onChange({ description })} />
                    <div className="space-y-2">
                        <div className="flex items-center justify-between gap-3">
                            <div><p className="font-semibold">Precios por etapas</p><p className="mt-1 text-sm text-(--fg-muted)">Cada etapa rige hasta su fecha o hasta vender su cantidad. Después aplica la siguiente y, al final, el precio de arriba.</p></div>
                            <button type="button" disabled={phases.length >= 8} className="simple-chip simple-chip--soft shrink-0" onClick={() => onChange({ pricePhases: [...phases, { id: newId(), name: phases.length ? `Etapa ${phases.length + 1}` : 'Preventa', price: Math.round(type.price * 0.7), endsAt: null, maxSold: Math.max(1, Math.round(type.quantity / 4)) * (phases.length + 1) }] })}><IconPlus size={14} />Etapa</button>
                        </div>
                        {phases.map((p, i) => (
                            <div key={p.id} className="grid grid-cols-1 items-end gap-2 rounded-xl border border-(--border) bg-(--surface) p-3 sm:grid-cols-[1fr_7rem_12rem_8rem_auto]">
                                <PanelTextField label="Nombre" value={p.name} onChange={(name) => setPhase(i, { name })} />
                                <PanelTextField label="Precio" type="number" min={0} value={p.price} onChange={(v) => setPhase(i, { price: int(v) })} />
                                <PanelTextField label="Hasta el (opcional)" type="datetime-local" value={toLocalInput(p.endsAt)} onChange={(v) => setPhase(i, { endsAt: fromLocalInput(v) })} />
                                <PanelTextField label="Hasta vender" type="number" min={1} value={p.maxSold ?? ''} onChange={(v) => setPhase(i, { maxSold: v ? int(v, 1) : null })} />
                                <button type="button" aria-label={`Quitar ${p.name}`} className="simple-round simple-round--muted" onClick={() => onChange({ pricePhases: phases.filter((_, x) => x !== i) })}><IconTrash size={15} /></button>
                            </div>
                        ))}
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <PanelTextField label="Mínimo por compra" type="number" min={1} value={type.minPerOrder ?? 1} onChange={(v) => onChange({ minPerOrder: int(v, 1) })} />
                        <PanelTextField label="Máximo por compra" type="number" min={1} max={50} value={type.maxPerOrder ?? 6} onChange={(v) => onChange({ maxPerOrder: int(v, 1) })} />
                        <PanelTextField label="Personas por unidad" type="number" min={1} max={50} value={type.admitsPerUnit ?? 1} onChange={(v) => onChange({ admitsPerUnit: int(v, 1) })} hint={(type.admitsPerUnit ?? 1) > 1 ? `Emite ${type.admitsPerUnit} códigos por ${formatClp(type.price)}` : 'Más de 1 para packs o mesas'} />
                        <PanelTextField label="Venta desde" type="datetime-local" value={toLocalInput(type.salesStartAt)} onChange={(v) => onChange({ salesStartAt: fromLocalInput(v) })} />
                        <PanelTextField label="Venta hasta" type="datetime-local" value={toLocalInput(type.salesEndAt)} onChange={(v) => onChange({ salesEndAt: fromLocalInput(v) })} />
                        <PanelSelectField label="Quién la ve" value={type.visibility ?? 'public'} onChange={(v) => onChange({ visibility: v as TicketTicketTypeInput['visibility'] })} options={[{ value: 'public', label: 'Todos' }, { value: 'code_only', label: 'Con código' }, { value: 'hidden', label: 'Solo taquilla y cortesías' }]} />
                    </div>
                    <div>
                        <PanelSwitchRow title="Precio libre" detail="La persona puede pagar más que el precio. Ese precio pasa a ser el mínimo." checked={type.flexiblePrice ?? false} onChange={(flexiblePrice) => onChange({ flexiblePrice })} />
                        <PanelSwitchRow title="Con aprobación" detail="Primero envían una solicitud y tú decides quién compra." checked={type.requiresApproval ?? false} onChange={(requiresApproval) => onChange({ requiresApproval })} />
                    </div>
                    {otherEvents.length ? (
                        <fieldset>
                            <legend className="font-semibold">Abono para varios eventos</legend>
                            <p className="mt-1 text-sm text-(--fg-muted) mb-2">Marca a qué otros eventos también da acceso.</p>
                            <div className="flex flex-wrap gap-x-5 gap-y-2">
                                {otherEvents.map((e) => (
                                    <label key={e.id} className="simple-check"><input type="checkbox" checked={type.passEventIds?.includes(e.id) ?? false} onChange={(ev) => onChange({ passEventIds: ev.target.checked ? [...(type.passEventIds ?? []), e.id] : (type.passEventIds ?? []).filter((id) => id !== e.id) })} />{e.title}</label>
                                ))}
                            </div>
                        </fieldset>
                    ) : null}
                </div>
            ) : null}
        </div>
    );
}
