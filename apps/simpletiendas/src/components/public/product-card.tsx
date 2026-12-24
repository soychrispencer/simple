'use client';

import { MediaImage } from '@simple/ui/content';
import Link from 'next/link';
import { useState } from 'react';
import {
    IconArrowRight,
    IconCheck,
    IconHeart,
    IconHeartFilled,
    IconMapPin,
    IconShieldCheck,
    IconShoppingBag,
    IconStarFilled,
    IconTruck,
} from '@tabler/icons-react';
import type { TiendaProductCardView } from '@simple/types';
import { conditionLabel, formatClp } from '@/lib/format';
import { useCart } from '@/context/cart-context';

export function ProductCard({
    product,
}: {
    product: TiendaProductCardView;
    variant?: 'default' | 'deal';
}) {
    const { addItem, deliveryLocation, isFavorite, toggleFavorite } = useCart();
    const [justAdded, setJustAdded] = useState(false);

    const liked = isFavorite(product.id);
    const hasDiscount = Boolean(product.compareAtPriceClp && product.compareAtPriceClp > product.priceClp);
    const savingsClp = hasDiscount ? product.compareAtPriceClp! - product.priceClp : 0;
    const discountPct = hasDiscount
        ? Math.round((savingsClp / product.compareAtPriceClp!) * 100)
        : 0;

    // Cálculo 100% real de envío hacia la región/comuna seleccionada por el comprador
    const isSameRegion = !product.store.regionId || product.store.regionId === deliveryLocation.regionId;
    const realShippingRateClp = isSameRegion
        ? (product.store.localRateClp ?? 3490)
        : (product.store.nationalRateClp ?? 5490);

    const handleQuickAdd = (e: React.MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        addItem({
            storeId: product.store.id,
            storeSlug: product.store.slug,
            storeName: product.store.displayName,
            storeIsVerified: product.store.isVerified,
            storeRegionId: product.store.regionId ?? null,
            storeFreeShippingOverClp: product.store.freeShippingOverClp ?? null,
            storeLocalRateClp: product.store.localRateClp,
            storeNationalRateClp: product.store.nationalRateClp,
            productId: product.id,
            productSlug: product.slug,
            variantId: null,
            title: product.title,
            variantTitle: null,
            imageUrl: product.primaryImageUrl ?? null,
            unitPriceClp: product.priceClp,
            compareAtPriceClp: product.compareAtPriceClp ?? null,
            quantity: 1,
            maxStock: product.stock,
        });
        setJustAdded(true);
        window.setTimeout(() => setJustAdded(false), 1400);
    };

    const handleToggleLike = async (e: React.MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        await toggleFavorite(product.id);
    };

    return (
        <article className="group relative flex flex-col overflow-hidden rounded-2xl border border-(--border) bg-(--surface) transition duration-200 hover:-translate-y-0.5 hover:border-(--accent-border) hover:shadow-lg">
            {/* Marco fotográfico editorial Simple */}
            <div className="relative aspect-square w-full overflow-hidden border-b border-(--border)/60 bg-(--bg-subtle)">
                <Link href={`/producto/${product.slug}`} className="block h-full w-full">
                    {product.primaryImageUrl ? (
                        <MediaImage
                            src={product.primaryImageUrl}
                            alt={product.title}
                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                            loading="lazy"
                        />
                    ) : (
                        <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-(--fg-muted)">
                            <IconShoppingBag size={32} stroke={1.6} />
                            <span className="text-xs">Sin foto</span>
                        </div>
                    )}
                </Link>

                {/* Sello real de ahorro, destacado o condición */}
                <div className="pointer-events-none absolute top-2.5 right-12 left-2.5 flex flex-wrap gap-1">
                    {product.isBoosted ? (
                        <span className="rounded-full bg-media/85 px-2.5 py-0.5 text-2xs font-bold text-white backdrop-blur-xs">
                            Destacado
                        </span>
                    ) : null}
                    {hasDiscount ? (
                        <span className="rounded-full bg-(--button-primary-bg) px-2.5 py-0.5 text-2xs font-bold text-(--accent-contrast) shadow-xs">
                            -{discountPct}%<span className="hidden sm:inline"> · Ahorras {formatClp(savingsClp)}</span>
                        </span>
                    ) : null}
                    {product.condition !== 'new' ? (
                        <span className="rounded-full bg-black/75 px-2.5 py-0.5 text-2xs font-semibold text-white backdrop-blur-xs">
                            {conditionLabel(product.condition)}
                        </span>
                    ) : null}
                </div>

                {/* Botón Guardar sincronizado con PostgreSQL */}
                <button
                    type="button"
                    onClick={handleToggleLike}
                    aria-label={liked ? 'Quitar de guardados' : 'Guardar producto'}
                    aria-pressed={liked}
                    className={`absolute top-2.5 right-2.5 flex h-9 w-9 items-center justify-center rounded-full border bg-(--surface)/95 shadow-xs backdrop-blur-xs transition-all ${
                        liked
                            ? 'border-(--accent) text-(--accent-ink) opacity-100'
                            : 'border-(--border) text-(--fg-muted) opacity-100 hover:border-(--accent) hover:text-(--accent-ink) sm:opacity-0 sm:group-hover:opacity-100'
                    }`}
                >
                    {liked ? <IconHeartFilled size={15} /> : <IconHeart size={15} />}
                </button>

                {/* Acción directa real: Agregar a Mi Bolsa o Elegir variante */}
                {product.stock > 0 ? (
                    product.hasVariants ? (
                        <Link
                            href={`/producto/${product.slug}`}
                            className="absolute right-2.5 bottom-2.5 inline-flex h-8 items-center gap-1 rounded-full border border-(--border) bg-(--surface)/95 px-3 text-2xs font-bold text-(--fg) shadow-sm backdrop-blur-xs transition hover:border-(--accent) hover:text-(--accent-ink)"
                        >
                            <span>Opciones</span>
                            <IconArrowRight size={13} />
                        </Link>
                    ) : (
                        <button
                            type="button"
                            onClick={handleQuickAdd}
                            title="Agregar a Mi Bolsa Simple"
                            className="absolute right-2.5 bottom-2.5 inline-flex h-8 items-center gap-1 rounded-full border border-(--border) bg-(--surface)/95 px-3 text-2xs font-bold text-(--fg) shadow-sm backdrop-blur-xs transition hover:border-(--accent) hover:bg-(--accent) hover:text-white"
                        >
                            {justAdded ? <IconCheck size={14} /> : <IconShoppingBag size={14} />}
                            <span>{justAdded ? 'En tu bolsa' : 'A la bolsa'}</span>
                        </button>
                    )
                ) : (
                    <span className="absolute right-2.5 bottom-2.5 rounded-full bg-black/75 px-2.5 py-1 text-2xs font-bold text-white">
                        Sin stock
                    </span>
                )}
            </div>

            {/* Cuerpo editorial SimpleTiendas */}
            <div className="flex flex-1 flex-col p-3.5">
                {/* Vitrina origen + calificación real */}
                <div className="flex items-center justify-between gap-1.5 text-2xs text-(--fg-muted)">
                    <Link
                        href={`/tienda/${product.store.slug}`}
                        className="inline-flex min-w-0 items-center gap-1 font-semibold text-(--fg-muted) transition-colors hover:text-(--accent-ink)"
                    >
                        <span className="truncate">{product.store.displayName}</span>
                        {product.store.isVerified ? (
                            <IconShieldCheck size={13} className="shrink-0 text-(--accent-ink)" title="Vitrina Verificada con RUT" />
                        ) : null}
                    </Link>

                    {product.store.ratingCount > 0 ? (
                        <span className="inline-flex shrink-0 items-center gap-0.5 font-bold text-(--fg)">
                            <IconStarFilled size={10} className="text-rating" />
                            {product.store.ratingAvg.toFixed(1)}
                        </span>
                    ) : null}
                </div>

                {/* Título del producto */}
                <Link
                    href={`/producto/${product.slug}`}
                    className="mt-1 line-clamp-2 min-h-[2.25rem] text-xs leading-4.5 font-semibold text-(--fg) transition-colors group-hover:text-(--accent-ink) sm:text-[13px]"
                >
                    {product.title}
                </Link>

                {/* Precio Directo Transparente */}
                <div className="mt-2">
                    {hasDiscount ? (
                        <p className="text-2xs leading-none text-(--fg-muted) line-through">
                            {formatClp(product.compareAtPriceClp)}
                        </p>
                    ) : null}
                    <div className="mt-0.5 flex flex-wrap items-baseline gap-1.5">
                        <span className="text-lg font-bold tracking-tight text-(--fg) sm:text-xl">
                            {formatClp(product.priceClp)}
                        </span>
                        <span className="rounded-md bg-(--accent-subtle) px-1.5 py-0.5 text-2xs font-bold text-(--accent-ink)">
                            0% comisión
                        </span>
                    </div>
                </div>

                {/* Despacho real calculado según la comuna elegida por el usuario */}
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-(--border)/60 pt-2.5 text-2xs">
                    {product.freeShippingEligible ? (
                        <span className="inline-flex items-center gap-1 rounded-lg bg-success-subtle px-2 py-0.5 font-bold text-success">
                            <IconTruck size={12} /> Despacho gratis
                        </span>
                    ) : (
                        <span className="inline-flex items-center gap-1 rounded-lg bg-(--bg-subtle) px-2 py-0.5 font-medium text-(--fg-muted)">
                            <IconTruck size={12} /> Envío {formatClp(realShippingRateClp)}
                        </span>
                    )}

                    {product.pickupAvailable && product.store.communeName ? (
                        <span className="inline-flex items-center gap-0.5 truncate text-2xs text-(--fg-muted)">
                            <IconMapPin size={11} className="shrink-0 text-(--accent-ink)" />
                            {product.store.communeName}
                        </span>
                    ) : null}
                </div>
            </div>
        </article>
    );
}
