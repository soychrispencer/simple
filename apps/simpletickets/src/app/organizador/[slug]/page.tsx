import Link from 'next/link';
import { notFound } from 'next/navigation';
import { IconCalendar, IconMapPin, IconTicket } from '@tabler/icons-react';
import type { TicketEventView, TicketOrganizerView } from '@simple/types';
import { Header } from '@/components/layout/header';
import { Footer } from '@/components/layout/footer';
import { formatClp, formatShortDate } from '@/lib/format';

export const dynamic = 'force-dynamic';

async function loadOrganizer(slug: string): Promise<{ organizer: TicketOrganizerView; events: TicketEventView[] } | null> {
    const apiBase = process.env.API_INTERNAL_URL || process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:4000';
    try {
        const res = await fetch(`${apiBase}/api/public/tickets/organizers/${encodeURIComponent(slug)}`, { cache: 'no-store' });
        if (!res.ok) return null;
        const data = (await res.json()) as { ok?: boolean; organizer?: TicketOrganizerView; events?: TicketEventView[] };
        if (!data.ok || !data.organizer) return null;
        return { organizer: data.organizer, events: data.events ?? [] };
    } catch {
        return null;
    }
}

export default async function OrganizerPublicPage({ params }: { params: Promise<{ slug: string }> }) {
    const { slug } = await params;
    const payload = await loadOrganizer(slug);
    if (!payload) notFound();

    const { organizer, events } = payload;

    return (
        <>
            <Header variant="site" />
            <main className="flex-1">
                <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
                    <div className="rounded-2xl border border-(--border) bg-(--surface) p-6">
                        <h1 className="text-2xl font-semibold text-(--fg)">{organizer.displayName}</h1>
                        {organizer.bio ? (
                            <p className="mt-2 max-w-2xl text-sm text-(--fg-secondary)">{organizer.bio}</p>
                        ) : null}
                        {organizer.supportEmail || organizer.contactEmail ? (
                            <p className="mt-3 text-xs text-(--fg-muted)">
                                Contacto organizador: {organizer.supportEmail || organizer.contactEmail}
                            </p>
                        ) : null}
                    </div>

                    <h2 className="mt-8 mb-4 text-lg font-semibold text-(--fg)">Eventos publicados ({events.length})</h2>
                    {events.length === 0 ? (
                        <div className="rounded-2xl border border-(--border) bg-(--surface) p-8 text-center text-sm text-(--fg-muted)">
                            Este organizador no tiene eventos próximos publicados por ahora.
                        </div>
                    ) : (
                        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                            {events.map((event) => {
                                const prices = event.ticketTypes.map((t) => t.price);
                                const minPrice = prices.length ? Math.min(...prices) : 0;
                                return (
                                    <Link
                                        key={event.id}
                                        href={`/evento/${encodeURIComponent(event.slug)}`}
                                        className="flex flex-col overflow-hidden rounded-2xl border border-(--border) bg-(--surface) hover:border-(--border-strong)"
                                    >
                                        <div className="aspect-[16/10] bg-(--bg-subtle)">
                                            {event.coverImageUrl ? (
                                                <img src={event.coverImageUrl} alt={event.title} className="h-full w-full object-cover" />
                                            ) : (
                                                <div className="flex h-full items-center justify-center text-(--fg-muted)">
                                                    <IconTicket size={32} />
                                                </div>
                                            )}
                                        </div>
                                        <div className="p-4 space-y-1.5">
                                            <div className="flex items-center gap-1.5 text-xs font-medium text-(--accent)">
                                                <IconCalendar size={14} />
                                                <span>{formatShortDate(event.startsAt, event.timezone)}</span>
                                            </div>
                                            <h3 className="text-base font-semibold text-(--fg)">{event.title}</h3>
                                            <div className="flex items-center gap-1.5 text-xs text-(--fg-muted)">
                                                <IconMapPin size={14} />
                                                <span>{event.venueName}</span>
                                            </div>
                                            <p className="pt-2 text-sm font-semibold text-(--fg)">
                                                {minPrice === 0 ? 'Gratis' : `Desde ${formatClp(minPrice)}`}
                                            </p>
                                        </div>
                                    </Link>
                                );
                            })}
                        </div>
                    )}
                </div>
            </main>
            <Footer />
        </>
    );
}
