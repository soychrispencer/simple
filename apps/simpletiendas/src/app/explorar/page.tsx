import type { TiendaCategoryView } from '@simple/types';
import { serverFetch, toSearchParams } from '@simple/utils';
import { StoreFrame } from '@/components/layout/store-frame';
import { ProductExplorer } from '@/components/public/product-explorer';
import type { TiendasProductsSearchResponse } from '@/lib/tiendas-api';

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
    const params = toSearchParams(await searchParams);
    const filtered = params.size > 0;
    if (!params.has('sort')) params.set('sort', 'popular');
    params.set('pageSize', '24');
    const [results, categories] = await Promise.all([
        serverFetch<TiendasProductsSearchResponse>(`/api/public/tiendas/products?${params.toString()}`, filtered ? 0 : 60),
        serverFetch<{ categories: TiendaCategoryView[] }>('/api/public/tiendas/categories', 300),
    ]);
    return (
        <StoreFrame>
            <ProductExplorer initial={{ results, categories: categories?.categories ?? null }} />
        </StoreFrame>
    );
}
