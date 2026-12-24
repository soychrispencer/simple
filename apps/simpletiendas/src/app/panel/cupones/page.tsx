'use client';

import { useCallback, useEffect, useState } from 'react';
import { IconTrash } from '@tabler/icons-react';
import type { TiendaCouponView } from '@simple/types';
import { PanelButton, PanelCard, PanelNotice, PanelPageHeader, PanelField } from '@simple/ui/panel';
import { formatClp } from '@/lib/format';
import { tiendasFetch, type SellerCouponsResponse } from '@/lib/tiendas-api';

export default function SellerCouponsPage() {
    const [coupons, setCoupons] = useState<TiendaCouponView[]>([]);
    const [code, setCode] = useState('');
    const [discountType, setDiscountType] = useState<'percent' | 'fixed'>('percent');
    const [discountValue, setDiscountValue] = useState('10');
    const [minOrderClp, setMinOrderClp] = useState('0');
    const [error, setError] = useState('');

    const load = useCallback(async () => {
        const res = await tiendasFetch<SellerCouponsResponse>('/api/tiendas/panel/coupons');
        if (res.ok && res.data) setCoupons(res.data.coupons);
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
        void load();
    };

    const handleDelete = async (id: string) => {
        setError('');
        const res = await tiendasFetch(`/api/tiendas/panel/coupons/${encodeURIComponent(id)}`, { method: 'DELETE' });
        if (!res.ok) setError(res.error || 'No se pudo eliminar el cupón.');
        void load();
    };

    return (
        <div className="space-y-5">
            <PanelPageHeader
                title="Cupones de descuento"
                description="Comparte códigos promocionales en Instagram o WhatsApp (Plan Pro y Negocios)."
            />
            <PanelCard size="md">
            <form onSubmit={handleCreate} className="space-y-4">
                {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                    <PanelField label="Código">
                        <input
                            type="text"
                            required
                            value={code}
                            onChange={(e) => setCode(e.target.value.toUpperCase())}
                            placeholder="BIENVENIDA10"
                            className="form-input uppercase"
                        />
                    </PanelField>
                    <PanelField label="Tipo de descuento">
                        <select
                            value={discountType}
                            onChange={(e) => setDiscountType(e.target.value as 'percent' | 'fixed')}
                            className="form-select"
                        >
                            <option value="percent">Porcentaje (%)</option>
                            <option value="fixed">Monto fijo (CLP)</option>
                        </select>
                    </PanelField>
                    <PanelField label={discountType === 'percent' ? 'Porcentaje' : 'Monto (CLP)'}>
                        <input
                            type="number"
                            min={1}
                            required
                            value={discountValue}
                            onChange={(e) => setDiscountValue(e.target.value)}
                            placeholder="Valor"
                            className="form-input"
                        />
                    </PanelField>
                    <PanelField label="Compra mínima (CLP)">
                        <input
                            type="number"
                            min={0}
                            value={minOrderClp}
                            onChange={(e) => setMinOrderClp(e.target.value)}
                            placeholder="Compra mínima CLP"
                            className="form-input"
                        />
                    </PanelField>
                </div>
                <PanelButton type="submit" variant="primary" className="h-9 px-4 text-xs">
                    Crear cupón
                </PanelButton>
            </form>
            </PanelCard>

            {coupons.length > 0 ? (
                <div className="divide-y divide-(--border) rounded-2xl border border-(--border) bg-(--surface) px-5">
                    {coupons.map((c) => (
                        <div key={c.id} className="flex items-center justify-between py-3.5 text-xs">
                            <div>
                                <span className="rounded-lg bg-(--accent-subtle) px-2.5 py-1 font-mono font-bold text-(--accent-ink)">
                                    {c.code}
                                </span>
                                <span className="ml-3 font-medium">
                                    {c.discountType === 'percent' ? `${c.discountValue}% dcto.` : `${formatClp(c.discountValue)} dcto.`}
                                </span>
                                <span className="ml-2 text-(--fg-muted)">· {c.usedCount} usos</span>
                            </div>
                            <button aria-label="Eliminar cupón" type="button" onClick={() => void handleDelete(c.id)} className="text-(--fg-muted) hover:text-error">
                                <IconTrash size={16} />
                            </button>
                        </div>
                    ))}
                </div>
            ) : null}
        </div>
    );
}
