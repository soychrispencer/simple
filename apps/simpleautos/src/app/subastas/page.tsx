import { buildSimplePageMetadata } from '@simple/config';
import { LoadedListings, type ListingPageProps } from '@/components/listings/loaded-listings';

export const metadata = buildSimplePageMetadata('simpleautos', {
    title: 'Subastas de vehículos en Chile',
    description: 'Vehículos en subasta: revisa el estado, la fecha de término y participa en línea.',
});

export default function SubastasPage({ searchParams }: ListingPageProps) {
    return (
        <LoadedListings
            section="auction"
            title="Subastas de vehículos"
            searchParams={searchParams}
        />
    );
}
