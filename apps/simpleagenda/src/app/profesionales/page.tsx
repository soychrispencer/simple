import { boostSlugsFromFeatured, fetchFeaturedBoostedServer, serverFetch, toSearchParams } from '@simple/utils';
import { ProfessionalsDirectory } from '@/components/public/professionals-directory';
import type { MarketplaceProfessional } from '@/lib/marketplace-professionals';
import { agendaDirectoryFiltersToParams, EMPTY_AGENDA_DIRECTORY_FILTERS } from '@/lib/operator-directory-search';

export default async function ProfesionalesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
    const params = toSearchParams(await searchParams);
    const query = agendaDirectoryFiltersToParams(EMPTY_AGENDA_DIRECTORY_FILTERS).toString();
    const [data, featured] = await Promise.all([
        // Las búsquedas las pide cada navegador: el servidor de datos limita las lecturas por origen.
        params.size > 0 ? null : serverFetch<{ items?: MarketplaceProfessional[] }>(`/api/public/agenda/marketplace/professionals?${query}`, 60),
        fetchFeaturedBoostedServer('agenda', 'marketplace', 12),
    ]);
    return (
        <ProfessionalsDirectory
            key={params.toString()}
            initial={data?.items ?? null}
            boostedOrder={boostSlugsFromFeatured(featured)}
        />
    );
}
