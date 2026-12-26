import { serverFetch } from '@simple/utils';
import { PublicStorePage } from '@/components/public/public-store-page';
import type { TiendaPublicStoreResponse } from '@/lib/tiendas-api';

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
    const { slug } = await params;
    const data = await serverFetch<TiendaPublicStoreResponse>(`/api/public/tiendas/stores/${encodeURIComponent(slug)}`, 30);
    return <PublicStorePage key={slug} initial={data} />;
}
