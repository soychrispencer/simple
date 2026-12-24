import { buildSimplePageMetadata } from '@simple/config';
import { Suspense } from 'react';
import { MarketplacePublicProductsPage } from '@simple/ui/panel';
import { BoostedCatalogSlider } from '@simple/ui/marketplace';

export const metadata = buildSimplePageMetadata('simpleautos', {
    title: 'Productos y accesorios para tu auto',
    description: 'Protección, stickers, interior, iluminación y más, de negocios chilenos.',
});

export default function ProductosPage() {
    return (
        <Suspense fallback={null}>
            <BoostedCatalogSlider vertical="autos" section="products" subtitle="Accesorios impulsados por negocios verificados." />
            <MarketplacePublicProductsPage vertical="autos" />
        </Suspense>
    );
}
