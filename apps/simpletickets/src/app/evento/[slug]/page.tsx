import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { TicketEventView } from '@simple/types';
import { Header } from '@/components/layout/header';
import { Footer } from '@/components/layout/footer';
import { EventCheckoutClient } from '@/components/public/event-checkout-client';
import { readCheckoutParams, type EventSearchParams } from '@/lib/checkout-params';
import { formatEventDate } from '@/lib/format';
import { absoluteUrl, loadPublicEvent, SITE_URL } from '@/lib/public-server';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<EventSearchParams> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
    const { slug } = await params;
    const event = await loadPublicEvent(slug);
    if (!event) return { title: 'Evento no encontrado' };
    const description = `${formatEventDate(event.startsAt, event.timezone)} · ${event.venueName}. ${(event.description ?? '').replace(/\s+/g, ' ')}`.trim().slice(0, 200);
    const image = absoluteUrl(event.coverImageUrl);
    const url = `${SITE_URL}/evento/${event.slug}`;
    return {
        title: event.title,
        description,
        alternates: { canonical: url },
        // Privados y con invitación se abren con el enlace, pero no aparecen en buscadores.
        ...(event.visibility && event.visibility !== 'public' ? { robots: { index: false, follow: false } } : {}),
        openGraph: { title: event.title, description, url, type: 'website', locale: 'es_CL', ...(image ? { images: [{ url: image }] } : {}) },
        twitter: { card: 'summary_large_image', title: event.title, description, ...(image ? { images: [image] } : {}) },
    };
}

function eventJsonLd(event: TicketEventView) {
    const url = `${SITE_URL}/evento/${event.slug}`;
    const online = event.modality !== 'in_person';
    const place = { '@type': 'Place', name: event.venueName, address: { '@type': 'PostalAddress', streetAddress: event.venueAddress, addressLocality: event.venueCommune ?? undefined, addressCountry: 'CL' } };
    const virtual = { '@type': 'VirtualLocation', url };
    return {
        '@context': 'https://schema.org',
        '@type': 'Event',
        name: event.title,
        description: event.description ?? undefined,
        startDate: event.startsAt,
        endDate: event.endsAt,
        eventStatus: `https://schema.org/${event.status === 'cancelled' ? 'EventCancelled' : 'EventScheduled'}`,
        eventAttendanceMode: `https://schema.org/${event.modality === 'online' ? 'Online' : event.modality === 'hybrid' ? 'Mixed' : 'Offline'}EventAttendanceMode`,
        location: event.modality === 'online' ? virtual : online ? [place, virtual] : place,
        image: absoluteUrl(event.coverImageUrl) ?? undefined,
        organizer: event.organizer ? { '@type': 'Organization', name: event.organizer.displayName, url: event.organizer.slug ? `${SITE_URL}/organizador/${event.organizer.slug}` : undefined } : undefined,
        offers: event.ticketTypes.map((t) => ({
            '@type': 'Offer', name: t.name, price: t.price, priceCurrency: event.currency || 'CLP', url,
            availability: `https://schema.org/${(t.available ?? 0) > 0 && event.status === 'published' ? 'InStock' : 'SoldOut'}`,
            validFrom: t.salesStartAt ?? undefined,
        })),
    };
}

export default async function EventDetailPage({ params, searchParams }: Props) {
    const { slug } = await params;
    const checkout = readCheckoutParams(await searchParams);
    const event = await loadPublicEvent(slug, checkout.code);
    if (!event) notFound();
    return (
        <>
            {event.visibility === 'public' ? (
                <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(eventJsonLd(event)).replace(/</g, '\\u003c') }} />
            ) : null}
            <Header variant="site" />
            <main className="flex-1"><EventCheckoutClient event={event} params={checkout} /></main>
            <Footer />
        </>
    );
}
