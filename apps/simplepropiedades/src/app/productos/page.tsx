import { buildSimplePageMetadata } from '@simple/config';
import { MarketplacePublicProductsPage } from '@simple/ui/panel';
import { BoostedCatalogSlider } from '@simple/ui/marketplace';
import { loadProductsPage, type CatalogPageProps } from '@simple/ui/marketplace/server';

export const metadata = buildSimplePageMetadata('simplepropiedades', {
    title: 'Productos para el hogar',
    description: 'Artículos y suministros para tu casa, de negocios chilenos.',
});

export default async function ProductosPage({ searchParams }: CatalogPageProps) {
    const { initial, boosted } = await loadProductsPage('propiedades', searchParams);
    return (
        <>
            <BoostedCatalogSlider items={boosted} section="products" subtitle="Artículos impulsados por negocios verificados." />
            <MarketplacePublicProductsPage vertical="propiedades" initial={initial} />
        </>
    );
}
