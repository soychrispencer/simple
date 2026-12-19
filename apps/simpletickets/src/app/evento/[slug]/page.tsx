import { notFound } from 'next/navigation';
import type { TicketEventView } from '@simple/types';
import { Header } from '@/components/layout/header';
import { Footer } from '@/components/layout/footer';
import { EventCheckoutClient } from '@/components/public/event-checkout-client';

export const dynamic = 'force-dynamic';

async function loadPublicEvent(slug: string, code?: string | null): Promise<TicketEventView | null> {
    const apiBase = process.env.API_INTERNAL_URL || process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:4000';
    try {
        const qs = code?.trim() ? `?code=${encodeURIComponent(code.trim())}` : '';
        const res = await fetch(`${apiBase}/api/public/tickets/events/${encodeURIComponent(slug)}${qs}`, { cache: 'no-store' });
        if (!res.ok) return null;
        const data = (await res.json()) as { ok?: boolean; event?: TicketEventView };
        return data.ok && data.event ? data.event : null;
    } catch {
        return null;
    }
}

export default async function EventDetailPage({
    params,
    searchParams,
}: {
    params: Promise<{ slug: string }>;
    searchParams: Promise<{ code?: string; invite?: string; ref?: string; promoter?: string }>;
}) {
    const { slug } = await params;
    const sp = await searchParams;
    const initialCode = (sp?.code || sp?.invite || '').trim() || null;
    const initialPromoterCode = (sp?.ref || sp?.promoter || '').trim() || null;
    const event = await loadPublicEvent(slug, initialCode);
    if (!event) notFound();

    return (
        <>
            <Header variant="site" />
            <main className="flex-1">
                <EventCheckoutClient
                    event={event}
                    initialCode={initialCode}
                    initialPromoterCode={initialPromoterCode}
                />
            </main>
            <Footer />
        </>
    );
}
