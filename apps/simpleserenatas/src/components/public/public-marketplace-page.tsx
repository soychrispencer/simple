'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
    interleaveDirectoryGridItems,
    OperatorDirectoryGrid,
    OperatorDirectoryPageFrame,
} from '@simple/ui/operator-directory';
import { InlineResultAd } from '@simple/ui/public-advertising';
import { SimpleLoading } from '@simple/ui/layout';
import { splitDirectoryByBoostOrder } from '@simple/utils';
import { serenatasPublicNavLinks } from '@/components/layout/landing-header';
import { SerenatasChromeHeader } from '@/components/layout/serenatas-chrome-header';
import { Footer } from '@/components/layout/footer';
import { MobileNav } from '@/components/layout/mobile-nav';
import { MarketplaceSearchPanel } from '@/components/public/marketplace-search-panel';
import { PublicProviderGroupCard } from '@/components/public/public-provider-group-card';
import { MARKETPLACE_SORT_OPTIONS, type MarketplaceGroupSort } from '@/lib/marketplace-group-display';
import {
    formatMarketplaceDate,
    marketplaceApiFilters,
    marketplaceCatalogHref,
    parseMarketplaceSearchParams,
    profileHrefWithDate,
    type MarketplaceSearchFilters,
} from '@/lib/marketplace-search';
import { serenatasApi, type MarketplaceGroupsPage } from '@/lib/serenatas-api';
import {
    clearAllMarketplaceFiltersHref,
    marketplaceActiveFilterChips,
} from '@/lib/marketplace-active-filters';

type Props = {
    /** Los primeros, ya filtrados por el servidor; `null` si no se pudieron cargar. */
    initial: MarketplaceGroupsPage | null;
    /** Los que pagan por aparecer primero. */
    boostedOrder: string[];
};

/** El catálogo parte de cero con cada búsqueda: la página lo monta con los filtros como `key`. */
export function PublicMarketplacePage({ initial, boostedOrder }: Props) {
    const router = useRouter();
    const searchParams = useSearchParams();

    const filters = useMemo(
        () => parseMarketplaceSearchParams(searchParams),
        [searchParams],
    );
    const [draft, setDraft] = useState<MarketplaceSearchFilters>(filters);
    const [more, setMore] = useState<MarketplaceGroupsPage[]>([]);
    const [loadingMore, setLoadingMore] = useState(false);
    const sentinelRef = useRef<HTMLDivElement | null>(null);

    const items = useMemo(() => [initial, ...more].flatMap((page) => page?.items ?? []), [initial, more]);
    const nextOffset = (more.at(-1) ?? initial)?.nextOffset ?? null;
    const hasMore = Boolean((more.at(-1) ?? initial)?.hasMore);
    const total = initial?.total ?? 0;

    const loadMore = useCallback(async (offset: number) => {
        setLoadingMore(true);
        const page = await serenatasApi.marketplaceGroups(marketplaceApiFilters(filters, offset));
        setLoadingMore(false);
        if (page.ok) setMore((current) => [...current, page]);
    }, [filters]);

    useEffect(() => {
        const sentinel = sentinelRef.current;
        if (!sentinel || !hasMore || loadingMore || nextOffset == null) {
            return;
        }

        const observer = new IntersectionObserver(
            (entries) => {
                if (!entries[0]?.isIntersecting) return;
                void loadMore(nextOffset);
            },
            { rootMargin: '240px' },
        );

        observer.observe(sentinel);
        return () => observer.disconnect();
    }, [hasMore, loadingMore, nextOffset, loadMore]);

    const submitSearch = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        router.push(marketplaceCatalogHref(draft));
    };

    const applyCatalogFilters = (patch: Partial<MarketplaceSearchFilters>) => {
        router.push(marketplaceCatalogHref({ ...filters, ...patch }));
    };

    const activeFilterChips = useMemo(() => marketplaceActiveFilterChips(filters), [filters]);
    const countLabel = !initial
        ? 'No disponible por ahora'
        : `${total} mariachi${total === 1 ? '' : 's'}${filters.date ? ` con cupo el ${formatMarketplaceDate(filters.date)}` : ''}`;

    const { boosted, regular } = useMemo(
        () => splitDirectoryByBoostOrder(
            items,
            boostedOrder,
            (group) => group.id,
            (group) => group.slug,
        ),
        [items, boostedOrder],
    );

    const gridItems = useMemo(
        () => interleaveDirectoryGridItems(
            regular,
            (group) => (
                <PublicProviderGroupCard
                    key={group.id}
                    group={group}
                    href={profileHrefWithDate(group.slug, filters.date)}
                />
            ),
            (slotIndex) => (
                <InlineResultAd key={`ad-${slotIndex}`} vertical="serenatas" section="mariachis" className="col-span-full" />
            ),
            6,
        ),
        [filters.date, regular],
    );

    return (
        <div className="simple-bar-space flex min-h-dvh min-w-0 flex-col overflow-x-clip bg-(--bg) text-(--fg)">
            <SerenatasChromeHeader publicLinks={serenatasPublicNavLinks} />

            <main className="flex-1">
                <OperatorDirectoryPageFrame
                    title="Mariachis"
                    status={countLabel}
                    search={<MarketplaceSearchPanel value={draft} onChange={setDraft} onSubmit={submitSearch} />}
                    sort={{ value: filters.sort, options: MARKETPLACE_SORT_OPTIONS, onChange: (sort) => applyCatalogFilters({ sort: sort as MarketplaceGroupSort }) }}
                    filterChips={activeFilterChips}
                    clearFiltersHref={clearAllMarketplaceFiltersHref()}
                    loading={false}
                    error={initial ? null : 'No pudimos cargar mariachis en este momento.'}
                    onRetry={() => router.refresh()}
                    empty={items.length === 0}
                >
                    <OperatorDirectoryGrid>
                        {boosted.map((group) => (
                            <PublicProviderGroupCard key={group.id} group={group} href={profileHrefWithDate(group.slug, filters.date)} boosted />
                        ))}
                        {gridItems}
                    </OperatorDirectoryGrid>
                    {hasMore ? (
                        <div ref={sentinelRef} className="flex justify-center py-4">
                            {loadingMore ? <SimpleLoading label="Cargando más mariachis" /> : null}
                        </div>
                    ) : null}
                </OperatorDirectoryPageFrame>
            </main>

            <Footer />
            <MobileNav />
        </div>
    );
}
