'use client';

import { useMemo } from 'react';
import { useAuth } from '@simple/auth';
import { useSerenataProfiles } from '@/hooks/use-serenata-profiles';
import { resolveMarketplaceRequestBlock } from '@/lib/marketplace-client-policy';
import type { ProviderGroup } from '@/lib/serenatas-api';

/** Si esta persona puede pedirle una serenata al grupo y, si no, por qué. */
export function useMarketplaceRequestBlock(group: ProviderGroup): { ready: boolean; reason: string | null } {
    const { isLoggedIn, authLoading, user } = useAuth();
    const { profiles, profilesReady } = useSerenataProfiles();
    const block = useMemo(
        () => resolveMarketplaceRequestBlock(profiles, { isLoggedIn, profilesReady, userId: user?.id, group }),
        [group, isLoggedIn, profiles, profilesReady, user?.id],
    );
    if (authLoading || (isLoggedIn && !profilesReady)) return { ready: false, reason: null };
    return { ready: block.allowed, reason: block.allowed ? null : block.reason };
}
