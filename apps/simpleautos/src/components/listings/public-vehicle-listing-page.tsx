'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { MarketplaceListingPage, publicListingToCard, sortMarketplaceListings, useListingView, type MarketplaceListingView } from '@simple/ui/marketplace';
import VehicleListingCard from '@/components/listings/vehicle-listing-card';
import { InlineResultAd } from '@simple/ui/public-advertising';
import VehicleFilters, { type VehicleType } from '@/components/listings/vehicle-filters';
import { parseVehicleListingSearchParams, type PublicListing, type PublicListingSection } from '@/lib/public-listings';

const SECTIONS: Array<{ section?: PublicListingSection; label: string; href: string }> = [
    { label: 'Todo', href: '/ventas' },
    { section: 'sale', label: 'Comprar', href: '/ventas?section=sale' },
    { section: 'rent', label: 'Arrendar', href: '/arriendos' },
    { section: 'auction', label: 'Subastas', href: '/subastas' },
];

const AD_SECTION = { sale: 'ventas', rent: 'arriendos', auction: 'subastas' } as const;

type Props = {
    /** Sin ella, la página muestra todo y deja elegir el tipo. */
    section?: PublicListingSection;
    title: string;
    /** Los avisos ya filtrados; `null` si no se pudieron cargar. */
    items: PublicListing[] | null;
    initialView: MarketplaceListingView;
};

export function PublicVehicleListingPage({ section: fixedSection, title, items, initialView }: Props) {
    const router = useRouter();
    const pathname = usePathname() ?? '';
    const searchParams = useSearchParams();
    const [sort, setSort] = useState('recent');
    const [view, setView] = useListingView('simpleautos', initialView);
    const { section: chosenSection, filters } = parseVehicleListingSearchParams(searchParams);
    const section = fixedSection ?? chosenSection;
    const cards = useMemo(() => items && sortMarketplaceListings(items, sort).map(publicListingToCard), [items, sort]);

    const goToSection = (href: string) => {
        const [path, own = ''] = href.split('?');
        const params = new URLSearchParams(searchParams.toString());
        params.delete('section');
        new URLSearchParams(own).forEach((value, key) => params.set(key, value));
        const query = params.toString();
        router.push(query ? `${path}?${query}` : path, { scroll: false });
    };

    return (
        <MarketplaceListingPage
            title={title}
            items={cards}
            onRetry={() => router.refresh()}
            sections={SECTIONS.map((option) => (
                <button key={option.label} type="button" className="simple-chip" aria-pressed={option.section === section} onClick={() => goToSection(option.href)}>{option.label}</button>
            ))}
            filters={<VehicleFilters key={pathname} currentVehicleType={(searchParams.get('vehicle_type') || '') as VehicleType | ''} />}
            activeFilters={Object.keys(filters).length}
            sort={sort}
            onSortChange={setSort}
            view={view}
            views={['list', 'grid', 'feed']}
            onViewChange={setView}
            renderCard={(item, mode) => <VehicleListingCard data={item} mode={mode} />}
            ad={<InlineResultAd vertical="autos" section={AD_SECTION[section ?? 'sale']} />}
            footer={section === 'rent' || section === 'auction' ? null : (
                <p className="py-4 text-center text-(--fg-muted)">¿Necesitas financiamiento? <Link href="/simulador-credito-automotriz" className="font-semibold text-(--fg) underline underline-offset-4">Simula tu crédito</Link></p>
            )}
        />
    );
}
