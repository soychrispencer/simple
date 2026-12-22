'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { formatMoney, type CurrencyCode } from '@simple/utils';
import { PanelNotice, SkeletonList } from '@simple/ui/panel';
import { aiApi, type ProductAdvice, type ProductPerformance } from '@/lib/ai-api';
import type { RestoLocation } from '@/lib/resto-api';

const GROUPS: Array<{ advice: Exclude<ProductAdvice, 'none'>; title: string; description: string }> = [
    { advice: 'star', title: 'Cuídalos', description: 'Se venden y dejan buen margen. No les cambies la receta ni el precio sin motivo.' },
    { advice: 'promote', title: 'Destácalos', description: 'Dejan buen margen, pero pocos los piden. Ponles foto y súbelos en la carta.' },
    { advice: 'adjust', title: 'Ajústalos', description: 'Se venden mucho y dejan poco. Revisa el precio o la porción.' },
    { advice: 'remove', title: 'Considera retirarlos', description: 'Casi no se venden. Ocupan espacio en la carta y en la cocina.' },
];

/** Qué hacer con cada plato según cuánto se vende y cuánto deja. Cuentas directas, sin IA. */
export function ProductAdviceView({ location }: { location: RestoLocation }) {
    const [data, setData] = useState<ProductPerformance | null>(null);
    const [error, setError] = useState<string | null>(null);
    useEffect(() => {
        let cancelled = false;
        void aiApi.products(location.id).then((result) => {
            if (cancelled) return;
            if (result.ok) setData(result.data);
            else setError(result.error.message);
        });
        return () => { cancelled = true; };
    }, [location.id]);
    if (error) return <PanelNotice tone="error" className="mt-6">{error}</PanelNotice>;
    if (!data) return <div className="mt-8"><SkeletonList /></div>;
    const money = (amountMinor: number) => formatMoney({ amountMinor, currency: location.currency as CurrencyCode });
    const units = (count: number) => `${count} ${count === 1 ? 'unidad' : 'unidades'}`;
    const rows = (items: ProductPerformance['products']) => (
        <ul className="rp-surface rp-list">
            {items.map((item) => (
                <li key={item.productId} className="rp-row flex-row! items-center gap-4 px-4 py-3">
                    <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{item.name}</span><span className="block truncate text-[13px] text-fg-muted">{units(item.units)}{item.units > 0 ? ` · ${money(item.totalMinor)}` : ''}</span></span>
                    {item.marginMinor === null ? null : <span className="shrink-0 text-right text-sm tabular-nums"><span className="block font-semibold">{money(item.marginMinor)}</span><span className="block text-[13px] text-fg-muted">deja {item.marginPercent}%</span></span>}
                </li>
            ))}
        </ul>
    );
    const rest = data.products.filter((item) => item.advice === 'none');
    return (
        <div className="mt-8 grid grid-cols-1 gap-8">
            <p className="text-sm text-fg-secondary">Últimos {data.days} días, {units(data.unitsSold)} vendidas. {data.withoutCost > 0 && data.enough ? <>Faltan costos en {data.withoutCost} {data.withoutCost === 1 ? 'producto' : 'productos'}: <Link href="/panel/inventario" className="font-medium text-fg underline underline-offset-4">agrega sus recetas</Link> para aconsejarte mejor.</> : null}</p>
            {!data.enough ? <PanelNotice tone="neutral">Con 30 unidades vendidas en el mes podremos decirte qué destacar, ajustar o retirar.</PanelNotice> : null}
            <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-2">
                {GROUPS.map((group) => {
                    const items = data.products.filter((item) => item.advice === group.advice);
                    return items.length === 0 ? null : <section key={group.advice} className="min-w-0"><h2 className="text-base font-semibold tracking-tight">{group.title}</h2><p className="mb-3 mt-1 text-sm text-fg-secondary">{group.description}</p>{rows(items)}</section>;
                })}
            </div>
            {rest.length > 0 ? <section className="min-w-0"><h2 className="mb-3 text-base font-semibold tracking-tight">{data.enough ? 'Sin consejo todavía' : 'Tus platos'}</h2>{rows(rest)}</section> : null}
        </div>
    );
}
