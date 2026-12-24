import { buildSimplePageMetadata } from '@simple/config';
import { Suspense } from 'react';
import { MarketplacePublicProductsPage } from '@simple/ui/panel';
import { BoostedCatalogSlider } from '@/components/featured/boosted-catalog-slider';

export const metadata = buildSimplePageMetadata('simpleautos', {
    title: 'Productos y accesorios para tu auto',
    description: 'Protección, stickers, interior, iluminación y más, de negocios chilenos.',
});

export default function ProductosPage() {
    return (
        <Suspense fallback={null}>
            <BoostedCatalogSlider section="products" />
            <MarketplacePublicProductsPage vertical="autos" />
        </Suspense>
    );
}
