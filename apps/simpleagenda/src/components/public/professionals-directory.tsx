'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
    interleaveDirectoryGridItems,
    OperatorDirectoryGrid,
    OperatorDirectoryPageFrame,
    OperatorSearchShell,
} from '@simple/ui/operator-directory';
import { InlineResultAd } from '@simple/ui/public-advertising';
import { publicFetch, splitDirectoryByBoostOrder } from '@simple/utils';
import { PublicProfessionalCard } from '@/components/public/public-professional-card';
import type { MarketplaceProfessional } from '@/lib/marketplace-professionals';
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

type Props = {
    /** Los que ya trajo el servidor; `null` si hay que pedirlos desde aquí. */
    initial: MarketplaceProfessional[] | null;
    /** Los que pagan por aparecer primero. */
    boostedOrder: string[];
};

/** El buscador de profesionales. La página lo monta de nuevo con cada búsqueda. */
export function ProfessionalsDirectory({ initial, boostedOrder }: Props) {
    const router = useRouter();
    const searchParams = useSearchParams();
    const filters = useMemo(() => parseAgendaDirectoryParams(searchParams), [searchParams]);
    const [draft, setDraft] = useState(filters);
    const [professionals, setProfessionals] = useState(initial);
    const [loading, setLoading] = useState(!initial);

    const load = useCallback(async () => {
        setLoading(true);
        const data = await publicFetch<{ items?: MarketplaceProfessional[] }>(`/api/public/agenda/marketplace/professionals?${agendaDirectoryFiltersToParams(filters).toString()}`);
        setProfessionals(data?.items ?? null);
        setLoading(false);
    }, [filters]);

    useEffect(() => {
        if (!initial) void load();
    }, [initial, load]);

    const items = useMemo(() => sortProfessionals(professionals ?? [], filters.sort), [filters.sort, professionals]);

    const submitSearch = (event: FormEvent) => {
        event.preventDefault();
        router.push(agendaDirectoryHref({ ...draft, sort: filters.sort }));
    };

    const applyFilters = (patch: Partial<AgendaDirectoryFilters>) => {
        router.push(agendaDirectoryHref({ ...filters, ...patch }));
    };

    const activeChips = useMemo(() => agendaDirectoryActiveFilterChips(filters), [filters]);
    const status = loading ? 'Buscando…' : !professionals ? 'No disponible por ahora' : `${items.length} profesional${items.length === 1 ? '' : 'es'}`;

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
            error={professionals ? null : 'No pudimos cargar los profesionales. Inténtalo de nuevo.'}
            onRetry={() => void load()}
            empty={items.length === 0}
        >
            <OperatorDirectoryGrid>
                {boosted.map((professional) => <PublicProfessionalCard key={professional.slug} professional={{ ...professional, boosted: true }} />)}
                {gridItems}
            </OperatorDirectoryGrid>
        </OperatorDirectoryPageFrame>
    );
}
