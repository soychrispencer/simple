import { buildSimplePageMetadata } from '@simple/config';
import PublicPropertyListingPage from '@/components/listings/public-property-listing-page';

export const metadata = buildSimplePageMetadata('simplepropiedades', {
    title: 'Arriendo de casas y departamentos en Chile',
    description: 'Casas y departamentos en arriendo. Filtra por comuna, precio y dormitorios, y contacta directo.',
});

export default function ArriendosPage() {
    return (
        <PublicPropertyListingPage
            section="rent"
            title="Propiedades en arriendo"
            breadcrumbLabel="Arriendos"
            description="Catálogo conectado a publicaciones reales activas en SimplePropiedades."
        />
    );
}
