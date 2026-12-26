import { buildSimplePageMetadata } from '@simple/config';
import { MarketplacePublicProductsPage } from '@simple/ui/panel';
import { BoostedCatalogSlider } from '@simple/ui/marketplace';
import { loadProductsPage, type CatalogPageProps } from '@simple/ui/marketplace/server';

export const metadata = buildSimplePageMetadata('simpleautos', {
    title: 'Productos y accesorios para tu auto',
    description: 'Protección, stickers, interior, iluminación y más, de negocios chilenos.',
});

export default async function ProductosPage({ searchParams }: CatalogPageProps) {
    const { initial, boosted } = await loadProductsPage('autos', searchParams);
    return (
        <>
            <BoostedCatalogSlider items={boosted} section="products" subtitle="Accesorios impulsados por negocios verificados." />
            <MarketplacePublicProductsPage vertical="autos" initial={initial} />
        </>
    );
}
