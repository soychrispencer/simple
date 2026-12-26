import { serverFetch } from '@simple/utils';
import { HomePage } from '@/components/home/home-page';
import type { TiendasHomeResponse } from '@/lib/tiendas-api';

/** La portada se rehace cada minuto con lo último publicado. */
export const revalidate = 60;

export default async function Page() {
    return <HomePage initial={await serverFetch<TiendasHomeResponse>('/api/public/tiendas/home')} />;
}
