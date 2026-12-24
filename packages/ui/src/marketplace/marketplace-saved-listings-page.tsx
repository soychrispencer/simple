'use client';

import { Fragment, useEffect, useState, type ReactNode } from 'react';
import { IconGridDots, IconList } from '@tabler/icons-react';
import {
    ACCOUNT_SAVED_PAGE,
    MARKETPLACE_ACCOUNT_SECTION_TABS,
    PanelAccountShell,
    PanelEmptyState,
    PanelSegmentedToggle,
} from '../panel/index.js';
import { readSavedListings, subscribeSavedListings, syncSavedListingsFromApi, type SavedListingRecord } from '@simple/utils';

type ViewMode = 'grid' | 'list';

/** Avisos guardados de la cuenta. */
export function MarketplaceSavedListingsPage({ storageKey, countLabel, renderCard }: {
    /** Dónde se recuerda la vista elegida en este navegador. */
    storageKey: string;
    countLabel: (count: number) => string;
    renderCard: (item: SavedListingRecord, mode: ViewMode) => ReactNode;
}) {
    const [items, setItems] = useState<SavedListingRecord[]>([]);
    const [viewMode, setViewMode] = useState<ViewMode>(() => {
        if (typeof window === 'undefined') return 'grid';
        const saved = window.localStorage.getItem(storageKey);
        return saved === 'list' ? 'list' : 'grid';
    });

    useEffect(() => {
        const sync = () => setItems(readSavedListings());
        sync();
        void syncSavedListingsFromApi().then(setItems);
        return subscribeSavedListings(sync);
    }, []);

    useEffect(() => {
        if (typeof window !== 'undefined') {
            window.localStorage.setItem(storageKey, viewMode);
        }
    }, [storageKey, viewMode]);

    const description = items.length === 0 ? ACCOUNT_SAVED_PAGE.description : countLabel(items.length);

    return (
        <PanelAccountShell
            activeKey="guardados"
            tabs={MARKETPLACE_ACCOUNT_SECTION_TABS}
            title={ACCOUNT_SAVED_PAGE.title}
            description={description}
            actions={
                items.length > 0 ? (
                    <PanelSegmentedToggle
                        className="shrink-0"
                        size="sm"
                        iconOnly
                        items={[
                            { key: 'grid', label: 'Tarjetas', icon: <IconGridDots size={13} />, ariaLabel: 'Vista vertical' },
                            { key: 'list', label: 'Lista', icon: <IconList size={13} />, ariaLabel: 'Vista horizontal' },
                        ]}
                        activeKey={viewMode}
                        onChange={(key) => setViewMode(key as ViewMode)}
                    />
                ) : null
            }
        >
            {items.length === 0 ? (
                <PanelEmptyState description="Todavía no guardas publicaciones." />
            ) : (
                <div className={viewMode === 'grid' ? 'listings-grid grid w-full grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3' : 'w-full space-y-3'}>
                    {items.map((item) => (
                        <Fragment key={item.id}>{renderCard(item, viewMode)}</Fragment>
                    ))}
                </div>
            )}
        </PanelAccountShell>
    );
}
