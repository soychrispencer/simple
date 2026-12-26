import Link from 'next/link';
import { ListingRow } from '@simple/ui/marketplace';
import { PublicProviderGroupCard } from '@/components/public/public-provider-group-card';
import type { FeaturedGroup } from '@/lib/featured-groups';
import { profileHrefWithDate } from '@/lib/marketplace-search';

/** Los mariachis de la portada: primero los destacados pagados y después los mejor valorados. */
export function FeaturedMariachisSection({ groups, date }: { groups: FeaturedGroup[] | null; date?: string }) {
    if (!groups?.length) {
        return (
            <section id="destacados" className="simple-card grid scroll-mt-24 justify-items-start gap-2 p-6">
                <h2 className="text-xl font-semibold tracking-tight">{!groups ? 'No pudimos cargar los mariachis' : 'Los primeros mariachis están por llegar'}</h2>
                <p className="text-(--fg-muted)">{!groups ? 'Revisa tu conexión e inténtalo de nuevo.' : 'Si tienes un grupo, publícalo gratis y sé de los primeros.'}</p>
                <Link href="/mariachis" className="simple-chip simple-chip--soft mt-2">Ver el listado</Link>
            </section>
        );
    }

    return (
        <div id="destacados" className="scroll-mt-24">
            <ListingRow title="Destacados" href="/mariachis" linkLabel="Ver todos">
                {groups.map((group) => (
                    <PublicProviderGroupCard key={group.id} group={group} href={profileHrefWithDate(group.slug ?? group.id, date ?? '')} boosted={group.boosted} />
                ))}
            </ListingRow>
        </div>
    );
}
