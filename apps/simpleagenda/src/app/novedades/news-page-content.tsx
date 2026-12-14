'use client';

import { NewsList } from '@/components/news/news-list';
import { useAgendaNews } from '@/components/news/use-agenda-news';

export function NewsPageContent() {
    const { items, failed } = useAgendaNews();
    return <NewsList items={items} failed={failed} hidePanelLinks />;
}
