'use client';

import { useCallback, useEffect, useState } from 'react';
import { IconPlus } from '@tabler/icons-react';
import type { TicketAddonInput, TicketAddonView, TicketEventView } from '@simple/types';
import { PanelButton, PanelCard, usePanelConfirm, useToast, PanelTextField, PanelAreaField, PanelSwitchRow } from '@simple/ui/panel';
import { formatClp } from '@/lib/format';
import { fetchAddons, removeAddon, saveAddon } from '@/lib/tickets-panel-api';
import { Empty, messageOf } from '../fields';

const BLANK: TicketAddonInput = { name: '', description: '', price: 5000, stock: null, maxPerOrder: 10, ticketTypeIds: [], isActive: true };

export function EventAddons({ event }: { event: TicketEventView }) {
    const { toast } = useToast();
    const { confirm } = usePanelConfirm();
    const [addons, setAddons] = useState<TicketAddonView[] | null>(null);
    const [editing, setEditing] = useState<{ id?: string; data: TicketAddonInput } | null>(null);
    const [busy, setBusy] = useState(false);
    const load = useCallback(() => fetchAddons(event.id).then(setAddons).catch((err) => { setAddons([]); toast(messageOf(err), 'error'); }), [event.id, toast]);
    useEffect(() => { void load(); }, [load]);
    const set = (patch: Partial<TicketAddonInput>) => setEditing((prev) => (prev ? { ...prev, data: { ...prev.data, ...patch } } : prev));

    async function save(e: React.FormEvent) {
        e.preventDefault();
        if (!editing) return;
        setBusy(true);
        try {
            await saveAddon(event.id, editing.data, editing.id);
            setEditing(null);
            await load();
            toast('Adicional guardado', 'success');
        } catch (err) {
            toast(messageOf(err), 'error');
        } finally {
            setBusy(false);
        }
    }
    async function remove(addon: TicketAddonView) {
        if (!await confirm({ title: `Quitar ${addon.name}`, message: addon.sold ? 'Ya tiene ventas: dejará de ofrecerse, pero quienes lo compraron lo conservan.' : 'Dejará de ofrecerse en este evento.', confirmLabel: 'Quitar', tone: 'danger' })) return;
        await removeAddon(event.id, addon.id).then(load).catch((err) => toast(messageOf(err), 'error'));
    }

    return (
        <PanelCard className="space-y-4">
            <div className="flex items-center justify-between gap-3"><div><h2 className="text-xl font-semibold tracking-tight">Adicionales</h2><p className="mt-1 text-sm text-(--fg-muted)">Estacionamiento, poleras, bebidas. Se ofrecen al comprar y también después, y se entregan escaneando la entrada.</p></div>
                <PanelButton variant="secondary" size="sm" onClick={() => setEditing({ data: BLANK })}><IconPlus size={14} />Agregar</PanelButton></div>
            {editing ? (
                <form onSubmit={save} className="rounded-(--radius-small) bg-(--bg-subtle) p-4 space-y-3">
                    <PanelTextField label="Nombre" required minLength={2} value={editing.data.name} onChange={(name) => set({ name })} />
                    <PanelAreaField label="Descripción" rows={2} value={editing.data.description ?? ''} onChange={(description) => set({ description })} />
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <PanelTextField label="Precio" type="number" min={0} value={editing.data.price} onChange={(v) => set({ price: Math.max(0, Math.round(Number(v) || 0)) })} />
                        <PanelTextField label="Unidades (opcional)" type="number" min={0} value={editing.data.stock ?? ''} placeholder="Sin límite" onChange={(v) => set({ stock: v ? Math.round(Number(v)) : null })} />
                        <PanelTextField label="Máximo por compra" type="number" min={1} max={100} value={editing.data.maxPerOrder ?? 10} onChange={(v) => set({ maxPerOrder: Math.max(1, Math.round(Number(v) || 1)) })} />
                    </div>
                    <fieldset><legend className="mb-1.5 block text-sm text-(--fg-muted)">Solo con estas entradas (vacío: con todas)</legend><div className="flex flex-wrap gap-x-5 gap-y-2">
                        {event.ticketTypes.map((t) => <label key={t.id} className="simple-check"><input type="checkbox" checked={editing.data.ticketTypeIds?.includes(t.id) ?? false} onChange={(e) => set({ ticketTypeIds: e.target.checked ? [...(editing.data.ticketTypeIds ?? []), t.id] : (editing.data.ticketTypeIds ?? []).filter((id) => id !== t.id) })} />{t.name}</label>)}
                    </div></fieldset>
                    <PanelSwitchRow title="A la venta" checked={editing.data.isActive ?? true} onChange={(isActive) => set({ isActive })} />
                    <div className="flex gap-2"><PanelButton type="submit" variant="accent" size="sm" disabled={busy}>Guardar</PanelButton><PanelButton size="sm" onClick={() => setEditing(null)}>Cancelar</PanelButton></div>
                </form>
            ) : null}
            {!addons ? <p className="text-sm text-(--fg-muted)">Cargando…</p> : !addons.length ? (editing ? null : <Empty>Todavía no ofreces adicionales.</Empty>) : (
                <ul className="divide-y divide-(--border)">
                    {addons.map((a) => (
                        <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                            <div><p className="font-semibold">{a.name}, {a.price ? formatClp(a.price) : 'Gratis'}</p><p className="mt-1 text-sm text-(--fg-muted)">{a.sold} vendidos{a.stock != null ? ` de ${a.stock}` : ''}{a.isActive ? '' : ', Pausado'}</p></div>
                            <div className="flex gap-2"><button type="button" className="simple-chip simple-chip--soft" onClick={() => setEditing({ id: a.id, data: { name: a.name, description: a.description, price: a.price, stock: a.stock, maxPerOrder: a.maxPerOrder, ticketTypeIds: a.ticketTypeIds, sortOrder: a.sortOrder, isActive: a.isActive } })}>Editar</button><button type="button" className="simple-chip simple-chip--soft" onClick={() => void remove(a)}>Quitar</button></div>
                        </li>
                    ))}
                </ul>
            )}
        </PanelCard>
    );
}
