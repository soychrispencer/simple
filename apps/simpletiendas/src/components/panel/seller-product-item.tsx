'use client';

import Link from 'next/link';
import { IconEdit, IconRocket } from '@tabler/icons-react';
import type { TiendaProductCardView, TiendaProductStatus } from '@simple/types';
import { BrandIcon } from '@simple/ui/brand';
import { MediaImage } from '@simple/ui/content';
import { PanelSwitch } from '@simple/ui/panel';

export type SellerProductRow = TiendaProductCardView & {
    sku?: string | null;
    viewsCount: number;
    salesCount: number;
};

/** Producto del catálogo: precio, stock y publicación se cambian sin abrir la ficha. */
export function SellerProductItem({ item, canBoost, onPatch, onBoost }: {
    item: SellerProductRow;
    canBoost: boolean;
    onPatch: (patch: { priceClp?: number; stock?: number; status?: TiendaProductStatus }) => void;
    onBoost: () => void;
}) {
    const active = item.status === 'active';
    const commit = (raw: string, current: number, key: 'priceClp' | 'stock') => {
        const next = Number(raw);
        if (raw.trim() && Number.isFinite(next) && next >= 0 && next !== current) onPatch({ [key]: next });
    };

    return (
        <li className="simple-card simple-card--small grid grid-cols-[minmax(0,1fr)] gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
            <div className="flex min-w-0 items-center gap-4">
                <Link href={`/producto/${item.slug}`} className="flex size-18 shrink-0 items-center justify-center overflow-hidden rounded-[1.25rem] bg-(--bg-muted) text-(--fg-muted)" tabIndex={-1} aria-hidden>
                    {item.primaryImageUrl ? <MediaImage src={item.primaryImageUrl} alt="" className="size-full object-cover" /> : <BrandIcon appId="simpletiendas" size="md" variant="ghost" />}
                </Link>
                <div className="min-w-0 flex-1">
                    <Link href={`/producto/${item.slug}`} className="line-clamp-2 leading-snug font-semibold">{item.title}</Link>
                    <p className="mt-0.5 text-sm text-(--fg-muted)">{[`${item.viewsCount} visitas`, item.salesCount === 1 ? '1 venta' : `${item.salesCount} ventas`, item.isBoosted ? 'destacado' : null].filter(Boolean).join(', ')}</p>
                </div>
            </div>

            <div className="grid grid-cols-[1fr_5.5rem] items-end gap-3 sm:grid-cols-[9rem_5.5rem_auto]">
                <label className="grid gap-1 text-sm text-(--fg-muted)">
                    Precio
                    <input type="number" min={0} inputMode="numeric" defaultValue={item.priceClp} onBlur={(event) => commit(event.target.value, item.priceClp, 'priceClp')} className="form-input h-11 w-full text-(--fg)" aria-label={`Precio de ${item.title}`} />
                </label>
                <label className="grid gap-1 text-sm text-(--fg-muted)">
                    Stock
                    <input type="number" min={0} inputMode="numeric" defaultValue={item.stock} onBlur={(event) => commit(event.target.value, item.stock, 'stock')} className="form-input h-11 w-full text-(--fg)" aria-label={`Stock de ${item.title}`} />
                </label>
                <div className="col-span-2 flex items-center justify-between gap-2 sm:col-span-1 sm:justify-end">
                    <span className="flex min-h-11 items-center gap-2 text-sm">
                        <PanelSwitch checked={active} onChange={(next) => onPatch({ status: next ? 'active' : 'paused' })} ariaLabel={`Publicar ${item.title}`} />
                        <span className="w-16">{active ? 'Publicado' : item.status === 'draft' ? 'Borrador' : 'Pausado'}</span>
                    </span>
                    <span className="flex gap-2">
                        {canBoost && active && !item.isBoosted ? <button type="button" className="simple-round simple-round--muted" onClick={onBoost} aria-label={`Destacar ${item.title} por 7 días`}><IconRocket size={18} /></button> : null}
                        <Link href={`/panel/publicar?edit=${encodeURIComponent(item.id)}`} className="simple-round simple-round--muted" aria-label={`Editar ${item.title}`}><IconEdit size={18} /></Link>
                    </span>
                </div>
            </div>
        </li>
    );
}
