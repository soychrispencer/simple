import type { Metadata } from 'next';
import type { TiendaProductDetailView } from '@simple/types';
import {
    resolveAbsoluteMediaUrl,
    TIENDAS_INTERNAL_API_BASE,
    TIENDAS_SITE_URL,
} from '@/lib/site-url';

async function loadProductSeo(slug: string): Promise<TiendaProductDetailView | null> {
    try {
        const res = await fetch(
            `${TIENDAS_INTERNAL_API_BASE}/api/public/tiendas/products/${encodeURIComponent(slug)}`,
            { next: { revalidate: 300 } },
        );
        if (!res.ok) return null;
        const json = (await res.json()) as { ok?: boolean; product?: TiendaProductDetailView };
        return json.product ?? null;
    } catch {
        return null;
    }
}

export async function generateMetadata({
    params,
}: {
    params: Promise<{ slug: string }>;
}): Promise<Metadata> {
    const { slug } = await params;
    const product = await loadProductSeo(slug);
    if (!product) {
        return { title: 'Producto | SimpleTiendas' };
    }

    const formattedPrice = `$${Math.round(product.priceClp).toLocaleString('es-CL')} CLP`;
    const title = `${product.title} · ${formattedPrice} | ${product.store.displayName}`;
    const description =
        product.description?.slice(0, 155)
        || `Compra ${product.title} directo en la vitrina ${product.store.displayName} con 0% comisión en SimpleTiendas.`;
    const ogImg = resolveAbsoluteMediaUrl(product.primaryImageUrl);
    const canonical = `${TIENDAS_SITE_URL}/producto/${encodeURIComponent(product.slug)}`;

    return {
        title,
        description,
        alternates: { canonical },
        openGraph: {
            title,
            description,
            url: canonical,
            siteName: 'SimpleTiendas',
            type: 'website',
            ...(ogImg ? { images: [{ url: ogImg, alt: product.title }] } : {}),
        },
        twitter: {
            card: 'summary_large_image',
            title,
            description,
            ...(ogImg ? { images: [ogImg] } : {}),
        },
    };
}

export default async function ProductSeoLayout({
    children,
    params,
}: {
    children: React.ReactNode;
    params: Promise<{ slug: string }>;
}) {
    const { slug } = await params;
    const product = await loadProductSeo(slug);

    const jsonLd = product
        ? {
            '@context': 'https://schema.org',
            '@type': 'Product',
            name: product.title,
            description: product.description || product.title,
            sku: product.sku || product.id,
            image: product.images.map((u) => resolveAbsoluteMediaUrl(u)).filter(Boolean),
            brand: {
                '@type': 'Brand',
                name: product.attributes?.Marca || product.store.displayName,
            },
            offers: {
                '@type': 'Offer',
                url: `${TIENDAS_SITE_URL}/producto/${encodeURIComponent(product.slug)}`,
                priceCurrency: 'CLP',
                price: product.priceClp,
                itemCondition:
                    product.condition === 'used'
                        ? 'https://schema.org/UsedCondition'
                        : product.condition === 'refurbished'
                            ? 'https://schema.org/RefurbishedCondition'
                            : 'https://schema.org/NewCondition',
                availability:
                    product.stock > 0
                        ? 'https://schema.org/InStock'
                        : 'https://schema.org/OutOfStock',
                seller: {
                    '@type': 'Organization',
                    name: product.store.displayName,
                    url: `${TIENDAS_SITE_URL}/tienda/${encodeURIComponent(product.store.slug)}`,
                },
            },
            ...(product.store.ratingCount > 0
                ? {
                    aggregateRating: {
                        '@type': 'AggregateRating',
                        ratingValue: Number(product.store.ratingAvg.toFixed(2)),
                        reviewCount: product.store.ratingCount,
                    },
                }
                : {}),
        }
        : null;

    return (
        <>
            {jsonLd ? (
                <script
                    type="application/ld+json"
                    dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
                />
            ) : null}
            {children}
        </>
    );
}
