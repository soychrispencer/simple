import { serverFetch } from '@simple/utils';
import { StoresPage } from '@/components/public/stores-page';
import type { TiendasStoresListResponse } from '@/lib/tiendas-api';

export const revalidate = 60;

export default async function Page() {
    const data = await serverFetch<TiendasStoresListResponse>('/api/public/tiendas/stores');
    return <StoresPage initial={data?.stores ?? null} />;
}
