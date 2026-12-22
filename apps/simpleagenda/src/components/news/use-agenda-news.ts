'use client';

import { useEffect, useState } from 'react';
import { API_BASE } from '@simple/config';

export type NewsItem = { id: string; title: string; body: string; linkHref: string | null; linkLabel: string | null; publishedAt: string };

/** Novedades publicadas desde SimpleAdmin. */
export function useAgendaNews() {
    const [items, setItems] = useState<NewsItem[] | null>(null);
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        let active = true;
        void fetch(`${API_BASE}/api/public/news?app=agenda`)
            .then((response) => response.json() as Promise<{ ok?: boolean; items?: NewsItem[] }>)
            .then((json) => {
                if (!active) return;
                if (json.ok) setItems(json.items ?? []);
                else setFailed(true);
            })
            .catch(() => { if (active) setFailed(true); });
        return () => { active = false; };
    }, []);

    return { items, failed };
}
