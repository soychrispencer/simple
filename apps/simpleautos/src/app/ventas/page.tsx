import { buildSimplePageMetadata } from '@simple/config';
import PublicVehicleListingPage from '@/components/listings/public-vehicle-listing-page';

export const metadata = buildSimplePageMetadata('simpleautos', {
    title: 'Autos en venta en Chile',
    description: 'Autos, SUV, camionetas y motos en venta en todo Chile. Filtra por marca, modelo, precio y comuna, y contacta directo.',
});

export default function VentasPage() {
    return (
        <PublicVehicleListingPage
            title="Explora vehículos"
            breadcrumbLabel="Explorar"
            integratedFeed
        />
    );
}
