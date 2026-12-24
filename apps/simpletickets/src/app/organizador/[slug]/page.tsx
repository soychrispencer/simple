import { MediaImage } from '@simple/ui/content';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { IconStarFilled } from '@tabler/icons-react';
import { Header } from '@/components/layout/header';
import { Footer } from '@/components/layout/footer';
import { FollowButton, ShareButton } from '@/components/public/community-buttons';
import { EventCard } from '@/components/public/event-card';
import { OrganizerReviews } from '@/components/public/organizer-reviews';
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
        <>
            <Header variant="site" />
            <main className="container-app flex-1 space-y-8 py-10">
                <section className="flex flex-wrap items-start justify-between gap-5 border-b border-(--border) pb-8">
                    <div className="flex min-w-0 items-start gap-4">
                        {organizer.logoUrl ? <MediaImage src={organizer.logoUrl} alt="" className="h-16 w-16 rounded-2xl border border-(--border) object-cover" /> : null}
                        <div className="min-w-0">
                            <h1 className="type-public-title">{organizer.displayName}</h1>
                            <p className="tickets-nums mt-1.5 flex flex-wrap items-center gap-x-3 text-sm text-(--fg-secondary)">
                                {organizer.rating ? <span className="inline-flex items-center gap-1"><IconStarFilled size={14} className="text-(--accent-ink)" />{organizer.rating.average.toFixed(1)} ({organizer.rating.count})</span> : null}
                                {organizer.followers ? <span>{organizer.followers} {organizer.followers === 1 ? 'seguidor' : 'seguidores'}</span> : null}
                                {contact ? <a href={`mailto:${contact}`} className="underline">{contact}</a> : null}
                            </p>
                            {organizer.bio ? <p className="mt-3 max-w-prose whitespace-pre-line text-sm text-(--fg-secondary)">{organizer.bio}</p> : null}
                        </div>
                    </div>
                    <div className="flex gap-2"><FollowButton slug={slug} /><ShareButton title={organizer.displayName} /></div>
                </section>
                <section>
                    <h2 className="mb-4 text-lg font-semibold text-(--fg)">Próximos eventos</h2>
                    {events.length ? <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">{events.map((e) => <EventCard key={e.id} event={e} />)}</div>
                        : <p className="tickets-card p-8 text-center text-sm text-(--fg-secondary)">No hay fechas publicadas por ahora. Síguelo y te avisamos cuando anuncie una.</p>}
                </section>
                {organizer.rating ? <OrganizerReviews slug={slug} /> : null}
            </main>
            <Footer />
        </>
    );
}
