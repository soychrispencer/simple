import type { TicketEventView } from '@simple/types';
import { serverFetch } from '@simple/utils';
import { TicketsPage } from '@/components/layout/tickets-page';
import { PublicEventsExplorer } from '@/components/public/public-events-explorer';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
    const data = await serverFetch<{ events?: TicketEventView[] }>('/api/public/tickets/events', 0);
    return (
        <TicketsPage>
            <PublicEventsExplorer initialEvents={data?.events ?? []} />
        </TicketsPage>
    );
}
