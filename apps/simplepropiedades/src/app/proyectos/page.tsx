import { buildSimplePageMetadata } from '@simple/config';
import PublicPropertyListingPage from '@/components/listings/public-property-listing-page';

export const metadata = buildSimplePageMetadata('simplepropiedades', {
    title: 'Proyectos inmobiliarios en Chile',
    description: 'Proyectos nuevos en blanco, en verde y con entrega inmediata, por comuna.',
});

export default function ProyectosPage() {
    return (
        <PublicPropertyListingPage
            section="project"
            title="Proyectos inmobiliarios"
            breadcrumbLabel="Proyectos"
            description="Catálogo conectado a publicaciones reales activas en SimplePropiedades."
        />
    );
}
