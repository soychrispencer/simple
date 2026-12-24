'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ListingRow } from '@simple/ui/marketplace';
import { PublicProviderGroupCard } from '@/components/public/public-provider-group-card';
import { fetchFeaturedBoosted } from '@/lib/boost';
import { profileHrefWithDate } from '@/lib/marketplace-search';
import { sortMarketplaceGroups } from '@/lib/marketplace-group-display';
import { serenatasApi, type ProviderGroup } from '@/lib/serenatas-api';
import type { FeaturedBoostItem } from '@simple/utils';

const FEATURED_COUNT = 6;

type FeaturedGroup = ProviderGroup & { boosted?: boolean };

function slugFromHref(href: string): string {
    return href.replace(/^\//, '').split('?')[0]?.trim() ?? '';
}

function parseStartingPrice(priceLabel: string): number | null {
    const digits = priceLabel.replace(/[^\d]/g, '');
    if (!digits) return null;
    const value = Number.parseInt(digits, 10);
    return Number.isFinite(value) ? value : null;
}

function mapBoostToGroup(item: FeaturedBoostItem): FeaturedGroup {
    const subtitleParts = item.subtitle.split(' · ').map((part) => part.trim()).filter(Boolean);
    const comunaBase = subtitleParts[0] ?? null;
    const region = subtitleParts[1] ?? (item.location !== 'Chile' ? item.location : null);
    const imageUrls = item.imageUrls ?? [];
    const coverUrl = imageUrls[0] ?? item.imageUrl ?? null;
    const logoUrl = imageUrls[1] ?? item.imageUrl ?? null;
    const now = new Date().toISOString();

    return {
        id: item.id,
        ownerUserId: item.owner?.id ?? '',
        ownerId: item.owner?.id ?? null,
        name: item.title,
        slug: slugFromHref(item.href),
        description: null,
        logoUrl,
        coverUrl,
        phone: item.owner?.phone ?? null,
        whatsapp: null,
        publicEmail: item.owner?.email ?? null,
        websiteUrl: null,
        instagramUrl: null,
        facebookUrl: null,
        linkedinUrl: null,
        tiktokUrl: null,
        youtubeUrl: null,
        twitterUrl: null,
        region,
        comunaBase,
        countryCode: 'CL',
        serviceComunas: comunaBase ? [comunaBase] : [],
        status: 'active',
        isVerified: false,
        ratingAverage: 0,
        ratingCount: 0,
        startingPrice: parseStartingPrice(item.price),
        activeServicesCount: 0,
        servicesPreview: [],
        createdAt: now,
        updatedAt: now,
        boosted: true,
    };
}

function findGroupMatch(
    item: FeaturedBoostItem,
    catalogById: Map<string, ProviderGroup>,
    catalogBySlug: Map<string, ProviderGroup>,
): FeaturedGroup | null {
    const fromCatalog = catalogById.get(item.id) ?? catalogBySlug.get(slugFromHref(item.href));
    if (!fromCatalog) return null;
    return { ...fromCatalog, boosted: true };
}

async function loadFeaturedGroups(): Promise<{ items: FeaturedGroup[]; error: string | null }> {
    const landingBoosted = await fetchFeaturedBoosted('landing', FEATURED_COUNT);
    const items: FeaturedGroup[] = [];
    const seenKeys = new Set<string>();

    const catalogResponse = await serenatasApi.marketplaceGroups({ limit: 48, offset: 0 });
    const catalog = catalogResponse.ok ? catalogResponse.items : [];
    const catalogById = new Map(catalog.map((group) => [group.id, group]));
    const catalogBySlug = new Map(catalog.map((group) => [group.slug, group]));

    const appendBoostItems = (boostItems: FeaturedBoostItem[]) => {
        for (const item of boostItems) {
            if (items.length >= FEATURED_COUNT) break;
            const key = item.id || slugFromHref(item.href);
            if (!key || seenKeys.has(key)) continue;

            const matched = findGroupMatch(item, catalogById, catalogBySlug);
            if (matched) {
                items.push(matched);
                seenKeys.add(matched.id);
                seenKeys.add(matched.slug);
                continue;
            }

            const mapped = mapBoostToGroup(item);
            if (!mapped.slug) continue;
            items.push(mapped);
            seenKeys.add(mapped.id);
            seenKeys.add(mapped.slug);
        }
    };

    appendBoostItems(landingBoosted);

    if (items.length < FEATURED_COUNT) {
        const marketplaceBoosted = await fetchFeaturedBoosted('marketplace', FEATURED_COUNT - items.length);
        appendBoostItems(marketplaceBoosted);
    }

    if (items.length >= FEATURED_COUNT) {
        return { items: items.slice(0, FEATURED_COUNT), error: null };
    }

    if (!catalogResponse.ok) {
        return {
            items,
            error: items.length === 0 ? (catalogResponse.error ?? 'No pudimos cargar destacados.') : null,
        };
    }

    for (const group of sortMarketplaceGroups(catalog, 'recommended')) {
        if (items.length >= FEATURED_COUNT) break;
        if (seenKeys.has(group.id) || seenKeys.has(group.slug)) continue;
        items.push({ ...group, boosted: false });
        seenKeys.add(group.id);
        seenKeys.add(group.slug);
    }

    return { items, error: null };
}

/** Los mariachis de la portada: primero los destacados pagados y después los mejor valorados. */
export function FeaturedMariachisSection({ date }: { date?: string }) {
    const [featured, setFeatured] = useState<FeaturedGroup[] | null>(null);
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        let cancelled = false;
        void loadFeaturedGroups().then(({ items, error }) => {
            if (cancelled) return;
            setFeatured(items);
            setFailed(Boolean(error));
        });
        return () => { cancelled = true; };
    }, []);

    if (featured?.length === 0) {
        return (
            <section id="destacados" className="simple-card grid scroll-mt-24 justify-items-start gap-2 p-6">
                <h2 className="text-xl font-semibold tracking-tight">{failed ? 'No pudimos cargar los mariachis' : 'Los primeros mariachis están por llegar'}</h2>
                <p className="text-(--fg-muted)">{failed ? 'Revisa tu conexión e inténtalo de nuevo.' : 'Si tienes un grupo, publícalo gratis y sé de los primeros.'}</p>
                <Link href="/mariachis" className="simple-chip simple-chip--soft mt-2">Ver el listado</Link>
            </section>
        );
    }

    return (
        <div id="destacados" className="scroll-mt-24">
            <ListingRow title="Destacados" href="/mariachis" linkLabel="Ver todos">
                {featured
                    ? featured.map((group) => (
                        <PublicProviderGroupCard key={group.id} group={group} href={profileHrefWithDate(group.slug ?? group.id, date ?? '')} boosted={group.boosted} />
                    ))
                    : Array.from({ length: 4 }, (_, index) => <div key={index} className="simple-listing min-h-80 animate-pulse" aria-hidden />)}
            </ListingRow>
        </div>
    );
}
