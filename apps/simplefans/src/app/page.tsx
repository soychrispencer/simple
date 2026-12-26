import { cookies } from 'next/headers';
import { serverFetch } from '@simple/utils';
import type { ExploreCreator } from '@/components/explore-creator-card';
import { FansHome } from '@/components/fans-home';

export default async function HomePage() {
    const guest = !(await cookies()).has('simple_session');
    // En la portada, solo contenido apto para todo público.
    const data = guest ? await serverFetch<{ creators?: ExploreCreator[] }>('/api/fans/explore?kind=all&lane=sfw') : null;
    return <FansHome guest={guest} initialCreators={data?.creators?.slice(0, 8) ?? null} />;
}
