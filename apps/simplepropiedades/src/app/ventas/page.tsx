import { buildSimplePageMetadata } from '@simple/config';
import PublicPropertyListingPage from '@/components/listings/public-property-listing-page';

export const metadata = buildSimplePageMetadata('simplepropiedades', {
    title: 'Propiedades en venta en Chile',
    description: 'Casas, departamentos y terrenos en venta en todo Chile. Filtra por comuna, precio y dormitorios, y contacta directo.',
});

export default function VentasPage() {
    return (
        <PublicPropertyListingPage
            section="sale"
            title="Propiedades en venta"
            breadcrumbLabel="Ventas"
            description="Catálogo conectado a publicaciones reales activas en SimplePropiedades."
        />
    );
}
