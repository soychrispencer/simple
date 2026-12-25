'use client';

import Link from 'next/link';
import { useContext, useEffect, useState } from 'react';
import { IconLock } from '@tabler/icons-react';
import type { SubscriptionCatalogResponse } from '@simple/utils';
import { MARKETPLACE_MI_NEGOCIO_PRO_GATE } from './business-copy.js';
import { resolvePanelBillingFromCatalog } from './business-setup.js';
import { marketplaceMiNegocioHasProAccess } from './marketplace-mi-negocio-access.js';
import { isMarketplaceLaunchActive } from '@simple/utils';
import { PanelButton } from './panel-button.js';
import { PanelSettingsGroups, PanelSettingsShell } from './panel-settings-shell.js';

export type MarketplaceMiNegocioProGateProps = {
    subscriptionHref: string;
    fetchCatalog: () => Promise<SubscriptionCatalogResponse | null>;
    vertical?: 'autos' | 'propiedades';
    children: React.ReactNode;
};

export function MarketplaceMiNegocioProGate({
    subscriptionHref,
    fetchCatalog,
    vertical = 'autos',
    children,
}: MarketplaceMiNegocioProGateProps) {
    const groups = useContext(PanelSettingsGroups);
    const launchActive = isMarketplaceLaunchActive(vertical);
    const [loading, setLoading] = useState(!launchActive);
    const [locked, setLocked] = useState(false);

    useEffect(() => {
        if (launchActive) {
            setLoading(false);
            setLocked(false);
            return;
        }

        let cancelled = false;
        void fetchCatalog().then((catalog) => {
            if (cancelled) return;
            const billing = resolvePanelBillingFromCatalog(catalog, subscriptionHref);
            setLocked(!marketplaceMiNegocioHasProAccess(billing, vertical));
            setLoading(false);
        });
        return () => {
            cancelled = true;
        };
    }, [fetchCatalog, launchActive, subscriptionHref, vertical]);

    if (launchActive) {
        return <>{children}</>;
    }

    if (loading) {
        return <div className="container-app panel-page min-h-[40vh] py-16" aria-busy="true" />;
    }

    if (locked) {
        return (
            <PanelSettingsShell groups={groups ?? []} activeKey="">
            <div className="flex min-h-[50vh] flex-col items-center justify-center py-10 text-center">
                <div
                    className="mx-auto mb-6 flex h-20 w-20 items-center justify-center rounded-full text-(--accent-ink) bg-(--accent)/12"
                >
                    <IconLock size={36} stroke={1.75} />
                </div>
                <h2 className="mb-3 text-2xl font-semibold text-(--fg)">
                    {MARKETPLACE_MI_NEGOCIO_PRO_GATE.title}
                </h2>
                <p className="mx-auto mb-8 max-w-md text-sm leading-relaxed text-(--fg-muted)">
                    {MARKETPLACE_MI_NEGOCIO_PRO_GATE.description}
                </p>
                <Link href={subscriptionHref}>
                    <PanelButton type="button" className="h-11 px-8">
                        {MARKETPLACE_MI_NEGOCIO_PRO_GATE.cta}
                    </PanelButton>
                </Link>
            </div>
            </PanelSettingsShell>
        );
    }

    return <>{children}</>;
}
