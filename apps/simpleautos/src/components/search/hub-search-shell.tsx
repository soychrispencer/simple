'use client';

import { Suspense, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { IconSearch } from '@tabler/icons-react';
import { LOCATION_REGIONS } from '@simple/utils';
import { PanelButton } from '@simple/ui/panel';
import HomeSearchBox, { type AutosTab } from './home-searchbox';

type HubSearchTab = AutosTab | 'servicios' | 'productos';

const HUB_TABS: Array<{ key: HubSearchTab; label: string }> = [
    { key: 'comprar', label: 'Comprar' },
    { key: 'arrendar', label: 'Arrendar' },
    { key: 'subastas', label: 'Subastas' },
    { key: 'servicios', label: 'Servicios' },
    { key: 'productos', label: 'Productos' },
];

const CATALOG_META: Record<'servicios' | 'productos', { placeholder: string; path: string }> = {
    servicios: { placeholder: 'Lavado, taller, revisión técnica…', path: '/servicios' },
    productos: { placeholder: 'Zócalos, stickers, protectores…', path: '/productos' },
};

function isListingTab(tab: HubSearchTab): tab is AutosTab {
    return tab === 'comprar' || tab === 'arrendar' || tab === 'subastas';
}

function HubCatalogSearchForm({ mode }: { mode: 'servicios' | 'productos' }) {
    const router = useRouter();
    const meta = CATALOG_META[mode];
    const [query, setQuery] = useState('');
    const [region, setRegion] = useState('');

    function handleSubmit(event: FormEvent) {
        event.preventDefault();
        const params = new URLSearchParams();
        if (query.trim()) params.set('q', query.trim());
        if (region) params.set('region', region);
        const suffix = params.toString() ? `?${params.toString()}` : '';
        router.push(`${meta.path}${suffix}`);
    }

    return (
        <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-3 p-3 sm:p-4 md:grid-cols-[1fr_200px_auto]">
            <div className="relative">
                <IconSearch size={15} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[var(--fg-muted)]" />
                <input
                    className="form-input h-11 pl-10"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder={meta.placeholder}
                />
            </div>
            <select aria-label="Región" className="form-input h-11" value={region} onChange={(event) => setRegion(event.target.value)}>
                <option value="">Todas las regiones</option>
                {LOCATION_REGIONS.map((item) => (
                    <option key={item.id} value={item.name}>{item.name}</option>
                ))}
            </select>
            <PanelButton type="submit" className="h-11">Buscar</PanelButton>
        </form>
    );
}

function HubSearchShellContent() {
    const [activeTab, setActiveTab] = useState<HubSearchTab>('comprar');

    return (
        <section className="container-app relative z-11 -mt-12 mb-10 md:-mt-16">
            <div className="overflow-visible rounded-card border marketplace-search-hero">
                <div className="flex flex-nowrap items-center gap-2 border-b border-[var(--border)] px-3 pb-2 pt-3 sm:px-4">
                    <div className="inline-flex min-w-0 flex-1 overflow-x-auto rounded-xl bg-[var(--bg-subtle)] p-1 [scrollbar-width:none] autos-search-tabs">
                        {HUB_TABS.map((tab) => (
                            <button
                                key={tab.key}
                                type="button"
                                onClick={() => setActiveTab(tab.key)}
                                className={`h-8 shrink-0 rounded-md border px-3 text-sm font-medium transition sm:h-9 sm:px-4 hover:bg-[var(--bg-subtle)] hover:border-[var(--border-strong)] hover:text-[var(--fg)] autos-search-tab ${activeTab === tab.key ? 'autos-search-tab--active' : ''}`}
                            >
                                {tab.label}
                            </button>
                        ))}
                    </div>
                </div>

                {isListingTab(activeTab) ? (
                    <HomeSearchBox listingTab={activeTab} />
                ) : (
                    <HubCatalogSearchForm mode={activeTab} />
                )}
            </div>
        </section>
    );
}

export default function HubSearchShell() {
    return (
        <Suspense fallback={null}>
            <HubSearchShellContent />
        </Suspense>
    );
}
