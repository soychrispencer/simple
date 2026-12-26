import { buildSimplePageMetadata } from '@simple/config';
import { LoadedListings, type ListingPageProps } from '@/components/listings/loaded-listings';

export const metadata = buildSimplePageMetadata('simplepropiedades', {
    title: 'Propiedades en venta en Chile',
    description: 'Casas, departamentos y terrenos en venta en todo Chile. Filtra por comuna, precio y dormitorios, y contacta directo.',
});

export default function VentasPage({ searchParams }: ListingPageProps) {
    return (
        <LoadedListings
            section="sale"
            title="Propiedades en venta"
            searchParams={searchParams}
        />
    );
}
