import { buildSimplePageMetadata } from '@simple/config';
import { Suspense } from 'react';
import { MarketplacePublicServicesPage } from '@simple/ui/panel';
import { BoostedCatalogSlider } from '@/components/featured/boosted-catalog-slider';

export const metadata = buildSimplePageMetadata('simplepropiedades', {
    title: 'Servicios para tu hogar',
    description: 'Aseo, mudanzas, tasaciones, reparaciones y más, por comuna.',
});

export default function ServiciosPage() {
    return (
        <Suspense fallback={null}>
            <BoostedCatalogSlider section="services" />
            <MarketplacePublicServicesPage vertical="propiedades" />
        </Suspense>
    );
}
