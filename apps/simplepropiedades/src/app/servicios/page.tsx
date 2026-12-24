import { buildSimplePageMetadata } from '@simple/config';
import { Suspense } from 'react';
import { MarketplacePublicServicesPage } from '@simple/ui/panel';
import { BoostedCatalogSlider } from '@simple/ui/marketplace';

export const metadata = buildSimplePageMetadata('simplepropiedades', {
    title: 'Servicios para tu hogar',
    description: 'Aseo, mudanzas, tasaciones, reparaciones y más, por comuna.',
});

export default function ServiciosPage() {
    return (
        <Suspense fallback={null}>
            <BoostedCatalogSlider vertical="propiedades" section="services" subtitle="Servicios para el hogar con mayor visibilidad." />
            <MarketplacePublicServicesPage vertical="propiedades" />
        </Suspense>
    );
}
