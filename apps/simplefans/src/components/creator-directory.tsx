'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { IconAdjustmentsHorizontal, IconSearch } from '@tabler/icons-react';
import { SimpleTabs } from '@simple/ui/layout';
import { useAuth } from '@simple/auth';
import { fansFetch, useFansDisplayCurrency } from '@/lib/fans-api';
import { CATEGORIES, type FansCategory } from '@/lib/categories';
import { AgeGate18Modal, hasConfirmedAge18, setConfirmedAge18 } from '@/components/age-gate-modal';
import { FansShell } from '@/components/fans-shell';
import { CurrencySelect, ExploreSkeleton } from '@/components/fans-ui';
import { CreatorGrid, ExploreCreatorCard, type ExploreCreator } from '@/components/explore-creator-card';

/** Muestra lo que trajo el servidor y luego lo completa con lo que cada persona sigue. */
export function CreatorDirectory({ initial }: { initial: ExploreCreator[] | null }) {
    const { user, openAuth } = useAuth();
    const [currency, setCurrency] = useFansDisplayCurrency();
    const [loading, setLoading] = useState(!initial);
    const [creators, setCreators] = useState<ExploreCreator[]>(initial ?? []);
    const [searchInput, setSearchInput] = useState('');
    const [debouncedQ, setDebouncedQ] = useState('');
    const [filtersOpen, setFiltersOpen] = useState(false);
    const [category, setCategory] = useState<FansCategory>('all');
    const [kindFilter, setKindFilter] = useState<'all' | 'human' | 'ai'>('all');
    const [laneFilter, setLaneFilter] = useState<'all' | 'sfw' | 'adult_verified'>('all');
    const [onlyVipPass, setOnlyVipPass] = useState(false);
    const [onlyAgenda, setOnlyAgenda] = useState(false);
    const [ageGateOpen, setAgeGateOpen] = useState(false);

    useEffect(() => {
        const t = setTimeout(() => setDebouncedQ(searchInput.trim()), 220);
        return () => clearTimeout(t);
    }, [searchInput]);

    const quiet = useRef(Boolean(initial));
    const loadDirectory = useCallback(async () => {
        if (!quiet.current) setLoading(true);
        quiet.current = false;
        const qs = new URLSearchParams({
            kind: kindFilter,
            lane: laneFilter,
            ...(category !== 'all' ? { category } : {}),
            ...(debouncedQ ? { q: debouncedQ } : {}),
            ...(onlyVipPass ? { vip: '1' } : {}),
            ...(onlyAgenda ? { agenda: '1' } : {}),
        });
        const res = await fansFetch<{ creators?: ExploreCreator[] }>(`/api/fans/explore?${qs.toString()}`);
        if (res.ok) {
            setCreators(res.creators ?? []);
        }
        setLoading(false);
    }, [kindFilter, laneFilter, category, debouncedQ, onlyVipPass, onlyAgenda]);

    useEffect(() => {
        void loadDirectory();
    }, [loadDirectory]);

    async function handleFollowToggle(creatorId: string) {
        if (!user) return openAuth('login');
        const res = await fansFetch<{ following: boolean }>(`/api/fans/follow/${creatorId}`, { method: 'POST' });
        if (res.ok) {
            setCreators((prev) => prev.map((c) => (
                c.id === creatorId
                    ? { ...c, followingByMe: res.following, followersCount: c.followersCount + (res.following ? 1 : -1) }
                    : c
            )));
        }
    }

    const activeFilterCount = (category !== 'all' ? 1 : 0)
        + (kindFilter !== 'all' ? 1 : 0)
        + (laneFilter !== 'all' ? 1 : 0)
        + (onlyVipPass ? 1 : 0)
        + (onlyAgenda ? 1 : 0);

    const clearFilters = () => {
        setCategory('all');
        setKindFilter('all');
        setLaneFilter('all');
        setOnlyVipPass(false);
        setOnlyAgenda(false);
        setSearchInput('');
    };
    // Los destacados van primero, dentro de la misma lista.
    const sorted = [...creators].sort((a, b) => Number(Boolean(b.isFeatured)) - Number(Boolean(a.isFeatured)));

    return (
        <FansShell currency={currency} onCurrencyChange={setCurrency}>
            <div className="container-app simple-enter grid grid-cols-[minmax(0,1fr)] gap-5 py-4 lg:pt-0 lg:pb-8">
                <h1 className="panel-title-row type-page-title">Explorar</h1>

                <div className="simple-search relative!" role="search">
                    <IconSearch size={20} className="shrink-0" aria-hidden />
                    <input
                        type="search"
                        value={searchInput}
                        onChange={(e) => setSearchInput(e.target.value)}
                        placeholder="Nombre, usuario o tema"
                        aria-label="Buscar creadores"
                    />
                    <button type="button" className="simple-search__filters relative" onClick={() => setFiltersOpen((v) => !v)} aria-expanded={filtersOpen} aria-label="Filtros">
                        <IconAdjustmentsHorizontal size={20} aria-hidden />
                        {activeFilterCount > 0 ? <span className="simple-count simple-count--bar">{activeFilterCount}</span> : null}
                    </button>
                </div>

                <div className="xl:flex xl:items-center xl:justify-between xl:gap-3">
                    <SimpleTabs filter label="Tema" items={CATEGORIES} value={category} onChange={setCategory} />
                    <div className="hidden xl:block"><CurrencySelect value={currency} onChange={setCurrency} /></div>
                </div>

                {filtersOpen ? (
                    <div className="simple-card animate-slide-down grid gap-5 p-5">
                        <div className="xl:hidden">
                            <FilterRow title="Moneda"><CurrencySelect value={currency} onChange={setCurrency} /></FilterRow>
                        </div>
                        <FilterRow title="Quién publica">
                            {([['all', 'Todos'], ['human', 'Personas'], ['ai', 'Hechos con IA']] as const).map(([id, label]) => (
                                <button key={id} type="button" className="simple-chip simple-chip--soft" aria-pressed={kindFilter === id} onClick={() => setKindFilter(id)}>{label}</button>
                            ))}
                        </FilterRow>
                        <FilterRow title="Contenido">
                            {([['all', 'Todo'], ['sfw', 'Para todo público'], ['adult_verified', '+18']] as const).map(([id, label]) => (
                                <button
                                    key={id}
                                    type="button"
                                    className="simple-chip simple-chip--soft"
                                    aria-pressed={laneFilter === id}
                                    onClick={() => {
                                        if (id === 'adult_verified' && !hasConfirmedAge18()) setAgeGateOpen(true);
                                        else setLaneFilter(id);
                                    }}
                                >
                                    {label}
                                </button>
                            ))}
                        </FilterRow>
                        <FilterRow title="Además">
                            <button type="button" className="simple-chip simple-chip--soft" aria-pressed={onlyVipPass} onClick={() => setOnlyVipPass((v) => !v)}>Con prueba gratis</button>
                            <button type="button" className="simple-chip simple-chip--soft" aria-pressed={onlyAgenda} onClick={() => setOnlyAgenda((v) => !v)}>Sesiones 1 a 1</button>
                        </FilterRow>
                    </div>
                ) : null}

                {loading ? <ExploreSkeleton count={8} /> : sorted.length === 0 ? (
                    <div className="grid justify-items-start gap-3 py-4">
                        <h2 className="type-section-title">No encontramos a nadie así</h2>
                        <p className="text-(--fg-muted)">Prueba con otra palabra o quita los filtros.</p>
                        <button type="button" className="simple-chip" onClick={clearFilters}>Ver a todos</button>
                    </div>
                ) : (
                    <CreatorGrid>
                        {sorted.map((cr) => <ExploreCreatorCard key={cr.id} cr={cr} displayCurrency={currency} onFollowToggle={(id) => void handleFollowToggle(id)} />)}
                    </CreatorGrid>
                )}
            </div>

            <AgeGate18Modal
                open={ageGateOpen}
                onConfirm={() => {
                    setConfirmedAge18();
                    setLaneFilter('adult_verified');
                    setAgeGateOpen(false);
                }}
                onCancel={() => setAgeGateOpen(false)}
            />
        </FansShell>
    );
}

function FilterRow({ title, children }: { title: string; children: ReactNode }) {
    return (
        <div className="grid gap-2">
            <p className="font-semibold">{title}</p>
            <div className="flex flex-wrap gap-2">{children}</div>
        </div>
    );
}
