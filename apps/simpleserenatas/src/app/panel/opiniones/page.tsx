'use client';

import { fmtDateMedium } from '@simple/utils';
import { useCallback, useEffect, useState } from 'react';
import { PanelButton, PanelNotice, PanelPageFrame, PanelPageHeader, PanelReviews } from '@simple/ui/panel';
import { useProviderGroupScope } from '@/hooks/use-provider-group-scope';
import { serenatasApi, type ProviderGroupRatingSummary, type ProviderGroupReview } from '@/lib/serenatas-api';

/** Lo que dijeron los clientes de tu mariachi, igual que se ve en tu página pública. */
export default function OpinionesPage() {
    const { group, loading } = useProviderGroupScope();
    const [data, setData] = useState<{ summary: ProviderGroupRatingSummary; items: ProviderGroupReview[] } | null>(null);
    const [failed, setFailed] = useState(false);
    const slug = group?.status === 'active' ? group.slug : null;

    const load = useCallback(async () => {
        if (!slug) return;
        setFailed(false);
        const response = await serenatasApi.marketplaceGroupReviews(slug);
        if (response.ok) setData({ summary: response.summary, items: response.items });
        else setFailed(true);
    }, [slug]);
    useEffect(() => void load(), [load]);

    const waiting = loading || (slug !== null && !data);
    return (
        <PanelPageFrame>
            <PanelPageHeader title="Opiniones" />
            {failed ? (
                <PanelNotice tone="error">
                    No pudimos cargar tus opiniones.
                    <PanelButton className="mt-3" variant="secondary" size="sm" onClick={() => void load()}>Reintentar</PanelButton>
                </PanelNotice>
            ) : (
                <PanelReviews
                    summary={data?.summary}
                    reviews={waiting ? null : (data?.items ?? []).map((item, index) => ({
                        id: `${item.confirmedAt}-${index}`,
                        rating: item.rating,
                        name: 'Cliente',
                        when: fmtDateMedium(item.confirmedAt),
                        comment: item.comment,
                    }))}
                    empty={{ title: 'Aún no hay opiniones', description: 'Después de cada serenata, tu cliente puede calificarla. También se ven en tu página.' }}
                />
            )}
        </PanelPageFrame>
    );
}
