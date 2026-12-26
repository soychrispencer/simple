import { boostSlugsFromFeatured, fetchFeaturedBoostedServer, serverFetch, toSearchParams } from '@simple/utils';
import { ProfessionalsDirectory } from '@/components/public/professionals-directory';
import type { MarketplaceProfessional } from '@/lib/marketplace-professionals';
import { agendaDirectoryFiltersToParams, parseAgendaDirectoryParams } from '@/lib/operator-directory-search';

export default async function ProfesionalesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
    const params = toSearchParams(await searchParams);
    const query = agendaDirectoryFiltersToParams(parseAgendaDirectoryParams(params)).toString();
    const [data, featured] = await Promise.all([
        serverFetch<{ items?: MarketplaceProfessional[] }>(`/api/public/agenda/marketplace/professionals?${query}`, 30),
        fetchFeaturedBoostedServer('agenda', 'marketplace', 12),
    ]);
    return (
        <ProfessionalsDirectory
            key={params.toString()}
            professionals={data?.items ?? null}
            boostedOrder={boostSlugsFromFeatured(featured)}
        />
    );
}
