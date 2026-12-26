'use client';

import Link from 'next/link';
import { resolveAppMediaUrl, type FeaturedBoostItem } from '@simple/utils';
import { MediaImage } from '../content/media-image.js';
import { FeaturedBoostSliderSection } from '../featured/index.js';
import { PanelCard } from '../panel/index.js';

type CatalogBoostSection = 'products' | 'services';

const CATALOG_SECTION_META: Record<CatalogBoostSection, { label: string; href: string }> = {
    products: { label: 'Productos', href: '/productos' },
    services: { label: 'Servicios', href: '/servicios' },
};

/** Productos o servicios impulsados, arriba de cada catálogo. */
export function BoostedCatalogSlider({ items, section, subtitle }: {
    items: FeaturedBoostItem[];
    section: CatalogBoostSection;
    subtitle: string;
}) {
    if (items.length === 0) return null;

    const sectionMeta = CATALOG_SECTION_META[section];
    const slides = items.map((item) => ({
        key: item.id,
        node: (
            <Link href={item.href} className="block h-full">
                <PanelCard size="md" className="flex h-full flex-col gap-3 p-4">
                    <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-bg-muted">
                        {item.imageUrl ? (
                            <MediaImage src={resolveAppMediaUrl(item.imageUrl) ?? item.imageUrl} alt={item.title} className="size-full object-cover" />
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
    }));

    return (
        <FeaturedBoostSliderSection
            title={section === 'products' ? 'Productos destacados' : 'Servicios destacados'}
            subtitle={subtitle}
            viewMoreHref={sectionMeta.href}
            viewMoreLabel={`Ver ${sectionMeta.label.toLowerCase()}`}
            tabs={[{ key: section, label: sectionMeta.label }]}
            activeTab={section}
            onTabChange={() => undefined}
            loading={false}
            slides={slides}
            placeholderAspectClass="aspect-4/3"
        />
    );
}
