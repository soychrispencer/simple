'use client';

import { Suspense, useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { API_BASE } from '@simple/config';
import {
    interleaveDirectoryGridItems,
    OperatorDirectoryGrid,
    OperatorDirectoryPageFrame,
    OperatorSearchShell,
} from '@simple/ui/operator-directory';
import { InlineResultAd } from '@simple/ui/public-advertising';
import { boostSlugsFromFeatured, splitDirectoryByBoostOrder } from '@simple/utils';
import { PublicProfessionalCard } from '@/components/public/public-professional-card';
import { fetchFeaturedBoosted } from '@/lib/boost';
import {
    DIRECTORY_FALLBACK_PROFESSIONALS,
    type MarketplaceProfessional,
} from '@/lib/marketplace-professionals';
import {
    AGENDA_DIRECTORY_SEARCH_COPY,
    AGENDA_DIRECTORY_SEARCH_FIELDS,
    AGENDA_DIRECTORY_SORT_OPTIONS,
    agendaDirectoryActiveFilterChips,
    agendaDirectoryFiltersToParams,
    agendaDirectoryHref,
    EMPTY_AGENDA_DIRECTORY_FILTERS,
    parseAgendaDirectoryParams,
    type AgendaDirectoryFilters,
} from '@/lib/operator-directory-search';

const QUICK_PROFESSION_CHIPS = [
    { label: 'Psicología', value: 'psicolog' },
    { label: 'Estética', value: 'estetic' },
    { label: 'Nutrición', value: 'nutrici' },
    { label: 'Kinesiología', value: 'kinesi' },
    { label: 'Dental', value: 'dental' },
    { label: 'Barbería', value: 'barber' },
    { label: 'Peluquería', value: 'peluquer' },
    { label: 'Enfermería', value: 'enfermer' },
] as const;

function sortProfessionals(items: MarketplaceProfessional[], sort: AgendaDirectoryFilters['sort']) {
    if (sort === 'name_asc') {
        return [...items].sort((a, b) => (a.displayName ?? '').localeCompare(b.displayName ?? '', 'es'));
    }
    return items;
}

function filterFallbackProfessionals(filters: AgendaDirectoryFilters): MarketplaceProfessional[] {
    return DIRECTORY_FALLBACK_PROFESSIONALS.filter((item) => {
        if (filters.q) {
            const query = filters.q.toLowerCase().trim();
            const matchesName = (item.displayName ?? '').toLowerCase().includes(query);
            const matchesProfession = (item.profession ?? '').toLowerCase().includes(query);
            const matchesHeadline = (item.headline ?? '').toLowerCase().includes(query);
            const matchesCity = (item.city ?? '').toLowerCase().includes(query);
            if (!matchesName && !matchesProfession && !matchesHeadline && !matchesCity) {
                return false;
            }
        }
        if (filters.locality) {
            const loc = filters.locality.toLowerCase().trim();
            const matchesLoc = (item.city ?? '').toLowerCase().includes(loc) || (item.region ?? '').toLowerCase().includes(loc);
            if (!matchesLoc) return false;
        }
        if (filters.profession) {
            const prof = filters.profession.toLowerCase().trim();
            const matchesProf = (item.profession ?? '').toLowerCase().includes(prof);
            if (!matchesProf) return false;
        }
        if (filters.modality === 'online' && !item.servesOnline) return false;
        if (filters.modality === 'presential' && !item.servesPresential) return false;
        return true;
    });
}

export default function ProfesionalesPage() {
    return (
        <Suspense fallback={<div className="container-app py-8 text-sm text-fg-muted">Cargando profesionales…</div>}>
            <ProfesionalesPageInner />
        </Suspense>
    );
}

function ProfesionalesPageInner() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const filters = useMemo(() => parseAgendaDirectoryParams(searchParams), [searchParams]);
    const [draft, setDraft] = useState(filters);
    const [items, setItems] = useState<MarketplaceProfessional[]>([]);
    const [boostedOrder, setBoostedOrder] = useState<string[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        setDraft(filters);
    }, [filters]);

    const load = useCallback(async (next: AgendaDirectoryFilters) => {
        setLoading(true);
        setError(null);
        try {
            const params = agendaDirectoryFiltersToParams(next);
            const response = await fetch(`${API_BASE}/api/public/agenda/marketplace/professionals?${params.toString()}`);
            const data = (await response.json().catch(() => null)) as {
                ok?: boolean;
                items?: MarketplaceProfessional[];
                error?: string;
            } | null;

            let loadedItems: MarketplaceProfessional[] = [];
            if (response.ok && data?.ok && Array.isArray(data.items) && data.items.length > 0) {
                loadedItems = data.items;
            } else {
                // Si la base aún no tiene profesionales o el endpoint está vacío, usamos los perfiles modelo garantizados
                loadedItems = filterFallbackProfessionals(next);
            }

            const featured = await fetchFeaturedBoosted('marketplace', 12).catch(() => []);
            setBoostedOrder(boostSlugsFromFeatured(featured));
            setItems(sortProfessionals(loadedItems, next.sort));
            setError(null);
        } catch {
            const fallback = filterFallbackProfessionals(next);
            setItems(sortProfessionals(fallback, next.sort));
            setBoostedOrder([]);
            setError(null);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void load(filters);
    }, [filters, load]);

    const submitSearch = (event: FormEvent) => {
        event.preventDefault();
        router.push(agendaDirectoryHref({ ...draft, sort: filters.sort }));
    };

    const applyFilters = (patch: Partial<AgendaDirectoryFilters>) => {
        router.push(agendaDirectoryHref({ ...filters, ...patch }));
    };

    const activeChips = useMemo(() => agendaDirectoryActiveFilterChips(filters), [filters]);
    const status = loading ? 'Buscando…' : error ? 'No disponible por ahora' : `${items.length} profesional${items.length === 1 ? '' : 'es'}`;

    const { boosted, regular } = useMemo(
        () => splitDirectoryByBoostOrder(items, boostedOrder, (item) => item.slug),
        [items, boostedOrder],
    );

    const gridItems = useMemo(
        () => interleaveDirectoryGridItems(
            regular,
            (item) => <PublicProfessionalCard key={item.slug} professional={item} />,
            (slotIndex) => (
                <InlineResultAd key={`ad-${slotIndex}`} vertical="agenda" section="professionals" className="col-span-full" />
            ),
            6,
        ),
        [regular],
    );

    return (
        <OperatorDirectoryPageFrame
            title="Encuentra un profesional"
            status={status}
            search={(
                <OperatorSearchShell
                    value={draft}
                    onChange={(next) => setDraft({ ...draft, ...next })}
                    onSubmit={submitSearch}
                    fields={[...AGENDA_DIRECTORY_SEARCH_FIELDS]}
                    copy={AGENDA_DIRECTORY_SEARCH_COPY}
                    loading={loading}
                />
            )}
            quick={(
                <div className="simple-scroll-row -mx-(--container-pad) px-(--container-pad)" role="group" aria-label="Rubros populares">
                    {QUICK_PROFESSION_CHIPS.map((chip) => {
                        const active = filters.profession.toLowerCase() === chip.value;
                        return (
                            <button key={chip.value} type="button" className="simple-chip" aria-pressed={active} onClick={() => applyFilters({ profession: active ? '' : chip.value })}>
                                {chip.label}
                            </button>
                        );
                    })}
                </div>
            )}
            sort={{ value: filters.sort, options: AGENDA_DIRECTORY_SORT_OPTIONS, onChange: (sort) => applyFilters({ sort: sort as AgendaDirectoryFilters['sort'] }) }}
            // El rubro elegido ya se ve marcado arriba.
            filterChips={activeChips.filter((chip) => chip.id !== 'profession' || !QUICK_PROFESSION_CHIPS.some((quick) => quick.value === filters.profession.toLowerCase()))}
            clearFiltersHref={agendaDirectoryHref(EMPTY_AGENDA_DIRECTORY_FILTERS)}
            loading={loading}
            error={error}
            onRetry={() => void load(filters)}
            empty={items.length === 0}
        >
            <OperatorDirectoryGrid>
                {boosted.map((professional) => <PublicProfessionalCard key={professional.slug} professional={{ ...professional, boosted: true }} />)}
                {gridItems}
            </OperatorDirectoryGrid>
        </OperatorDirectoryPageFrame>
    );
}
