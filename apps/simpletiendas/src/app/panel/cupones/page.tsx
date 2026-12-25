'use client';

import { useCallback, useEffect, useState } from 'react';
import { IconPlus, IconTrash } from '@tabler/icons-react';
import type { TiendaCouponView } from '@simple/types';
import { SimpleLoading } from '@simple/ui/layout';
import { PanelCard, PanelEmptyState, PanelField, PanelNotice, PanelPageHeader, PanelScrollModal, PanelSectionTabs } from '@simple/ui/panel';
import { promotionTabs } from '@/components/panel/panel-section-tabs';
import { couponLabel, formatClp } from '@/lib/format';
import { tiendasFetch, type SellerCouponsResponse } from '@/lib/tiendas-api';

export default function SellerCouponsPage() {
    const [coupons, setCoupons] = useState<TiendaCouponView[]>([]);
    const [code, setCode] = useState('');
    const [discountType, setDiscountType] = useState<'percent' | 'fixed'>('percent');
    const [discountValue, setDiscountValue] = useState('10');
    const [minOrderClp, setMinOrderClp] = useState('0');
    const [error, setError] = useState('');
    const [creating, setCreating] = useState(false);
    const [loading, setLoading] = useState(true);

    const load = useCallback(async () => {
        const res = await tiendasFetch<SellerCouponsResponse>('/api/tiendas/panel/coupons');
        if (res.ok && res.data) setCoupons(res.data.coupons);
        setLoading(false);
    }, []);

    useEffect(() => {
        void load();
    }, [load]);

    const handleCreate = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');
        const res = await tiendasFetch('/api/tiendas/panel/coupons', {
            method: 'POST',
            body: JSON.stringify({
                code: code.trim().toUpperCase(),
                discountType,
                discountValue: Number(discountValue),
                minOrderClp: Number(minOrderClp) || 0,
            }),
        });
        if (!res.ok) {
            setError(res.error || 'No se pudo crear el cupón.');
            return;
        }
        setCode('');
        setCreating(false);
        void load();
    };

    const handleDelete = async (id: string) => {
        setError('');
        const res = await tiendasFetch(`/api/tiendas/panel/coupons/${encodeURIComponent(id)}`, { method: 'DELETE' });
        if (!res.ok) setError(res.error || 'No se pudo eliminar el cupón.');
        void load();
    };

    const openForm = () => { setError(''); setCreating(true); };

    return (
        <div className="grid gap-4">
            <PanelPageHeader title="Promoción" actions={coupons.length > 0 ? <button type="button" className="simple-chip simple-chip--ink" onClick={openForm}><IconPlus size={18} aria-hidden /> Nuevo cupón</button> : undefined} />
            <PanelSectionTabs items={promotionTabs} activeKey="cupones" ariaLabel="Secciones de promoción" />
            {error && !creating ? <PanelNotice tone="error">{error}</PanelNotice> : null}

            {creating ? <PanelScrollModal title="Nuevo cupón" size="sm" onClose={() => setCreating(false)}><form onSubmit={handleCreate} className="grid gap-4">
                <div className="grid gap-4">
                    <PanelField label="Código"><input type="text" required value={code} onChange={(event) => setCode(event.target.value.toUpperCase())} placeholder="BIENVENIDA10" className="form-input uppercase" /></PanelField>
                    <PanelField label={discountType === 'percent' ? 'Descuento en %' : 'Descuento en pesos'}><input type="number" min={1} max={discountType === 'percent' ? 100 : undefined} required inputMode="numeric" value={discountValue} onChange={(event) => setDiscountValue(event.target.value)} className="form-input" /></PanelField>
                    <PanelField label="Compra mínima"><input type="number" min={0} inputMode="numeric" value={minOrderClp} onChange={(event) => setMinOrderClp(event.target.value)} className="form-input" /></PanelField>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex gap-2" role="group" aria-label="Tipo de descuento">
                        <button type="button" className="simple-chip simple-chip--soft" aria-pressed={discountType === 'percent'} onClick={() => setDiscountType('percent')}>Porcentaje</button>
                        <button type="button" className="simple-chip simple-chip--soft" aria-pressed={discountType === 'fixed'} onClick={() => setDiscountType('fixed')}>Monto</button>
                    </div>
                    <button type="submit" className="simple-chip simple-chip--ink">Crear cupón</button>
                </div>
                {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}
            </form></PanelScrollModal> : null}

            {loading ? <SimpleLoading label="Cargando tus cupones" /> : coupons.length === 0 ? (
                <PanelCard><PanelEmptyState title="Aún no tienes cupones" description="Un código con descuento para compartir con tus clientes. Desde el plan Pro." action={<button type="button" className="simple-chip simple-chip--ink" onClick={openForm}>Crear cupón</button>} /></PanelCard>
            ) : (
                <ul className="simple-card px-5 py-2">
                    {coupons.map((coupon) => (
                        <li key={coupon.id} className="simple-row">
                            <span className="min-w-0 flex-1">
                                <span className="simple-row__title">{coupon.code}</span>
                                <span className="simple-row__detail whitespace-normal!">
                                    {[couponLabel(coupon), coupon.minOrderClp > 0 ? `desde ${formatClp(coupon.minOrderClp)}` : null, coupon.usedCount === 1 ? '1 uso' : `${coupon.usedCount} usos`].filter(Boolean).join(', ')}
                                </span>
                            </span>
                            <button type="button" onClick={() => void handleDelete(coupon.id)} className="simple-round simple-round--muted" aria-label={`Eliminar ${coupon.code}`}><IconTrash size={18} /></button>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}
