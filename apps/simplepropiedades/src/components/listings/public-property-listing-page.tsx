'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { MarketplaceListingPage, publicListingToCard, sortMarketplaceListings, useListingView, type MarketplaceListingView } from '@simple/ui/marketplace';
import PropertyListingCard from '@/components/listings/property-listing-card';
import { InlineResultAd } from '@simple/ui/public-advertising';
import PropertyFilters from '@/components/listings/property-filters';
import type { PublicListing, PublicListingSection } from '@/lib/public-listings';

const SECTIONS: Array<{ section: PublicListingSection; label: string; href: string }> = [
    { section: 'sale', label: 'Comprar', href: '/ventas' },
    { section: 'rent', label: 'Arrendar', href: '/arriendos' },
    { section: 'project', label: 'Proyectos', href: '/proyectos' },
];

const AD_SECTION = { sale: 'ventas', rent: 'arriendos', project: 'proyectos' } as const;

type Props = {
    section: PublicListingSection;
    title: string;
    /** Los avisos ya filtrados; `null` si no se pudieron cargar. */
    items: PublicListing[] | null;
    initialView: MarketplaceListingView;
};

export function PublicPropertyListingPage({ section, title, items, initialView }: Props) {
    const router = useRouter();
    const searchParams = useSearchParams();
    const [sort, setSort] = useState('recent');
    const [view, setView] = useListingView('simplepropiedades', initialView);

    const cards = useMemo(() => items && sortMarketplaceListings(items, sort).map(publicListingToCard), [items, sort]);

    return (
        <MarketplaceListingPage
            title={title}
            items={cards}
            onRetry={() => router.refresh()}
            sections={SECTIONS.map((option) => (
                <Link key={option.href} href={option.href} className="simple-chip" aria-current={option.section === section ? 'true' : undefined}>{option.label}</Link>
            ))}
            filters={<PropertyFilters section={section} />}
            activeFilters={Array.from(searchParams.values()).filter(Boolean).length}
            sort={sort}
            onSortChange={setSort}
            view={view}
            views={['list', 'grid']}
            onViewChange={setView}
            renderCard={(item, mode) => <PropertyListingCard data={item} mode={mode === 'list' ? 'list' : 'grid'} />}
            ad={<InlineResultAd vertical="propiedades" section={AD_SECTION[section]} />}
            footer={section === 'rent' ? null : (
                <p className="py-4 text-center text-(--fg-muted)">¿Buscas financiamiento? <Link href="/simulador-hipotecario" className="font-semibold text-(--fg) underline underline-offset-4">Simula tu crédito hipotecario</Link></p>
            )}
        />
    );
}
