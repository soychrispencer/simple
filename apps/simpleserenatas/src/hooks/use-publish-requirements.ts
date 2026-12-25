'use client';

import { useEffect, useMemo, useState } from 'react';
import { fetchAccountBusinessLegal } from '@simple/utils';
import { serenatasApi, type ProviderGroup } from '@/lib/serenatas-api';
import { countPricedActiveServices, getProviderGroupPublishRequirements, type ProviderGroupBusinessLegal } from '@/lib/provider-group-publish';

/** Lo que falta para publicar el negocio: lo usan el inicio y el botón de publicar. */
export function usePublishRequirements(mariachi: ProviderGroup | null, enabled = true) {
    const [businessLegal, setBusinessLegal] = useState<ProviderGroupBusinessLegal>(null);
    const [legalReady, setLegalReady] = useState(false);
    const [activeServiceCount, setActiveServiceCount] = useState(0);
    const [servicesLoading, setServicesLoading] = useState(false);

    useEffect(() => {
        if (!enabled) return;
        let cancelled = false;
        void fetchAccountBusinessLegal().then((legal) => { if (!cancelled) setBusinessLegal(legal); }).finally(() => { if (!cancelled) setLegalReady(true); });
        return () => { cancelled = true; };
    }, [enabled, mariachi?.updatedAt, mariachi?.accountKind]);

    useEffect(() => {
        if (!enabled || !mariachi?.id) {
            setActiveServiceCount(0);
            return;
        }
        let cancelled = false;
        setServicesLoading(true);
        void serenatasApi.providerGroupServices(mariachi.id).then((response) => {
            if (cancelled) return;
            setServicesLoading(false);
            setActiveServiceCount(response.ok ? countPricedActiveServices(response.items) : 0);
        });
        return () => { cancelled = true; };
    }, [enabled, mariachi?.id, mariachi?.updatedAt]);

    const requirements = useMemo(
        () => getProviderGroupPublishRequirements(mariachi, activeServiceCount, businessLegal),
        [mariachi, activeServiceCount, businessLegal],
    );

    return { requirements, activeServiceCount, businessLegal, loading: !legalReady || servicesLoading };
}
