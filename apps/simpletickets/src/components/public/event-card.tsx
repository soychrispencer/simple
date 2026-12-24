import Link from 'next/link';
import type { TicketEventView } from '@simple/types';
import { BrandIcon } from '@simple/ui/brand';
import { MediaImage } from '@simple/ui/content';
import { formatClp, formatShortDate } from '@/lib/format';

/** Precio de la entrada más barata. */
export function priceFrom(event: TicketEventView): string {
    const prices = event.ticketTypes.map((type) => type.price);
    if (!prices.length) return 'Ver entradas';
    const min = Math.min(...prices);
    return min === 0 ? 'Gratis' : prices.some((price) => price !== min) ? `Desde ${formatClp(min)}` : formatClp(min);
}

/** Tarjeta de evento: afiche limpio; fecha, nombre, lugar y precio debajo. */
export function EventCard({ event }: { event: TicketEventView }) {
    const left = event.ticketTypes.reduce((sum, type) => sum + (type.available ?? 0), 0);
    const tag = event.status === 'sold_out' ? 'Agotado' : left > 0 && left <= 20 ? `Últimas ${left}` : null;
    return (
        <article className="simple-listing">
            <div className="simple-listing__media">
                {event.coverImageUrl
                    ? <MediaImage src={event.coverImageUrl} alt="" loading="lazy" className="size-full object-cover" />
                    : <div className="simple-listing__empty"><BrandIcon appId="simpletickets" size="xl" variant="ghost" /></div>}
                {tag ? <div className="simple-listing__chips"><span>{tag}</span></div> : null}
            </div>
            <Link href={`/evento/${encodeURIComponent(event.slug)}`} className="absolute inset-0 z-1 rounded-[inherit]" aria-label={event.title} />
            <div className="simple-listing__body">
                <p className="simple-listing__detail tabular-nums">{formatShortDate(event.startsAt, event.timezone)}</p>
                <h3 className="simple-listing__title text-xl font-semibold tracking-tight">{event.title}</h3>
                <p className="simple-listing__detail truncate">{event.venueName}{event.venueCommune ? `, ${event.venueCommune}` : ''}</p>
                <p className="simple-listing__price mt-auto pt-1">{priceFrom(event)}</p>
            </div>
        </article>
    );
}

export function EventGrid({ events }: { events: TicketEventView[] }) {
    return <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 lg:gap-5 xl:grid-cols-4">{events.map((event) => <EventCard key={event.id} event={event} />)}</div>;
}
