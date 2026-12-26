import { toSearchParams } from '@simple/utils';
import { readListingView } from '@simple/ui/marketplace/server';
import { PublicPropertyListingPage } from '@/components/listings/public-property-listing-page';
import { parsePropertyListingSearchParams } from '@/lib/property-search-params';
import { loadPublicListings, type PublicListingSection } from '@/lib/public-listings';

export type ListingPageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** El listado llega con los avisos puestos: así las fotos empiezan a bajar junto con la página. */
export async function LoadedListings({ section, title, searchParams }: ListingPageProps & { section: PublicListingSection; title: string }) {
    const params = toSearchParams(await searchParams);
    const [items, initialView] = await Promise.all([loadPublicListings(section, parsePropertyListingSearchParams(params)), readListingView('simplepropiedades', ['list', 'grid'])]);
    return <PublicPropertyListingPage section={section} title={title} items={items} initialView={initialView} />;
}
