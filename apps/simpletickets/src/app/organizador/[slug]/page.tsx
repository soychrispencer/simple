import { MediaImage } from '@simple/ui/content';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { IconStarFilled } from '@tabler/icons-react';
import { TicketsPage } from '@/components/layout/tickets-page';
import { FollowButton, ShareButton } from '@/components/public/community-buttons';
import { EventGrid } from '@/components/public/event-card';
import { OrganizerReviews } from '@/components/public/organizer-reviews';
import { plural } from '@/lib/format';
import { loadOrganizer, SITE_URL } from '@/lib/public-server';

export const dynamic = 'force-dynamic';
type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
    const data = await loadOrganizer((await params).slug);
    if (!data) return { title: 'Organizador no encontrado' };
    return { title: data.organizer.displayName, description: data.organizer.bio?.slice(0, 200) || `Próximos eventos de ${data.organizer.displayName}`, alternates: { canonical: `${SITE_URL}/organizador/${data.organizer.slug}` } };
}

export default async function OrganizerPublicPage({ params }: Props) {
    const { slug } = await params;
    const data = await loadOrganizer(slug);
    if (!data) notFound();
    const { organizer, events } = data;
    const contact = organizer.supportEmail || organizer.contactEmail;
    return (
        <TicketsPage>
            <div className="container-app simple-enter grid grid-cols-[minmax(0,1fr)] gap-10 pt-3 pb-12 lg:pt-8 lg:pb-16">
                <header className="grid gap-5">
                    {organizer.logoUrl ? <MediaImage src={organizer.logoUrl} alt="" className="size-20 rounded-full object-cover" /> : null}
                    <h1 className="type-public-title">{organizer.displayName}</h1>
                    {organizer.rating || organizer.followers ? (
                        <p className="flex flex-wrap items-center gap-x-4 text-(--fg-muted) tabular-nums">
                            {organizer.rating ? <span className="inline-flex items-center gap-1"><IconStarFilled size={16} aria-hidden />{organizer.rating.average.toFixed(1)}, {plural(organizer.rating.count, 'opinión', 'opiniones')}</span> : null}
                            {organizer.followers ? <span>{plural(organizer.followers, 'seguidor', 'seguidores')}</span> : null}
                        </p>
                    ) : null}
                    {organizer.bio ? <p className="max-w-[60ch] leading-relaxed whitespace-pre-line text-(--fg-secondary)">{organizer.bio}</p> : null}
                    <div className="flex flex-wrap gap-2">
                        <FollowButton slug={slug} />
                        <ShareButton title={organizer.displayName} />
                        {contact ? <a href={`mailto:${contact}`} className="simple-chip">Escribir</a> : null}
                    </div>
                </header>
                <section className="grid gap-4">
                    <h2 className="type-section-title">Próximos eventos</h2>
                    {events.length ? <EventGrid events={events} /> : (
                        <div className="simple-card p-6">
                            <p className="text-xl font-semibold tracking-tight">No hay fechas por ahora</p>
                            <p className="mt-1 text-(--fg-muted)">Síguelo y te avisamos cuando anuncie una.</p>
                        </div>
                    )}
                </section>
                {organizer.rating ? <OrganizerReviews slug={slug} /> : null}
            </div>
        </TicketsPage>
    );
}
