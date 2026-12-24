'use client';

import { useCallback, useEffect, useState } from 'react';
import { IconCopy, IconPlus, IconTag, IconTrash, IconUsers } from '@tabler/icons-react';
import type {
    TicketCouponDiscountType,
    TicketCouponView,
    TicketEventView,
    TicketPromoterCommissionType,
    TicketPromoterView,
} from '@simple/types';
import { PanelButton, PanelCard, PanelPageHeader, usePanelConfirm, useToast } from '@simple/ui/panel';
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
import { formatClp, formatShortDate } from '@/lib/format';

export default function OrganizerPromotionsPage() {
    const { toast } = useToast();
    const { confirm } = usePanelConfirm();
    const [tab, setTab] = useState<'coupons' | 'promoters'>('coupons');
    const [coupons, setCoupons] = useState<TicketCouponView[]>([]);
    const [promoters, setPromoters] = useState<TicketPromoterView[]>([]);
    const [events, setEvents] = useState<TicketEventView[]>([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);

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
            toast('Cupón creado correctamente', 'success');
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
            toast(updated.isActive ? 'Cupón activado' : 'Cupón pausado', 'success');
        } catch (err) {
            toast(err instanceof Error ? err.message : 'No se pudo actualizar el cupón', 'error');
        }
    }

    async function handleDelete(c: TicketCouponView) {
        const ok = await confirm({
            title: `Eliminar cupón ${c.code}`,
            message: c.usedCount > 0
                ? 'Este cupón ya fue utilizado en compras; se desactivará para preservar el historial contable.'
                : 'Se eliminará este cupón de forma permanente.',
            confirmLabel: c.usedCount > 0 ? 'Desactivar' : 'Eliminar',
            tone: 'danger',
        });
        if (!ok) return;
        try {
            await deleteOrganizerCoupon(c.id);
            toast('Promoción actualizada', 'success');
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
            toast('Promotor y enlace de atribución creados', 'success');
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
            title: `Eliminar promotor ${p.name}`,
            message: 'Su link de atribución dejará de registrar nuevas ventas asociadas.',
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
        toast(`Link de atribución ?ref=${p.code} copiado`, 'success');
    }

    return (
        <div className="space-y-6">
            <PanelPageHeader
                title="Promociones, códigos y promotores"
                description="Crea cupones porcentuales o fijos, cortesías y enlaces de atribución para promotores."
            />

            <div className="flex gap-2">
                <button
                    type="button"
                    onClick={() => setTab('coupons')}
                    className={`rounded-xl border px-4 py-2 text-xs font-semibold transition ${
                        tab === 'coupons'
                            ? 'border-(--accent) bg-(--accent-soft) text-(--accent)'
                            : 'border-(--border) bg-(--surface) text-(--fg-secondary)'
                    }`}
                >
                    Cupones ({coupons.length})
                </button>
                <button
                    type="button"
                    onClick={() => setTab('promoters')}
                    className={`rounded-xl border px-4 py-2 text-xs font-semibold transition ${
                        tab === 'promoters'
                            ? 'border-(--accent) bg-(--accent-soft) text-(--accent)'
                            : 'border-(--border) bg-(--surface) text-(--fg-secondary)'
                    }`}
                >
                    Promotores y enlaces ({promoters.length})
                </button>
            </div>

            {tab === 'promoters' ? (
                <>
                    <PanelCard className="p-5">
                        <form onSubmit={handleCreatePromoter} className="space-y-4">
                            <div className="flex items-center gap-2 text-sm font-semibold text-(--fg)">
                                <IconUsers size={16} className="text-(--accent)" />
                                <span>Nuevo promotor / enlace de venta</span>
                            </div>
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                                <div>
                                    <label htmlFor="tickets-promociones-evento" className="mb-1 block text-xs font-medium text-(--fg-secondary)">Evento *</label>
                                    <select id="tickets-promociones-evento"
                                        required
                                        value={promoterEventId}
                                        onChange={(e) => setPromoterEventId(e.target.value)}
                                        className="form-input h-10 w-full rounded-button border border-(--border) bg-(--surface) px-3 text-sm"
                                    >
                                        {events.map((ev) => (
                                            <option key={ev.id} value={ev.id}>{ev.title}</option>
                                        ))}
                                    </select>
                                </div>
                                <div>
                                    <label htmlFor="tickets-promociones-nombre-del-promotor" className="mb-1 block text-xs font-medium text-(--fg-secondary)">Nombre del promotor *</label>
                                    <input id="tickets-promociones-nombre-del-promotor"
                                        type="text"
                                        required
                                        value={promoterName}
                                        onChange={(e) => setPromoterName(e.target.value)}
                                        placeholder="Diego RRPP"
                                        className="form-input h-10 w-full rounded-button border border-(--border) bg-(--bg-subtle) px-3 text-sm"
                                    />
                                </div>
                                <div>
                                    <label htmlFor="tickets-promociones-codigo-enlace-ref" className="mb-1 block text-xs font-medium text-(--fg-secondary)">Código enlace (?ref=) *</label>
                                    <input id="tickets-promociones-codigo-enlace-ref"
                                        type="text"
                                        required
                                        value={promoterCode}
                                        onChange={(e) => setPromoterCode(e.target.value.toUpperCase())}
                                        placeholder="DIEGO2026"
                                        className="form-input h-10 w-full rounded-button border border-(--border) bg-(--bg-subtle) px-3 text-sm uppercase"
                                    />
                                </div>
                                <div>
                                    <label htmlFor="tickets-promociones-email-opcional" className="mb-1 block text-xs font-medium text-(--fg-secondary)">Email (opcional)</label>
                                    <input id="tickets-promociones-email-opcional"
                                        type="email"
                                        value={promoterEmail}
                                        onChange={(e) => setPromoterEmail(e.target.value)}
                                        placeholder="diego@correo.cl"
                                        className="form-input h-10 w-full rounded-button border border-(--border) bg-(--bg-subtle) px-3 text-sm"
                                    />
                                </div>
                            </div>
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                <div>
                                    <label htmlFor="tickets-promociones-comision-acordada-informativa" className="mb-1 block text-xs font-medium text-(--fg-secondary)">Comisión acordada (informativa)</label>
                                    <select id="tickets-promociones-comision-acordada-informativa"
                                        value={commissionType}
                                        onChange={(e) => setCommissionType(e.target.value as TicketPromoterCommissionType | 'none')}
                                        className="form-input h-10 w-full rounded-button border border-(--border) bg-(--surface) px-3 text-sm"
                                    >
                                        <option value="percent">% sobre ventas generadas</option>
                                        <option value="fixed">Monto fijo CLP por entrada vendida</option>
                                        <option value="none">Sin comisión automática</option>
                                    </select>
                                </div>
                                {commissionType !== 'none' ? (
                                    <div>
                                        <label className="mb-1 block text-xs font-medium text-(--fg-secondary)">
                                            {commissionType === 'percent' ? 'Porcentaje (%)' : 'Monto por entrada (CLP)'}
                                        </label>
                                        <input aria-label={commissionType === 'percent' ? 'Porcentaje de comisión' : 'Comisión por entrada en pesos'}
                                            type="number"
                                            min={0}
                                            value={commissionValue}
                                            onChange={(e) => setCommissionValue(e.target.value)}
                                            className="form-input h-10 w-full rounded-button border border-(--border) bg-(--bg-subtle) px-3 text-sm"
                                        />
                                    </div>
                                ) : null}
                            </div>
                            <div>
                                <PanelButton type="submit" disabled={saving || !promoterEventId}>
                                    <IconPlus size={15} />
                                    {saving ? 'Creando…' : 'Crear promotor'}
                                </PanelButton>
                            </div>
                        </form>
                    </PanelCard>

                    <PanelCard className="overflow-hidden">
                        {loading ? (
                            <div className="p-8 text-center text-sm text-(--fg-muted)">Cargando promotores…</div>
                        ) : promoters.length === 0 ? (
                            <div className="p-8 text-center text-sm text-(--fg-muted)">
                                Aún no has creado promotores para atribución de ventas.
                            </div>
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="table-stack w-full text-left text-sm">
                                    <thead className="border-b border-(--border) bg-(--bg-subtle) text-xs font-semibold text-(--fg-muted)">
                                        <tr>
                                            <th className="px-4 py-3">Promotor</th>
                                            <th className="px-4 py-3">Evento</th>
                                            <th className="px-4 py-3">Conversión</th>
                                            <th className="px-4 py-3">Comisión est.</th>
                                            <th className="px-4 py-3">Estado</th>
                                            <th className="px-4 py-3 text-right">Acciones</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-(--border)">
                                        {promoters.map((p) => (
                                            <tr key={p.id}>
                                                <td data-label="Promotor" className="px-4 py-3">
                                                    <p className="font-medium text-(--fg)">{p.name}</p>
                                                    <p className="font-mono text-xs text-(--accent)">?ref={p.code}</p>
                                                </td>
                                                <td data-label="Evento" className="px-4 py-3 text-xs text-(--fg-secondary)">{p.eventTitle}</td>
                                                <td data-label="Conversión" className="px-4 py-3 text-xs">
                                                    <strong>{p.ticketsSold}</strong> entradas · {formatClp(p.revenueGenerated)}
                                                    <span className="block text-2xs text-(--fg-muted)">{p.ordersCount} órdenes pagadas</span>
                                                </td>
                                                <td data-label="Comisión est." className="px-4 py-3 text-xs font-semibold text-(--fg)">
                                                    {formatClp(p.estimatedCommission)}
                                                </td>
                                                <td data-label="Estado" className="px-4 py-3">
                                                    <button
                                                        type="button"
                                                        onClick={() => void handleTogglePromoter(p)}
                                                        className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                                                            p.isActive
                                                                ? 'border-(--accent-border) bg-(--accent-soft) text-(--accent)'
                                                                : 'border-(--border) bg-(--bg-subtle) text-(--fg-muted)'
                                                        }`}
                                                    >
                                                        {p.isActive ? 'Activo' : 'Pausado'}
                                                    </button>
                                                </td>
                                                <td data-label="Acciones" className="px-4 py-3 text-right">
                                                    <div className="inline-flex items-center gap-1.5">
                                                        <PanelButton variant="secondary" size="sm" onClick={() => copyPromoterLink(p)}>
                                                            <IconCopy size={14} />
                                                            Link
                                                        </PanelButton>
                                                        <PanelButton ariaLabel="Eliminar promotor" variant="danger" size="sm" onClick={() => void handleDeletePromoter(p)}>
                                                            <IconTrash size={14} />
                                                        </PanelButton>
                                                    </div>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </PanelCard>
                </>
            ) : (
                <>

            <PanelCard className="p-5">
                <form onSubmit={handleCreate} className="space-y-4">
                    <div className="flex items-center gap-2 text-sm font-semibold text-(--fg)">
                        <IconPlus size={16} className="text-(--accent)" />
                        <span>Nuevo código promocional o de invitación</span>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                        <div>
                            <label htmlFor="tickets-promociones-codigo" className="mb-1 block text-xs font-medium text-(--fg-secondary)">Código *</label>
                            <input id="tickets-promociones-codigo"
                                type="text"
                                required
                                value={code}
                                onChange={(e) => setCode(e.target.value.toUpperCase())}
                                placeholder="AMIGOS20"
                                className="form-input h-10 w-full rounded-button border border-(--border) bg-(--bg-subtle) px-3 text-sm uppercase"
                            />
                        </div>
                        <div>
                            <label htmlFor="tickets-promociones-tipo-de-descuento" className="mb-1 block text-xs font-medium text-(--fg-secondary)">Tipo de descuento</label>
                            <select id="tickets-promociones-tipo-de-descuento"
                                value={discountType}
                                onChange={(e) => setDiscountType(e.target.value as TicketCouponDiscountType)}
                                className="form-input h-10 w-full rounded-button border border-(--border) bg-(--surface) px-3 text-sm"
                            >
                                <option value="percent">Porcentaje (%)</option>
                                <option value="fixed">Monto fijo (CLP)</option>
                            </select>
                        </div>
                        <div>
                            <label className="mb-1 block text-xs font-medium text-(--fg-secondary)">
                                {discountType === 'percent' ? 'Porcentaje (1-100) *' : 'Descuento en CLP *'}
                            </label>
                            <input aria-label={discountType === 'percent' ? 'Porcentaje de descuento' : 'Descuento en pesos'}
                                type="number"
                                min={1}
                                max={discountType === 'percent' ? 100 : undefined}
                                required
                                value={discountValue}
                                onChange={(e) => setDiscountValue(e.target.value)}
                                className="form-input h-10 w-full rounded-button border border-(--border) bg-(--bg-subtle) px-3 text-sm"
                            />
                        </div>
                        <div>
                            <label htmlFor="tickets-promociones-evento-opcional" className="mb-1 block text-xs font-medium text-(--fg-secondary)">Evento (opcional)</label>
                            <select id="tickets-promociones-evento-opcional"
                                value={eventId}
                                onChange={(e) => {
                                    setEventId(e.target.value);
                                    setSelectedTypeIds([]);
                                }}
                                className="form-input h-10 w-full rounded-button border border-(--border) bg-(--surface) px-3 text-sm"
                            >
                                <option value="">Todos mis eventos</option>
                                {events.map((ev) => (
                                    <option key={ev.id} value={ev.id}>{ev.title}</option>
                                ))}
                            </select>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                        <div>
                            <label htmlFor="tickets-promociones-limite-de-usos" className="mb-1 block text-xs font-medium text-(--fg-secondary)">Límite de usos</label>
                            <input id="tickets-promociones-limite-de-usos"
                                type="number"
                                min={1}
                                value={maxUses}
                                onChange={(e) => setMaxUses(e.target.value)}
                                placeholder="Ilimitado"
                                className="form-input h-10 w-full rounded-button border border-(--border) bg-(--bg-subtle) px-3 text-sm"
                            />
                        </div>
                        <div>
                            <label htmlFor="tickets-promociones-compra-minima-clp" className="mb-1 block text-xs font-medium text-(--fg-secondary)">Compra mínima (CLP)</label>
                            <input id="tickets-promociones-compra-minima-clp"
                                type="number"
                                min={0}
                                value={minOrderAmount}
                                onChange={(e) => setMinOrderAmount(e.target.value)}
                                className="form-input h-10 w-full rounded-button border border-(--border) bg-(--bg-subtle) px-3 text-sm"
                            />
                        </div>
                        <div>
                            <label htmlFor="tickets-promociones-valido-hasta" className="mb-1 block text-xs font-medium text-(--fg-secondary)">Válido hasta</label>
                            <input id="tickets-promociones-valido-hasta"
                                type="datetime-local"
                                value={endsAt}
                                onChange={(e) => setEndsAt(e.target.value)}
                                className="form-input h-10 w-full rounded-button border border-(--border) bg-(--bg-subtle) px-3 text-sm"
                            />
                        </div>
                        <div>
                            <label htmlFor="tickets-promociones-descripcion-interna" className="mb-1 block text-xs font-medium text-(--fg-secondary)">Descripción interna</label>
                            <input id="tickets-promociones-descripcion-interna"
                                type="text"
                                value={description}
                                onChange={(e) => setDescription(e.target.value)}
                                placeholder="Prensa, preventa club de fans…"
                                className="form-input h-10 w-full rounded-button border border-(--border) bg-(--bg-subtle) px-3 text-sm"
                            />
                        </div>
                    </div>

                    {selectedEvent && selectedEvent.ticketTypes.length > 0 ? (
                        <div className="rounded-xl border border-(--border) bg-(--bg-subtle) p-3 space-y-2">
                            <p className="text-xs font-medium text-(--fg-secondary)">
                                Restringir a tipos de entrada específicos (deja vacío para aplicar a todo el evento):
                            </p>
                            <div className="flex flex-wrap gap-2">
                                {selectedEvent.ticketTypes.map((tt) => {
                                    const checked = selectedTypeIds.includes(tt.id);
                                    return (
                                        <label
                                            key={tt.id}
                                            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-(--border) bg-(--surface) px-2.5 py-1 text-xs"
                                        >
                                            <input
                                                type="checkbox"
                                                checked={checked}
                                                onChange={() =>
                                                    setSelectedTypeIds((prev) =>
                                                        checked ? prev.filter((id) => id !== tt.id) : [...prev, tt.id],
                                                    )
                                                }
                                            />
                                            <span>{tt.name}</span>
                                        </label>
                                    );
                                })}
                            </div>
                        </div>
                    ) : null}

                    <div>
                        <PanelButton type="submit" disabled={saving}>
                            <IconTag size={15} />
                            {saving ? 'Guardando…' : 'Crear código'}
                        </PanelButton>
                    </div>
                </form>
            </PanelCard>

            <PanelCard className="overflow-hidden">
                {loading ? (
                    <div className="p-8 text-center text-sm text-(--fg-muted)">Cargando códigos…</div>
                ) : coupons.length === 0 ? (
                    <div className="p-8 text-center text-sm text-(--fg-muted)">
                        Aún no has creado cupones ni códigos de invitación.
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="table-stack w-full text-left text-sm">
                            <thead className="border-b border-(--border) bg-(--bg-subtle) text-xs font-semibold text-(--fg-muted)">
                                <tr>
                                    <th className="px-4 py-3">Código</th>
                                    <th className="px-4 py-3">Beneficio</th>
                                    <th className="px-4 py-3">Alcance</th>
                                    <th className="px-4 py-3">Usos</th>
                                    <th className="px-4 py-3">Estado</th>
                                    <th className="px-4 py-3 text-right">Acciones</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-(--border)">
                                {coupons.map((coupon) => (
                                    <tr key={coupon.id}>
                                        <td data-label="Código" className="px-4 py-3">
                                            <p className="font-mono font-semibold text-(--fg)">{coupon.code}</p>
                                            {coupon.description ? (
                                                <p className="text-xs text-(--fg-muted)">{coupon.description}</p>
                                            ) : null}
                                        </td>
                                        <td data-label="Beneficio" className="px-4 py-3 text-xs font-medium text-(--fg)">
                                            {coupon.discountType === 'percent'
                                                ? `${coupon.discountValue}% de descuento`
                                                : `${formatClp(coupon.discountValue)} de descuento`}
                                            {coupon.minOrderAmount > 0 ? (
                                                <span className="block text-2xs text-(--fg-muted)">
                                                    Mínimo {formatClp(coupon.minOrderAmount)}
                                                </span>
                                            ) : null}
                                        </td>
                                        <td data-label="Alcance" className="px-4 py-3 text-xs text-(--fg-secondary)">
                                            {coupon.eventTitle ?? 'Todos los eventos'}
                                            {coupon.endsAt ? (
                                                <span className="block text-2xs text-(--fg-muted)">
                                                    Vence {formatShortDate(coupon.endsAt)}
                                                </span>
                                            ) : null}
                                        </td>
                                        <td data-label="Usos" className="px-4 py-3 text-xs font-semibold text-(--fg)">
                                            {coupon.usedCount} / {coupon.maxUses ?? '∞'}
                                        </td>
                                        <td data-label="Estado" className="px-4 py-3">
                                            <button
                                                type="button"
                                                onClick={() => void handleToggle(coupon)}
                                                className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                                                    coupon.isActive
                                                        ? 'border-(--accent-border) bg-(--accent-soft) text-(--accent)'
                                                        : 'border-(--border) bg-(--bg-subtle) text-(--fg-muted)'
                                                }`}
                                            >
                                                {coupon.isActive ? 'Activo' : 'Pausado'}
                                            </button>
                                        </td>
                                        <td data-label="Acciones" className="px-4 py-3 text-right">
                                            <div className="inline-flex items-center gap-1.5">
                                                {coupon.eventId ? (
                                                    <PanelButton
                                                        variant="secondary"
                                                        size="sm"
                                                        onClick={() => copyInviteLink(coupon)}
                                                    >
                                                        <IconCopy size={14} />
                                                        Link
                                                    </PanelButton>
                                                ) : null}
                                                <PanelButton ariaLabel="Eliminar cupón"
                                                    variant="danger"
                                                    size="sm"
                                                    onClick={() => void handleDelete(coupon)}
                                                >
                                                    <IconTrash size={14} />
                                                </PanelButton>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </PanelCard>
                </>
            )}
        </div>
    );
}
