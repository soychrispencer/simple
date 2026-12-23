import type { Metadata } from 'next';
import { buildSimplePageMetadata } from '@simple/config';
import { CatalogProductDetailPage } from '@simple/ui/panel';
import { fetchCatalogItemSeo } from '@simple/utils';

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
    const { id } = await params;
    const seo = await fetchCatalogItemSeo('propiedades', 'products', id);
    return buildSimplePageMetadata('simplepropiedades', seo ?? { title: 'Producto no encontrado', description: 'Producto no encontrado.', index: false });
}

export default function ProductoDetallePage() {
    return <CatalogProductDetailPage vertical="propiedades" />;
}
