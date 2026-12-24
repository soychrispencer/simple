'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { fetchFeaturedBoosted, resolveAppMediaUrl, type FeaturedBoostItem } from '@simple/utils';
import { FeaturedBoostSliderSection } from '../featured/index.js';
import { PanelCard } from '../panel/index.js';

type CatalogBoostSection = 'products' | 'services';

const CATALOG_SECTION_META: Record<CatalogBoostSection, { label: string; href: string }> = {
    products: { label: 'Productos', href: '/productos' },
    services: { label: 'Servicios', href: '/servicios' },
};

/** Productos o servicios impulsados, arriba de cada catálogo. */
export function BoostedCatalogSlider({ vertical, section, subtitle }: {
    vertical: 'autos' | 'propiedades';
    section: CatalogBoostSection;
    subtitle: string;
}) {
    const [items, setItems] = useState<FeaturedBoostItem[]>([]);
    const [loading, setLoading] = useState(true);
    const sectionMeta = CATALOG_SECTION_META[section];

    const loadItems = useCallback(async () => {
        setLoading(true);
        const featured = await fetchFeaturedBoosted(vertical, section, 12);
        setItems(featured);
        setLoading(false);
    }, [vertical, section]);

    useEffect(() => {
        void loadItems();
    }, [loadItems]);

    const slides = useMemo(
        () => items.map((item) => ({
            key: item.id,
            node: (
                <Link href={item.href} className="block h-full">
                    <PanelCard size="md" className="flex h-full flex-col gap-3 p-4">
                        <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-bg-muted">
                            {item.imageUrl ? (
                                <Image
                                    src={resolveAppMediaUrl(item.imageUrl) ?? item.imageUrl}
                                    alt={item.title}
                                    fill
                                    className="object-cover"
                                    sizes="280px"
                                    unoptimized
                                />
                            ) : null}
                        </div>
                        <div className="space-y-1">
                            <p className="line-clamp-2 text-base font-semibold text-fg">{item.title}</p>
                            <p className="text-sm text-fg-secondary">{item.price}</p>
                            <p className="text-xs text-fg-muted">{item.location}</p>
                        </div>
                    </PanelCard>
                </Link>
            ),
        })),
        [items],
    );

    if (!loading && items.length === 0) return null;

    return (
        <FeaturedBoostSliderSection
            title={section === 'products' ? 'Productos destacados' : 'Servicios destacados'}
            subtitle={subtitle}
            viewMoreHref={sectionMeta.href}
            viewMoreLabel={`Ver ${sectionMeta.label.toLowerCase()}`}
            tabs={[{ key: section, label: sectionMeta.label }]}
            activeTab={section}
            onTabChange={() => undefined}
            loading={loading}
            slides={slides}
            placeholderAspectClass="aspect-4/3"
        />
    );
}
