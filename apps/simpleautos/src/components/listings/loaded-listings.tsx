import { toSearchParams } from '@simple/utils';
import { readListingView } from '@simple/ui/marketplace/server';
import { PublicVehicleListingPage } from '@/components/listings/public-vehicle-listing-page';
import { loadPublicListings, parseVehicleListingSearchParams, type PublicListingSection } from '@/lib/public-listings';

export type ListingPageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** El listado llega con los avisos puestos: así las fotos empiezan a bajar junto con la página. */
export async function LoadedListings({ section, title, searchParams }: ListingPageProps & { section?: PublicListingSection; title: string }) {
    const params = toSearchParams(await searchParams);
    const { section: chosenSection, filters } = parseVehicleListingSearchParams(params);
    const [items, initialView] = await Promise.all([loadPublicListings(section ?? chosenSection, filters), readListingView('simpleautos', ['list', 'grid', 'feed'])]);
    return <PublicVehicleListingPage section={section} title={title} items={items} initialView={initialView} />;
}
