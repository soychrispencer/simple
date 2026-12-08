import type { TicketEventView } from '@simple/types';
import { Header } from '@/components/layout/header';
import { Footer } from '@/components/layout/footer';
import { PublicEventsExplorer } from '@/components/public/public-events-explorer';

export const dynamic = 'force-dynamic';

async function loadInitialEvents(): Promise<TicketEventView[]> {
    const apiBase = process.env.API_INTERNAL_URL || process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:4000';
    try {
        const res = await fetch(`${apiBase}/api/public/tickets/events`, { cache: 'no-store' });
        if (!res.ok) return [];
        const data = (await res.json()) as { ok?: boolean; events?: TicketEventView[] };
        return data.ok && Array.isArray(data.events) ? data.events : [];
    } catch {
        return [];
    }
}

export default async function HomePage() {
    const initialEvents = await loadInitialEvents();
    return (
        <>
            <Header variant="site" />
            <main className="flex-1">
                <PublicEventsExplorer initialEvents={initialEvents} />
            </main>
            <Footer />
        </>
    );
}
