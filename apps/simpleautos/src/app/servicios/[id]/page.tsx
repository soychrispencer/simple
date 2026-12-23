import type { Metadata } from 'next';
import { buildSimplePageMetadata } from '@simple/config';
import { CatalogServiceDetailPage } from '@simple/ui/panel';
import { fetchCatalogItemSeo } from '@simple/utils';

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
    const { id } = await params;
    const seo = await fetchCatalogItemSeo('autos', 'services', id);
    return buildSimplePageMetadata('simpleautos', seo ?? { title: 'Servicio no encontrado', description: 'Servicio no encontrado.', index: false });
}

export default function ServicioDetallePage() {
    return <CatalogServiceDetailPage vertical="autos" />;
}
