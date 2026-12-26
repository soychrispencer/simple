import { buildSimplePageMetadata } from '@simple/config';
import { MarketplacePublicServicesPage } from '@simple/ui/panel';
import { BoostedCatalogSlider } from '@simple/ui/marketplace';
import { loadServicesPage, type CatalogPageProps } from '@simple/ui/marketplace/server';

export const metadata = buildSimplePageMetadata('simplepropiedades', {
    title: 'Servicios para tu hogar',
    description: 'Aseo, mudanzas, tasaciones, reparaciones y más, por comuna.',
});

export default async function ServiciosPage({ searchParams }: CatalogPageProps) {
    const { initial, boosted } = await loadServicesPage('propiedades', searchParams);
    return (
        <>
            <BoostedCatalogSlider items={boosted} section="services" subtitle="Servicios para el hogar con mayor visibilidad." />
            <MarketplacePublicServicesPage vertical="propiedades" initial={initial} />
        </>
    );
}
