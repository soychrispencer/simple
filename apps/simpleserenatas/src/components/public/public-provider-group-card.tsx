'use client';

import { OperatorDirectoryCard } from '@simple/ui/listings';
import { MariachiSaveButton } from '@/components/public/mariachi-save-button';
import { formatLandingMoney } from '@/lib/marketplace-display';
import { cardFeaturedService, formatGroupRating, isRecentlyCreatedGroup, profileLocation } from '@/lib/marketplace-group-display';
import type { ProviderGroup } from '@/lib/serenatas-api';

export function PublicProviderGroupCard({ group, href, boosted = false }: { group: ProviderGroup; href: string; boosted?: boolean }) {
    const featured = cardFeaturedService(group);
    const rating = formatGroupRating(group);
    const tags = [boosted ? 'Destacado' : null, isRecentlyCreatedGroup(group) ? 'Nuevo' : null].filter((tag) => tag !== null);

    return (
        <OperatorDirectoryCard
            appId="simpleserenatas"
            href={href}
            name={group.name}
            coverUrl={group.coverUrl}
            logoUrl={group.logoUrl}
            tags={tags}
            details={[
                [rating ? `★ ${rating}` : null, profileLocation(group)].filter(Boolean).join(', '),
                featured?.details,
            ]}
            foot={group.startingPrice ? (
                <span className="simple-listing__price"><span className="text-sm font-normal text-(--fg-muted)">Desde </span>{formatLandingMoney(group.startingPrice)}</span>
            ) : <span className="font-semibold">Precio a consultar</span>}
            action={<MariachiSaveButton providerGroupId={group.id} />}
        />
    );
}
