import { buildSimplePageMetadata } from '@simple/config';
import { LoadedListings, type ListingPageProps } from '@/components/listings/loaded-listings';

export const metadata = buildSimplePageMetadata('simplepropiedades', {
    title: 'Proyectos inmobiliarios en Chile',
    description: 'Proyectos nuevos en blanco, en verde y con entrega inmediata, por comuna.',
});

export default function ProyectosPage({ searchParams }: ListingPageProps) {
    return (
        <LoadedListings
            section="project"
            title="Proyectos inmobiliarios"
            searchParams={searchParams}
        />
    );
}
