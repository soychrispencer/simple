import { fetchFeaturedBoostedServer, selectRecentPublicListings } from '@simple/utils';
import { HomePage } from '@/components/home/home-page';
import { loadPublicListings } from '@/lib/public-listings';

/** La portada se rehace cada minuto con lo último publicado. */
export const revalidate = 60;

export default async function Page() {
    const [recent, boosted] = await Promise.all([
        loadPublicListings('sale'),
        fetchFeaturedBoostedServer('propiedades', 'sale', 12),
    ]);
    return <HomePage initial={{ recent: recent && selectRecentPublicListings(recent, 12), boosted }} />;
}
