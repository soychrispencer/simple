import type { Metadata } from 'next';
import type { TiendaStoreSummaryView } from '@simple/types';
import {
    resolveAbsoluteMediaUrl,
    TIENDAS_INTERNAL_API_BASE,
    TIENDAS_SITE_URL,
} from '@/lib/site-url';

async function loadStoreSeo(slug: string): Promise<TiendaStoreSummaryView | null> {
    try {
        const res = await fetch(
            `${TIENDAS_INTERNAL_API_BASE}/api/public/tiendas/stores/${encodeURIComponent(slug)}`,
            { next: { revalidate: 300 } },
        );
        if (!res.ok) return null;
        const json = (await res.json()) as { store?: TiendaStoreSummaryView };
        return json.store ?? null;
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
    const store = await loadStoreSeo(slug);
    if (!store) return { title: 'Vitrina | SimpleTiendas' };

    const title = `${store.displayName}${store.isVerified ? ' (Vitrina Verificada)' : ''} | SimpleTiendas`;
    const description =
        store.bio?.slice(0, 155)
        || `Compra directo en ${store.displayName} con 0% comisión y despacho a todo Chile en SimpleTiendas.`;
    const ogImg = resolveAbsoluteMediaUrl(store.bannerUrl || store.logoUrl);
    const canonical = `${TIENDAS_SITE_URL}/tienda/${encodeURIComponent(store.slug)}`;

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
            ...(ogImg ? { images: [{ url: ogImg, alt: store.displayName }] } : {}),
        },
    };
}

export default async function StoreSeoLayout({
    children,
    params,
}: {
    children: React.ReactNode;
    params: Promise<{ slug: string }>;
}) {
    const { slug } = await params;
    const store = await loadStoreSeo(slug);

    const jsonLd = store
        ? {
            '@context': 'https://schema.org',
            '@type': 'Store',
            name: store.displayName,
            description: store.bio || `Vitrina directa en SimpleTiendas`,
            url: `${TIENDAS_SITE_URL}/tienda/${encodeURIComponent(store.slug)}`,
            image: resolveAbsoluteMediaUrl(store.logoUrl),
            address: {
                '@type': 'PostalAddress',
                addressLocality: store.communeName || 'Santiago',
                addressRegion: store.regionName || 'RM',
                addressCountry: 'CL',
            },
            ...(store.ratingCount > 0
                ? {
                    aggregateRating: {
                        '@type': 'AggregateRating',
                        ratingValue: Number(store.ratingAvg.toFixed(2)),
                        reviewCount: store.ratingCount,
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
