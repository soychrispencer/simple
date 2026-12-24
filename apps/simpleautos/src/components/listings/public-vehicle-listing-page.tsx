'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { MarketplaceListingPage, publicListingToCard, sortMarketplaceListings, useListingView } from '@simple/ui/marketplace';
import { InlineResultAd } from '@simple/ui/public-advertising';
import VehicleListingCard, { type VehicleListingCardData } from '@/components/listings/vehicle-listing-card';
import VehicleFilters, { type VehicleType } from '@/components/listings/vehicle-filters';
import { fetchPublicListings, type PublicListing, type PublicListingSection, type PublicListingsFilters } from '@/lib/public-listings';

const SECTIONS: Array<{ section?: PublicListingSection; label: string; href: string }> = [
    { label: 'Todo', href: '/ventas' },
    { section: 'sale', label: 'Comprar', href: '/ventas?section=sale' },
    { section: 'rent', label: 'Arrendar', href: '/arriendos' },
    { section: 'auction', label: 'Subastas', href: '/subastas' },
];

const FILTER_KEYS = [
    'q', 'region', 'commune', 'price_from', 'price_to', 'brand', 'model', 'year_from', 'year_to', 'fuel', 'vehicle_type',
    'motorcycle_type', 'truck_type', 'truck_body_type', 'bus_type', 'machinery_type', 'nautical_type', 'aerial_type',
] as const satisfies ReadonlyArray<keyof PublicListingsFilters>;

const AD_SECTION = { sale: 'ventas', rent: 'arriendos', auction: 'subastas' } as const;

function parseSection(value: string | null): PublicListingSection | undefined {
    return value === 'sale' || value === 'rent' || value === 'auction' ? value : undefined;
}

type Props = {
    /** Sin ella, la página muestra todo y deja elegir el tipo. */
    section?: PublicListingSection;
    title: string;
};

function PublicVehicleListingPageContent({ section: fixedSection, title }: Props) {
    const router = useRouter();
    const pathname = usePathname() ?? '';
    const searchParams = useSearchParams();
    const [items, setItems] = useState<PublicListing[] | null>(null);
    const [failed, setFailed] = useState(false);
    const [attempt, setAttempt] = useState(0);
    const [sort, setSort] = useState('recent');
    const [view, setView] = useListingView('simpleautos', ['list', 'grid', 'feed']);
    const section = fixedSection ?? parseSection(searchParams.get('section'));

    const filters = useMemo(() => {
        const entries = FILTER_KEYS.map((key) => [key, searchParams.get(key) || undefined] as const).filter(([, value]) => value);
        return Object.fromEntries(entries) as PublicListingsFilters;
    }, [searchParams]);

    useEffect(() => {
        let current = true;
        setItems(null);
        setFailed(false);
        void fetchPublicListings(section, filters).then((next) => {
            if (!current) return;
            setItems(next);
            setFailed(next === null);
        });
        return () => { current = false; };
    }, [section, filters, attempt]);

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
            failed={failed}
            onRetry={() => setAttempt((value) => value + 1)}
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

export default function PublicVehicleListingPage(props: Props) {
    return (
        <Suspense fallback={null}>
            <PublicVehicleListingPageContent {...props} />
        </Suspense>
    );
}
