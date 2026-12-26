'use client';

import { useEffect, useState } from 'react';
import { PanelHomeShelf, type PanelShelfItem } from '@simple/ui/panel';
import { publicFetch } from '@simple/utils';
import { CLIENT_MARKETPLACE_HREF } from '@/lib/client-marketplace';
import { panelSectionHref } from '@/lib/panel-routes';
import { publicMariachiPath } from '@/lib/public-mariachi-routes';
import { syncSavedMariachisFromApi } from '@/lib/saved-mariachis';
import type { ProviderGroup } from '@/lib/serenatas-api';
import { money } from './shared';

/** Los mariachis que guardaste; si aún no guardas ninguno, los mejor evaluados. */
export function ClientShelf() {
    const [shelf, setShelf] = useState<{ title: string; seeAll: { href: string; label: string }; items: PanelShelfItem[] } | null>(null);

    useEffect(() => {
        let active = true;
        void (async () => {
            const saved = await syncSavedMariachisFromApi().catch(() => []);
            if (saved.length > 0) {
                if (active) setShelf({ title: 'Tus guardados', seeAll: { href: panelSectionHref('guardados'), label: 'Ver todos' }, items: saved.map((item) => ({ id: item.id, href: item.href, title: item.title, detail: item.location, price: item.price, image: item.image })) });
                return;
            }
            const data = await publicFetch<{ items?: ProviderGroup[] }>('/api/serenatas/marketplace/groups');
            const best = [...(data?.items ?? [])].sort((a, b) => (b.ratingAverage ?? 0) - (a.ratingAverage ?? 0));
            if (active) setShelf({
                title: 'Mariachis para conocer',
                seeAll: { href: CLIENT_MARKETPLACE_HREF, label: 'Ver todos' },
                items: best.map((item) => ({ id: item.id, href: publicMariachiPath(item.slug), title: item.name, detail: item.comunaBase ?? undefined, price: item.startingPrice ? `Desde ${money(item.startingPrice)}` : undefined, image: item.coverUrl ?? item.logoUrl })),
            });
        })();
        return () => { active = false; };
    }, []);

    return shelf ? <PanelHomeShelf {...shelf} /> : null;
}
