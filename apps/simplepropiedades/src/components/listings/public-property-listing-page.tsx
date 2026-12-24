'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { MarketplaceListingPage, publicListingToCard, sortMarketplaceListings, useListingView } from '@simple/ui/marketplace';
import { InlineResultAd } from '@simple/ui/public-advertising';
import PropertyListingCard, { type PropertyListingCardData } from '@/components/listings/property-listing-card';
import PropertyFilters from '@/components/listings/property-filters';
import { parsePropertyListingSearchParams } from '@/lib/property-search-params';
import { fetchPublicListings, type PublicListing, type PublicListingSection } from '@/lib/public-listings';

const SECTIONS: Array<{ section: PublicListingSection; label: string; href: string }> = [
    { section: 'sale', label: 'Comprar', href: '/ventas' },
    { section: 'rent', label: 'Arrendar', href: '/arriendos' },
    { section: 'project', label: 'Proyectos', href: '/proyectos' },
];

const AD_SECTION = { sale: 'ventas', rent: 'arriendos', project: 'proyectos' } as const;

type Props = { section: PublicListingSection; title: string };

function PublicPropertyListingPageContent({ section, title }: Props) {
    const searchParams = useSearchParams();
    const [items, setItems] = useState<PublicListing[] | null>(null);
    const [failed, setFailed] = useState(false);
    const [attempt, setAttempt] = useState(0);
    const [sort, setSort] = useState('recent');
    const [view, setView] = useListingView('simplepropiedades', ['list', 'grid']);

    useEffect(() => {
        let current = true;
        setItems(null);
        setFailed(false);
        void fetchPublicListings(section, parsePropertyListingSearchParams(searchParams)).then((next) => {
            if (!current) return;
            setItems(next);
            setFailed(next === null);
        });
        return () => { current = false; };
    }, [section, searchParams, attempt]);

    const cards = useMemo(() => items && sortMarketplaceListings(items, sort).map(publicListingToCard), [items, sort]);

    return (
        <MarketplaceListingPage
            title={title}
            items={cards}
            failed={failed}
            onRetry={() => setAttempt((value) => value + 1)}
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

export default function PublicPropertyListingPage(props: Props) {
    return (
        <Suspense fallback={null}>
            <PublicPropertyListingPageContent {...props} />
        </Suspense>
    );
}
