'use client';

import Link from 'next/link';
import { useState } from 'react';
import {
    IconArrowRight,
    IconBuildingStore,
    IconCheck,
    IconMapPin,
    IconShieldCheck,
    IconShoppingBag,
    IconStarFilled,
    IconTicket,
} from '@tabler/icons-react';
import type { TiendaFeaturedStoreCardView } from '@simple/types';
import { useCart } from '@/context/cart-context';
import { formatClp } from '@/lib/format';

export function OfficialStoreCard({
    store,
}: {
    store: TiendaFeaturedStoreCardView;
    index?: number;
}) {
    const { savedCouponsByStore, saveCouponForStore } = useCart();
    const [justActivated, setJustActivated] = useState(false);

    const topCoupon = store.activeCoupons?.[0] ?? null;
    const isCouponSaved = Boolean(topCoupon && savedCouponsByStore[store.id] === topCoupon.code);

    const handleActivateCoupon = (e: React.MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        if (!topCoupon) return;
        saveCouponForStore(store.id, topCoupon.code);
        setJustActivated(true);
        window.setTimeout(() => setJustActivated(false), 1800);
    };

    return (
        <div className="group flex flex-col justify-between overflow-hidden rounded-2xl border border-(--border) bg-(--surface) p-4 transition-all hover:-translate-y-0.5 hover:border-(--accent-border) hover:shadow-lg">
            <div>
                {/* Cabecera editorial de Vitrina Simple */}
                <div className="flex items-start justify-between gap-3">
                    <Link href={`/tienda/${store.slug}`} className="flex min-w-0 items-center gap-3">
                        <div className="flex h-13 w-13 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-(--border) bg-(--accent-subtle) text-sm font-extrabold text-(--accent-ink) shadow-2xs">
                            {store.logoUrl ? (
                                <img src={store.logoUrl} alt={store.displayName} className="h-full w-full object-cover" />
                            ) : (
                                <span>{store.displayName.slice(0, 2).toUpperCase()}</span>
                            )}
                        </div>
                        <div className="min-w-0">
                            <div className="flex items-center gap-1">
                                <h3 className="truncate text-sm font-extrabold text-(--fg) group-hover:text-(--accent-ink) sm:text-base">
                                    {store.displayName}
                                </h3>
                                {store.isVerified ? (
                                    <IconShieldCheck size={16} className="shrink-0 text-(--accent-ink)" title="RUT Verificado" />
                                ) : null}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-(--fg-muted)">
                                {store.communeName ? (
                                    <span className="inline-flex items-center gap-0.5">
                                        <IconMapPin size={11} className="text-(--accent-ink)" />
                                        {store.communeName}
                                    </span>
                                ) : null}
                                {store.verifiedTaxIdMasked ? (
                                    <span>· RUT {store.verifiedTaxIdMasked}</span>
                                ) : null}
                            </div>
                        </div>
                    </Link>

                    {store.ratingCount > 0 ? (
                        <span className="inline-flex shrink-0 items-center gap-0.5 rounded-lg bg-(--bg-subtle) px-2 py-1 text-[11px] font-bold text-(--fg)">
                            <IconStarFilled size={11} className="text-amber-500" />
                            {store.ratingAvg.toFixed(1)}
                        </span>
                    ) : null}
                </div>

                {/* Métricas reales de confianza */}
                <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="rounded-lg bg-(--bg-subtle) px-2 py-0.5 font-semibold text-(--fg)">
                        {store.completedOrdersCount} entregas
                    </span>
                    {store.responseRatePct != null ? (
                        <span className="rounded-lg bg-emerald-500/10 px-2 py-0.5 font-semibold text-emerald-700 dark:text-emerald-400">
                            {store.responseRatePct}% preguntas respondidas
                        </span>
                    ) : null}
                </div>

                {/* Cupón activo real en 1 clic */}
                {topCoupon ? (
                    <button
                        type="button"
                        onClick={handleActivateCoupon}
                        className={`mt-2.5 flex w-full items-center justify-between rounded-xl border border-dashed px-3 py-1.5 text-left text-[11px] transition-colors ${
                            isCouponSaved || justActivated
                                ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                                : 'border-(--accent-border) bg-(--accent-soft) text-(--accent-ink) hover:bg-(--accent-subtle)'
                        }`}
                    >
                        <span className="inline-flex items-center gap-1 font-bold">
                            <IconTicket size={13} />
                            {topCoupon.code}:{' '}
                            {topCoupon.discountType === 'percent'
                                ? `${topCoupon.discountValue}% dcto.`
                                : `${formatClp(topCoupon.discountValue)} dcto.`}
                        </span>
                        <span className="inline-flex items-center gap-0.5 font-extrabold">
                            {isCouponSaved || justActivated ? (
                                <>
                                    <IconCheck size={12} /> Activo
                                </>
                            ) : (
                                'Activar'
                            )}
                        </span>
                    </button>
                ) : null}

                {/* 3 productos en vivo de la vitrina */}
                {store.previewProducts.length > 0 ? (
                    <div className="mt-3.5 grid grid-cols-3 gap-2">
                        {store.previewProducts.map((prod) => (
                            <Link
                                key={prod.id}
                                href={`/producto/${prod.slug}`}
                                className="group/item flex flex-col overflow-hidden rounded-xl border border-(--border)/70 bg-(--bg-subtle)/40 p-1.5 transition-colors hover:border-(--accent)"
                            >
                                <div className="aspect-square w-full overflow-hidden rounded-lg bg-[#F7F7FA] dark:bg-[#1A1A20]">
                                    {prod.primaryImageUrl ? (
                                        <img
                                            src={prod.primaryImageUrl}
                                            alt={prod.title}
                                            className="h-full w-full object-cover transition-transform group-hover/item:scale-105"
                                        />
                                    ) : (
                                        <div className="flex h-full w-full items-center justify-center text-(--fg-muted)">
                                            <IconShoppingBag size={16} />
                                        </div>
                                    )}
                                </div>
                                <span className="mt-1 truncate text-center text-[11px] font-bold text-(--fg)">
                                    {formatClp(prod.priceClp)}
                                </span>
                            </Link>
                        ))}
                    </div>
                ) : (
                    <div className="mt-3.5 flex items-center gap-2 rounded-xl bg-(--bg-subtle) px-3 py-3 text-xs text-(--fg-muted)">
                        <IconBuildingStore size={16} />
                        <span>{store.productCount} productos publicados</span>
                    </div>
                )}
            </div>

            <Link
                href={`/tienda/${store.slug}`}
                className="mt-3.5 inline-flex items-center justify-between border-t border-(--border)/60 pt-2.5 text-xs font-bold text-(--accent-ink) hover:underline"
            >
                <span>Entrar a la vitrina ({store.productCount})</span>
                <IconArrowRight size={14} />
            </Link>
        </div>
    );
}
