import { buildSimplePageMetadata } from '@simple/config';
import { Suspense } from 'react';
import { MarketplacePublicServicesPage } from '@simple/ui/panel';
import { BoostedCatalogSlider } from '@simple/ui/marketplace';

export const metadata = buildSimplePageMetadata('simpleautos', {
    title: 'Servicios automotrices',
    description: 'Talleres, lavado, mecánica, revisión técnica y asistencia, por comuna.',
});

export default function ServiciosPage() {
    return (
        <Suspense fallback={null}>
            <BoostedCatalogSlider vertical="autos" section="services" subtitle="Talleres y servicios con mayor visibilidad." />
            <MarketplacePublicServicesPage vertical="autos" />
        </Suspense>
    );
}
