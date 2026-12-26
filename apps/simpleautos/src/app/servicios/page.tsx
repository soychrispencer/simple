import { buildSimplePageMetadata } from '@simple/config';
import { MarketplacePublicServicesPage } from '@simple/ui/panel';
import { BoostedCatalogSlider } from '@simple/ui/marketplace';
import { loadServicesPage, type CatalogPageProps } from '@simple/ui/marketplace/server';

export const metadata = buildSimplePageMetadata('simpleautos', {
    title: 'Servicios automotrices',
    description: 'Talleres, lavado, mecánica, revisión técnica y asistencia, por comuna.',
});

export default async function ServiciosPage({ searchParams }: CatalogPageProps) {
    const { initial, boosted } = await loadServicesPage('autos', searchParams);
    return (
        <>
            <BoostedCatalogSlider items={boosted} section="services" subtitle="Talleres y servicios con mayor visibilidad." />
            <MarketplacePublicServicesPage vertical="autos" initial={initial} />
        </>
    );
}
