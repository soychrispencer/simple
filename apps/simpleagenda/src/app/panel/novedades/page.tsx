'use client';

import { useEffect } from 'react';
import { PanelPageHeader } from '@simple/ui/panel';
import { NewsList } from '@/components/news/news-list';
import { useAgendaNews } from '@/components/news/use-agenda-news';

export default function PanelNewsPage() {
    const { items, failed, markSeen } = useAgendaNews();

    useEffect(() => { markSeen(); }, [markSeen]);

    return (
        <div className="container-app panel-page py-4 lg:py-8">
            <div className="max-w-3xl space-y-6">
                <PanelPageHeader title="Novedades" description="Lo último que sumamos a SimpleAgenda." />
                <NewsList items={items} failed={failed} />
            </div>
        </div>
    );
}
