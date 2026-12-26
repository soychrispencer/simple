import { serverFetch } from '@simple/utils';
import { CreatorDirectory } from '@/components/creator-directory';
import type { ExploreCreator } from '@/components/explore-creator-card';

export const revalidate = 60;

export default async function ExplorePage() {
    const data = await serverFetch<{ creators?: ExploreCreator[] }>('/api/fans/explore?kind=all&lane=all');
    return <CreatorDirectory initial={data?.creators ?? null} />;
}
