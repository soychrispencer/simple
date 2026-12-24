'use client';

import Link from 'next/link';
import { useState } from 'react';
import { IconCheck, IconHeart, IconHeartFilled, IconPlus } from '@tabler/icons-react';
import type { TiendaProductCardView } from '@simple/types';
import { BrandIcon } from '@simple/ui/brand';
import { MediaImage } from '@simple/ui/content';
import { useCart } from '@/context/cart-context';
import { conditionLabel, discountPercent, formatClp, shippingRateFor } from '@/lib/format';

/** Tarjeta de producto: foto cuadrada y limpia; nombre, tienda, precio y envío debajo. */
export function ProductCard({ product }: { product: TiendaProductCardView }) {
    const { addItem, deliveryLocation, isFavorite, toggleFavorite } = useCart();
    const [justAdded, setJustAdded] = useState(false);
    const { store } = product;
    const liked = isFavorite(product.id);
    const discount = discountPercent(product.priceClp, product.compareAtPriceClp);
    const soldOut = product.stock <= 0;
    const tags = [
        product.isBoosted ? 'Destacado' : null,
        soldOut ? 'Agotado' : discount > 0 ? `-${discount}%` : null,
    ].filter((tag): tag is string => Boolean(tag));

    const quickAdd = () => {
        addItem({
            storeId: store.id,
            storeSlug: store.slug,
            storeName: store.displayName,
            storeIsVerified: store.isVerified,
            storeRegionId: store.regionId ?? null,
            storeFreeShippingOverClp: store.freeShippingOverClp ?? null,
            storeLocalRateClp: store.localRateClp,
            storeNationalRateClp: store.nationalRateClp,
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

    return (
        <article className="simple-listing" data-size="compact">
            <div className="simple-listing__media">
                {product.primaryImageUrl
                    ? <MediaImage src={product.primaryImageUrl} alt="" className="size-full object-cover" loading="lazy" />
                    : <div className="simple-listing__empty"><BrandIcon appId="simpletiendas" size="xl" variant="ghost" /></div>}
                {tags.length > 0 ? <div className="simple-listing__chips">{tags.map((tag) => <span key={tag}>{tag}</span>)}</div> : null}
                {/* Con opciones (talla, color) se elige en la ficha. */}
                {!soldOut && !product.hasVariants ? (
                    <button type="button" className="simple-listing__save" data-side="bottom" onClick={quickAdd} aria-label={`Agregar ${product.title} al carro`}>
                        {justAdded ? <IconCheck size={20} aria-hidden /> : <IconPlus size={20} aria-hidden />}
                    </button>
                ) : null}
            </div>
            <Link href={`/producto/${product.slug}`} className="absolute inset-0 z-1 rounded-[inherit]" aria-label={product.title} />
            <button type="button" className="simple-listing__save" onClick={() => void toggleFavorite(product.id)} aria-pressed={liked} aria-label={liked ? 'Quitar de guardados' : 'Guardar'}>
                {liked ? <IconHeartFilled size={20} aria-hidden /> : <IconHeart size={20} aria-hidden />}
            </button>
            <div className="simple-listing__body">
                <h3 className="simple-listing__title">{product.title}</h3>
                <p className="simple-listing__detail truncate">{product.condition !== 'new' ? `${conditionLabel(product.condition)}, ` : ''}{store.displayName}</p>
                <p className="simple-listing__price mt-auto pt-1">{formatClp(product.priceClp)}</p>
                <p className="simple-listing__detail">
                    {product.freeShippingEligible ? 'Envío gratis' : `Envío ${formatClp(shippingRateFor(store, deliveryLocation.regionId))}`}
                </p>
            </div>
        </article>
    );
}

export function ProductGrid({ products, loading = false }: { products: TiendaProductCardView[]; loading?: boolean }) {
    return (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:gap-5 xl:grid-cols-4" aria-hidden={loading || undefined}>
            {loading
                ? Array.from({ length: 8 }, (_, index) => <div key={index} className="simple-listing min-h-72 animate-pulse" data-size="compact" />)
                : products.map((product) => <ProductCard key={product.id} product={product} />)}
        </div>
    );
}
