import type { TiendaProductDetailView } from '@simple/types';
import { serverFetch } from '@simple/utils';
import { ProductDetailPage } from '@/components/public/product-detail-page';

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
    const { slug } = await params;
    const data = await serverFetch<{ product?: TiendaProductDetailView }>(`/api/public/tiendas/products/${encodeURIComponent(slug)}`, 30);
    return <ProductDetailPage key={slug} initial={data?.product ?? null} />;
}
