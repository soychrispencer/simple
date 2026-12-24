import { buildSimplePageMetadata } from '@simple/config';
import { Suspense } from 'react';
import { MarketplacePublicProductsPage } from '@simple/ui/panel';
import { BoostedCatalogSlider } from '@simple/ui/marketplace';

export const metadata = buildSimplePageMetadata('simplepropiedades', {
    title: 'Productos para el hogar',
    description: 'Artículos y suministros para tu casa, de negocios chilenos.',
});

export default function ProductosPage() {
    return (
        <Suspense fallback={null}>
            <BoostedCatalogSlider vertical="propiedades" section="products" subtitle="Artículos impulsados por negocios verificados." />
            <MarketplacePublicProductsPage vertical="propiedades" />
        </Suspense>
    );
}
