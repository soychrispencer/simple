import { buildSimplePageMetadata } from '@simple/config';
import { LoadedListings, type ListingPageProps } from '@/components/listings/loaded-listings';

export const metadata = buildSimplePageMetadata('simplepropiedades', {
    title: 'Arriendo de casas y departamentos en Chile',
    description: 'Casas y departamentos en arriendo. Filtra por comuna, precio y dormitorios, y contacta directo.',
});

export default function ArriendosPage({ searchParams }: ListingPageProps) {
    return (
        <LoadedListings
            section="rent"
            title="Propiedades en arriendo"
            searchParams={searchParams}
        />
    );
}
