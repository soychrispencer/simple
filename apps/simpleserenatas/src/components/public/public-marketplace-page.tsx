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
import { boostKeysFromFeatured, boostSlugsFromFeatured, splitDirectoryByBoostOrder } from '@simple/utils';
import { serenatasPublicNavLinks } from '@/components/layout/landing-header';
import { SerenatasChromeHeader } from '@/components/layout/serenatas-chrome-header';
import { Footer } from '@/components/layout/footer';
import { MobileNav } from '@/components/layout/mobile-nav';
import { MarketplaceSearchPanel } from '@/components/public/marketplace-search-panel';
import { PublicProviderGroupCard } from '@/components/public/public-provider-group-card';
import { MARKETPLACE_SORT_OPTIONS, type MarketplaceGroupSort } from '@/lib/marketplace-group-display';
import {
    formatMarketplaceDate,
    MARKETPLACE_CATALOG_PAGE_SIZE,
    marketplaceCatalogHref,
    parseMarketplaceSearchParams,
    profileHrefWithDate,
    type MarketplaceSearchFilters,
} from '@/lib/marketplace-search';
import { serenatasApi, type ProviderGroup } from '@/lib/serenatas-api';
import {
    clearAllMarketplaceFiltersHref,
    marketplaceActiveFilterChips,
} from '@/lib/marketplace-active-filters';
import { fetchFeaturedBoosted } from '@/lib/boost';

type LoadStatus = { loading: boolean; error: string | null };

export function PublicMarketplacePage() {
    const router = useRouter();
    const searchParams = useSearchParams();

    const filters = useMemo(
        () => parseMarketplaceSearchParams(searchParams),
        [searchParams],
    );
    const [draft, setDraft] = useState<MarketplaceSearchFilters>(filters);
    const [items, setItems] = useState<ProviderGroup[]>([]);
    const [boostedOrder, setBoostedOrder] = useState<string[]>([]);
    const [total, setTotal] = useState(0);
    const [hasMore, setHasMore] = useState(false);
    const [nextOffset, setNextOffset] = useState<number | null>(null);
    const [status, setStatus] = useState<LoadStatus>({ loading: true, error: null });
    const [loadingMore, setLoadingMore] = useState(false);
    const loadMoreLockRef = useRef(false);
    const sentinelRef = useRef<HTMLDivElement | null>(null);

    useEffect(() => {
        setDraft(filters);
    }, [filters]);

    const loadGroups = useCallback(async (
        next: MarketplaceSearchFilters,
        offset: number,
        append: boolean,
    ) => {
        if (append) {
            if (loadMoreLockRef.current) return;
            loadMoreLockRef.current = true;
            setLoadingMore(true);
        } else {
            setStatus({ loading: true, error: null });
            setItems([]);
            setBoostedOrder([]);
            setTotal(0);
            setHasMore(false);
            setNextOffset(null);
        }

        const response = await serenatasApi.marketplaceGroups({
            country: next.country || undefined,
            region: next.region || undefined,
            comuna: next.comuna || undefined,
            q: next.q || undefined,
            date: next.date || undefined,
            sort: next.sort,
            limit: MARKETPLACE_CATALOG_PAGE_SIZE,
            offset,
        });

        const featured = !append
            ? await fetchFeaturedBoosted('marketplace', 12)
            : [];

        if (append) {
            loadMoreLockRef.current = false;
            setLoadingMore(false);
        }

        if (!response.ok) {
            if (!append) {
                setItems([]);
                setStatus({
                    loading: false,
                    error: response.error ?? 'No pudimos cargar mariachis en este momento.',
                });
            }
            return;
        }

        setTotal(response.total);
        setHasMore(response.hasMore);
        setNextOffset(response.nextOffset);
        setItems((current) => (append ? [...current, ...response.items] : response.items));
        if (!append) {
            setBoostedOrder([
                ...boostKeysFromFeatured(featured),
                ...boostSlugsFromFeatured(featured),
            ]);
            setStatus({ loading: false, error: null });
        }
    }, []);

    useEffect(() => {
        void loadGroups(filters, 0, false);
    }, [filters, loadGroups]);

    useEffect(() => {
        const sentinel = sentinelRef.current;
        if (!sentinel || !hasMore || status.loading || loadingMore || nextOffset == null) {
            return;
        }

        const observer = new IntersectionObserver(
            (entries) => {
                if (!entries[0]?.isIntersecting || loadMoreLockRef.current) return;
                void loadGroups(filters, nextOffset, true);
            },
            { rootMargin: '240px' },
        );

        observer.observe(sentinel);
        return () => observer.disconnect();
    }, [filters, hasMore, status.loading, loadingMore, nextOffset, loadGroups]);

    const submitSearch = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        router.push(marketplaceCatalogHref(draft));
    };

    const applyCatalogFilters = (patch: Partial<MarketplaceSearchFilters>) => {
        router.push(marketplaceCatalogHref({ ...filters, ...patch }));
    };

    const activeFilterChips = useMemo(() => marketplaceActiveFilterChips(filters), [filters]);
    const countLabel = status.loading
        ? 'Buscando…'
        : status.error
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
                    search={<MarketplaceSearchPanel value={draft} onChange={setDraft} onSubmit={submitSearch} loading={status.loading} />}
                    sort={{ value: filters.sort, options: MARKETPLACE_SORT_OPTIONS, onChange: (sort) => applyCatalogFilters({ sort: sort as MarketplaceGroupSort }) }}
                    filterChips={activeFilterChips}
                    clearFiltersHref={clearAllMarketplaceFiltersHref()}
                    loading={status.loading}
                    error={status.error}
                    onRetry={() => void loadGroups(filters, 0, false)}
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
