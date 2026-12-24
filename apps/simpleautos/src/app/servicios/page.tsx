import { buildSimplePageMetadata } from '@simple/config';
import { Suspense } from 'react';
import { MarketplacePublicServicesPage } from '@simple/ui/panel';
import { BoostedCatalogSlider } from '@/components/featured/boosted-catalog-slider';

export const metadata = buildSimplePageMetadata('simpleautos', {
    title: 'Servicios automotrices',
    description: 'Talleres, lavado, mecánica, revisión técnica y asistencia, por comuna.',
});

export default function ServiciosPage() {
    return (
        <Suspense fallback={null}>
            <BoostedCatalogSlider section="services" />
            <MarketplacePublicServicesPage vertical="autos" />
        </Suspense>
    );
}
