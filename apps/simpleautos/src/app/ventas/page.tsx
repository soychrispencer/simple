import { buildSimplePageMetadata } from '@simple/config';
import { LoadedListings, type ListingPageProps } from '@/components/listings/loaded-listings';

export const metadata = buildSimplePageMetadata('simpleautos', {
    title: 'Autos en venta en Chile',
    description: 'Autos, SUV, camionetas y motos en venta en todo Chile. Filtra por marca, modelo, precio y comuna, y contacta directo.',
});

export default function VentasPage({ searchParams }: ListingPageProps) {
    return (
        <LoadedListings
            title="Autos en Chile"
            searchParams={searchParams}
        />
    );
}
