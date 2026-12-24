import { buildSimplePageMetadata } from '@simple/config';
import PublicVehicleListingPage from '@/components/listings/public-vehicle-listing-page';

export const metadata = buildSimplePageMetadata('simpleautos', {
    title: 'Arriendo de autos en Chile',
    description: 'Vehículos en arriendo en todo Chile. Compara precios, revisa las condiciones y contacta directo a quien publica.',
});

export default function ArriendosPage() {
    return (
        <PublicVehicleListingPage
            section="rent"
            title="Vehículos en arriendo"
            breadcrumbLabel="Arriendos"
        />
    );
}
