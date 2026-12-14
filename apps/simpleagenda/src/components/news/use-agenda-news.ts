'use client';

import { useCallback, useEffect, useState } from 'react';
import { API_BASE } from '@simple/config';

export type NewsItem = { id: string; title: string; body: string; linkHref: string | null; linkLabel: string | null; publishedAt: string };

const SEEN_KEY = 'simpleagenda:news:seen';
const SEEN_EVENT = 'simpleagenda:news-seen';

/** Novedades publicadas y si hay alguna que este navegador todavía no abrió. */
export function useAgendaNews() {
    const [items, setItems] = useState<NewsItem[] | null>(null);
    const [seen, setSeen] = useState('');
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        const readSeen = () => setSeen(window.localStorage.getItem(SEEN_KEY) ?? '');
        readSeen();
        window.addEventListener(SEEN_EVENT, readSeen);
        let active = true;
        void fetch(`${API_BASE}/api/public/news?app=agenda`)
            .then((response) => response.json() as Promise<{ ok?: boolean; items?: NewsItem[] }>)
            .then((json) => {
                if (!active) return;
                if (json.ok) setItems(json.items ?? []);
                else setFailed(true);
            })
            .catch(() => { if (active) setFailed(true); });
        return () => {
            active = false;
            window.removeEventListener(SEEN_EVENT, readSeen);
        };
    }, []);

    const latest = items?.[0]?.publishedAt ?? '';
    const markSeen = useCallback(() => {
        if (!latest) return;
        window.localStorage.setItem(SEEN_KEY, latest);
        window.dispatchEvent(new Event(SEEN_EVENT));
    }, [latest]);

    return { items, failed, hasUnread: latest > seen, markSeen };
}
