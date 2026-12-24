'use client';

import { useCallback, useEffect, useState } from 'react';
import { IconCopy, IconPlayerPause, IconPlayerPlay, IconPlus, IconTrash } from '@tabler/icons-react';
import { SimpleLoading, SimpleMenu, SimpleTabs } from '@simple/ui/layout';
import { PanelSelectField, PanelTextField, usePanelConfirm, useToast } from '@simple/ui/panel';
import type {
    TicketCouponDiscountType,
    TicketCouponView,
    TicketEventView,
    TicketPromoterCommissionType,
    TicketPromoterView,
} from '@simple/types';
import {
    createOrganizerCoupon,
    createOrganizerPromoter,
    deleteOrganizerCoupon,
    deleteOrganizerPromoter,
    fetchOrganizerCoupons,
    fetchOrganizerEvents,
    fetchOrganizerPromoters,
    updateOrganizerCoupon,
    updateOrganizerPromoter,
} from '@/lib/tickets-api';
import { formatClp, formatShortDate, plural } from '@/lib/format';

export default function OrganizerPromotionsPage() {
    const { toast } = useToast();
    const { confirm } = usePanelConfirm();
    const [tab, setTab] = useState<'coupons' | 'promoters'>('coupons');
    const [coupons, setCoupons] = useState<TicketCouponView[]>([]);
    const [promoters, setPromoters] = useState<TicketPromoterView[]>([]);
    const [events, setEvents] = useState<TicketEventView[]>([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [creating, setCreating] = useState(false);

    // Coupon Form state
    const [code, setCode] = useState('');
    const [description, setDescription] = useState('');
    const [eventId, setEventId] = useState('');
    const [discountType, setDiscountType] = useState<TicketCouponDiscountType>('percent');
    const [discountValue, setDiscountValue] = useState('15');
    const [maxUses, setMaxUses] = useState('');
    const [minOrderAmount, setMinOrderAmount] = useState('0');
    const [endsAt, setEndsAt] = useState('');
    const [selectedTypeIds, setSelectedTypeIds] = useState<string[]>([]);

    // Promoter Form state
    const [promoterEventId, setPromoterEventId] = useState('');
    const [promoterName, setPromoterName] = useState('');
    const [promoterEmail, setPromoterEmail] = useState('');
    const [promoterCode, setPromoterCode] = useState('');
    const [commissionType, setCommissionType] = useState<TicketPromoterCommissionType | 'none'>('percent');
    const [commissionValue, setCommissionValue] = useState('10');

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const [couponList, promoterList, eventList] = await Promise.all([
                fetchOrganizerCoupons(),
                fetchOrganizerPromoters(),
                fetchOrganizerEvents(),
            ]);
            setCoupons(couponList);
            setPromoters(promoterList);
            setEvents(eventList);
            if (eventList[0]) {
                setPromoterEventId((prev) => prev || eventList[0]!.id);
            }
        } catch (err) {
            toast(err instanceof Error ? err.message : 'Error cargando promociones', 'error');
        } finally {
            setLoading(false);
        }
    }, [toast]);

    useEffect(() => {
        void load();
    }, [load]);

    const selectedEvent = events.find((e) => e.id === eventId) ?? null;

    async function handleCreate(e: React.FormEvent) {
        e.preventDefault();
        if (!code.trim()) {
            toast('Ingresa un código para el cupón.', 'error');
            return;
        }
        setSaving(true);
        try {
            await createOrganizerCoupon({
                code: code.trim().toUpperCase(),
                description: description.trim() || null,
                eventId: eventId || null,
                discountType,
                discountValue: Math.max(1, Number(discountValue) || 0),
                maxUses: maxUses.trim() ? Math.max(1, Number(maxUses)) : null,
                minOrderAmount: Math.max(0, Number(minOrderAmount) || 0),
                applicableTicketTypeIds: selectedTypeIds,
                endsAt: endsAt ? new Date(endsAt).toISOString() : null,
                isActive: true,
            });
            setCode('');
            setDescription('');
            setMaxUses('');
            setSelectedTypeIds([]);
            setCreating(false);
            toast('Código creado', 'success');
            await load();
        } catch (err) {
            toast(err instanceof Error ? err.message : 'No pudimos crear el cupón', 'error');
        } finally {
            setSaving(false);
        }
    }

    async function handleToggle(c: TicketCouponView) {
        try {
            const updated = await updateOrganizerCoupon(c.id, { isActive: !c.isActive });
            setCoupons((prev) => prev.map((item) => (item.id === c.id ? updated : item)));
            toast(updated.isActive ? 'Código activado' : 'Código en pausa', 'success');
        } catch (err) {
            toast(err instanceof Error ? err.message : 'No se pudo actualizar el cupón', 'error');
        }
    }

    async function handleDelete(c: TicketCouponView) {
        const ok = await confirm({
            title: `Eliminar ${c.code}`,
            message: c.usedCount > 0
                ? 'Ya se usó en compras, así que queda desactivado y se conserva el historial.'
                : 'Dejará de existir. No se puede deshacer.',
            confirmLabel: c.usedCount > 0 ? 'Desactivar' : 'Eliminar',
            tone: 'danger',
        });
        if (!ok) return;
        try {
            await deleteOrganizerCoupon(c.id);
            toast('Listo', 'success');
            await load();
        } catch (err) {
            toast(err instanceof Error ? err.message : 'No se pudo eliminar', 'error');
        }
    }

    function copyInviteLink(coupon: TicketCouponView) {
        const ev = coupon.eventId ? events.find((e) => e.id === coupon.eventId) : null;
        if (!ev) return;
        const origin = typeof window !== 'undefined' ? window.location.origin : '';
        const url = `${origin}/evento/${encodeURIComponent(ev.slug)}?code=${encodeURIComponent(coupon.code)}`;
        void navigator.clipboard?.writeText(url);
        toast(`Enlace con código ${coupon.code} copiado`, 'success');
    }

    async function handleCreatePromoter(e: React.FormEvent) {
        e.preventDefault();
        if (!promoterEventId || !promoterName.trim() || !promoterCode.trim()) return;
        setSaving(true);
        try {
            await createOrganizerPromoter({
                eventId: promoterEventId,
                name: promoterName.trim(),
                email: promoterEmail.trim() || null,
                code: promoterCode.trim().toUpperCase(),
                commissionType: commissionType === 'none' ? null : commissionType,
                commissionValue: commissionType === 'none' ? 0 : Math.max(0, Number(commissionValue) || 0),
                isActive: true,
            });
            setPromoterName('');
            setPromoterEmail('');
            setPromoterCode('');
            setCreating(false);
            toast('Promotor creado. Copia su enlace desde el menú', 'success');
            await load();
        } catch (err) {
            toast(err instanceof Error ? err.message : 'No pudimos crear el promotor', 'error');
        } finally {
            setSaving(false);
        }
    }

    async function handleTogglePromoter(p: TicketPromoterView) {
        try {
            const updated = await updateOrganizerPromoter(p.id, { isActive: !p.isActive });
            setPromoters((prev) => prev.map((item) => (item.id === p.id ? updated : item)));
            toast(updated.isActive ? 'Promotor activado' : 'Promotor pausado', 'success');
        } catch (err) {
            toast(err instanceof Error ? err.message : 'No se pudo actualizar', 'error');
        }
    }

    async function handleDeletePromoter(p: TicketPromoterView) {
        const ok = await confirm({
            title: `Eliminar a ${p.name}`,
            message: 'Su enlace dejará de sumarle ventas.',
            confirmLabel: 'Eliminar',
            tone: 'danger',
        });
        if (!ok) return;
        try {
            await deleteOrganizerPromoter(p.id);
            toast('Promotor eliminado', 'success');
            await load();
        } catch (err) {
            toast(err instanceof Error ? err.message : 'No se pudo eliminar', 'error');
        }
    }

    function copyPromoterLink(p: TicketPromoterView) {
        const origin = typeof window !== 'undefined' ? window.location.origin : '';
        const url = `${origin}/evento/${encodeURIComponent(p.eventSlug)}?ref=${encodeURIComponent(p.code)}`;
        void navigator.clipboard?.writeText(url);
        toast(`Enlace de ${p.name} copiado`, 'success');
    }

    const eventOptions = events.map((ev) => ({ value: ev.id, label: ev.title }));
    return (
        <div className="simple-enter grid grid-cols-[minmax(0,1fr)] gap-5">
            <header className="flex items-center justify-between gap-3">
                <h1 className="type-page-title">Promociones</h1>
                {!creating ? <button type="button" className="simple-chip simple-chip--ink" disabled={tab === 'promoters' && !events.length} onClick={() => setCreating(true)}><IconPlus size={18} aria-hidden /><span className="max-sm:sr-only">Crear</span></button> : null}
            </header>
            <SimpleTabs label="Promociones" value={tab} onChange={(next) => { setTab(next); setCreating(false); }} items={[{ id: 'coupons', label: 'Códigos', count: coupons.length }, { id: 'promoters', label: 'Promotores', count: promoters.length }]} />

            {creating && tab === 'promoters' ? (
                <form onSubmit={handleCreatePromoter} className="simple-card grid gap-5 p-6">
                    <div>
                        <h2 className="text-xl font-semibold tracking-tight">Nuevo promotor</h2>
                        <p className="mt-1 text-(--fg-muted)">Recibe un enlace propio y verás cuánto vende cada persona.</p>
                    </div>
                    <div className="grid gap-4 sm:grid-cols-2">
                        <PanelSelectField label="Evento" required value={promoterEventId} onChange={setPromoterEventId} options={eventOptions} />
                        <PanelTextField label="Nombre" required value={promoterName} onChange={setPromoterName} placeholder="Diego" />
                        <PanelTextField label="Código de su enlace" required inputClassName="uppercase" value={promoterCode} onChange={(v) => setPromoterCode(v.toUpperCase())} placeholder="DIEGO" />
                        <PanelTextField label="Correo (opcional)" type="email" value={promoterEmail} onChange={setPromoterEmail} />
                        <PanelSelectField label="Comisión acordada" hint="Solo se calcula. El pago lo haces tú." value={commissionType} onChange={(v) => setCommissionType(v as TicketPromoterCommissionType | 'none')} options={[{ value: 'percent', label: 'Porcentaje de lo que vende' }, { value: 'fixed', label: 'Monto por entrada' }, { value: 'none', label: 'Sin comisión' }]} />
                        {commissionType !== 'none' ? <PanelTextField label={commissionType === 'percent' ? 'Porcentaje' : 'Pesos por entrada'} type="number" min={0} value={commissionValue} onChange={setCommissionValue} /> : null}
                    </div>
                    <FormActions busy={saving} label="Crear promotor" onCancel={() => setCreating(false)} />
                </form>
            ) : null}
            {creating && tab === 'coupons' ? (
                <form onSubmit={handleCreate} className="simple-card grid gap-5 p-6">
                    <h2 className="text-xl font-semibold tracking-tight">Nuevo código</h2>
                    <div className="grid gap-4 sm:grid-cols-2">
                        <PanelTextField label="Código" required inputClassName="uppercase" value={code} onChange={(v) => setCode(v.toUpperCase())} placeholder="AMIGOS20" />
                        <PanelSelectField label="Evento" value={eventId} onChange={(v) => { setEventId(v); setSelectedTypeIds([]); }} options={[{ value: '', label: 'Todos mis eventos' }, ...eventOptions]} />
                        <PanelSelectField label="Descuento" value={discountType} onChange={(v) => setDiscountType(v as TicketCouponDiscountType)} options={[{ value: 'percent', label: 'Porcentaje' }, { value: 'fixed', label: 'Monto en pesos' }]} />
                        <PanelTextField label={discountType === 'percent' ? 'Porcentaje' : 'Pesos'} type="number" min={1} max={discountType === 'percent' ? 100 : undefined} required value={discountValue} onChange={setDiscountValue} />
                        <PanelTextField label="Cuántas veces se puede usar" type="number" min={1} value={maxUses} onChange={setMaxUses} placeholder="Sin límite" />
                        <PanelTextField label="Compra mínima" type="number" min={0} value={minOrderAmount} onChange={setMinOrderAmount} />
                        <PanelTextField label="Vence (opcional)" type="datetime-local" value={endsAt} onChange={setEndsAt} />
                        <PanelTextField label="Nota para ti (opcional)" value={description} onChange={setDescription} placeholder="Prensa, preventa" />
                    </div>
                    {selectedEvent?.ticketTypes.length ? (
                        <fieldset>
                            <legend className="text-sm text-(--fg-muted)">Solo con estas entradas. Si no marcas ninguna, sirve con todas.</legend>
                            <div className="mt-1 flex flex-wrap gap-x-6">
                                {selectedEvent.ticketTypes.map((type) => (
                                    <label key={type.id} className="simple-check"><input type="checkbox" checked={selectedTypeIds.includes(type.id)} onChange={(e) => setSelectedTypeIds((prev) => (e.target.checked ? [...prev, type.id] : prev.filter((id) => id !== type.id)))} />{type.name}</label>
                                ))}
                            </div>
                        </fieldset>
                    ) : null}
                    <FormActions busy={saving} label="Crear código" onCancel={() => setCreating(false)} />
                </form>
            ) : null}

            {loading && !coupons.length && !promoters.length ? <SimpleLoading label="Cargando promociones" /> : tab === 'coupons' ? (
                coupons.length === 0 ? (creating ? null : <EmptyCard title="Aún no tienes códigos" detail="Sirven para una preventa, invitar a la prensa o premiar a quienes ya fueron." />) : (
                    <ul className="simple-card px-5 py-2">
                        {coupons.map((coupon) => (
                            <li key={coupon.id} className="simple-row">
                                <div className="min-w-0 flex-1">
                                    <p className="simple-row__title">{coupon.code}</p>
                                    <p className="text-sm text-(--fg-muted)">{coupon.discountType === 'percent' ? `${coupon.discountValue}%` : formatClp(coupon.discountValue)} de descuento{coupon.minOrderAmount > 0 ? ` desde ${formatClp(coupon.minOrderAmount)}` : ''}, {coupon.eventTitle ?? 'todos los eventos'}</p>
                                    <p className="text-sm text-(--fg-muted)">{coupon.maxUses ? `${coupon.usedCount} de ${coupon.maxUses} usos` : plural(coupon.usedCount, 'uso')}{coupon.endsAt ? `, vence ${formatShortDate(coupon.endsAt)}` : ''}</p>
                                </div>
                                {coupon.isActive ? null : <span className="simple-tag">En pausa</span>}
                                <SimpleMenu label={`Opciones de ${coupon.code}`} items={[
                                    Boolean(coupon.eventId) && { label: 'Copiar enlace', icon: <IconCopy size={20} />, onSelect: () => copyInviteLink(coupon) },
                                    { label: coupon.isActive ? 'Pausar' : 'Activar', icon: coupon.isActive ? <IconPlayerPause size={20} /> : <IconPlayerPlay size={20} />, onSelect: () => void handleToggle(coupon) },
                                    { label: 'Eliminar', icon: <IconTrash size={20} />, separated: true, onSelect: () => void handleDelete(coupon) },
                                ]} />
                            </li>
                        ))}
                    </ul>
                )
            ) : promoters.length === 0 ? (creating ? null : <EmptyCard title="Aún no tienes promotores" detail={events.length ? 'Cada uno recibe su enlace y tú ves cuánto vende.' : 'Primero crea un evento.'} />) : (
                <ul className="simple-card px-5 py-2">
                    {promoters.map((p) => (
                        <li key={p.id} className="simple-row">
                            <div className="min-w-0 flex-1">
                                <p className="simple-row__title">{p.name}</p>
                                <p className="simple-row__detail">{p.eventTitle}</p>
                                <p className="text-sm text-(--fg-muted)">{plural(p.ticketsSold, 'entrada')}, {formatClp(p.revenueGenerated)}{p.estimatedCommission ? `. Comisión ${formatClp(p.estimatedCommission)}` : ''}</p>
                            </div>
                            {p.isActive ? null : <span className="simple-tag">En pausa</span>}
                            <SimpleMenu label={`Opciones de ${p.name}`} items={[
                                { label: 'Copiar enlace', icon: <IconCopy size={20} />, onSelect: () => copyPromoterLink(p) },
                                { label: p.isActive ? 'Pausar' : 'Activar', icon: p.isActive ? <IconPlayerPause size={20} /> : <IconPlayerPlay size={20} />, onSelect: () => void handleTogglePromoter(p) },
                                { label: 'Eliminar', icon: <IconTrash size={20} />, separated: true, onSelect: () => void handleDeletePromoter(p) },
                            ]} />
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}

function FormActions({ busy, label, onCancel }: { busy: boolean; label: string; onCancel: () => void }) {
    return <div className="flex flex-wrap gap-2"><button type="submit" className="simple-chip simple-chip--ink" disabled={busy}>{busy ? 'Guardando' : label}</button><button type="button" className="simple-chip simple-chip--soft" onClick={onCancel}>Cancelar</button></div>;
}

function EmptyCard({ title, detail }: { title: string; detail: string }) {
    return <div className="simple-card p-6"><p className="text-xl font-semibold tracking-tight">{title}</p><p className="mt-1 text-(--fg-muted)">{detail}</p></div>;
}
