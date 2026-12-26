import { buildSimplePageMetadata } from '@simple/config';
import { LoadedListings, type ListingPageProps } from '@/components/listings/loaded-listings';

export const metadata = buildSimplePageMetadata('simpleautos', {
    title: 'Arriendo de autos en Chile',
    description: 'Vehículos en arriendo en todo Chile. Compara precios, revisa las condiciones y contacta directo a quien publica.',
});

export default function ArriendosPage({ searchParams }: ListingPageProps) {
    return (
        <LoadedListings
            section="rent"
            title="Vehículos en arriendo"
            searchParams={searchParams}
        />
    );
}
