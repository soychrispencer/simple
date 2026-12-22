'use client';

import { useAuth } from '@simple/auth';
import { NewsList } from '@/components/news/news-list';
import { useAgendaNews } from '@/components/news/use-agenda-news';

export function NewsPageContent() {
    const { user } = useAuth();
    const { items, failed } = useAgendaNews();
    // Los botones que llevan al panel solo le sirven a quien tiene la sesión abierta.
    return <NewsList items={items} failed={failed} hidePanelLinks={!user} />;
}
