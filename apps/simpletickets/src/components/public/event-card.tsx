import { MediaImage } from '@simple/ui/content';
import Link from 'next/link';
import { IconCalendar, IconMapPin, IconTicket } from '@tabler/icons-react';
import type { TicketEventView } from '@simple/types';
import { formatClp, formatShortDate } from '@/lib/format';

export function EventCard({ event }: { event: TicketEventView }) {
    const prices = event.ticketTypes.map((t) => t.price);
    const min = prices.length ? Math.min(...prices) : null;
    const left = event.ticketTypes.reduce((sum, t) => sum + (t.available ?? 0), 0);
    return (
        <Link href={`/evento/${encodeURIComponent(event.slug)}`} className="tickets-card tickets-card-interactive group flex flex-col overflow-hidden">
            <div className="relative aspect-[16/10] overflow-hidden bg-(--bg-subtle)">
                {event.coverImageUrl
                    ? <MediaImage src={event.coverImageUrl} alt="" loading="lazy" className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.02]" />
                    : <div className="flex h-full items-center justify-center text-(--fg-muted)"><IconTicket size={32} /></div>}
                {event.status === 'sold_out' ? <span className="tk-chip absolute left-3 top-3">Agotado</span> : left > 0 && left <= 20 ? <span className="tk-chip absolute left-3 top-3">Últimas {left}</span> : null}
            </div>
            <div className="flex flex-1 flex-col gap-1.5 p-4">
                <p className="tickets-nums flex items-center gap-1.5 text-xs font-medium text-(--accent-ink)"><IconCalendar size={14} />{formatShortDate(event.startsAt, event.timezone)}</p>
                <h3 className="text-base font-semibold text-(--fg)">{event.title}</h3>
                <p className="flex items-center gap-1.5 text-xs text-(--fg-muted)"><IconMapPin size={14} />{event.venueName}{event.venueCommune ? `, ${event.venueCommune}` : ''}</p>
                <p className="tickets-nums mt-auto pt-2 text-sm font-semibold text-(--fg)">{min == null ? 'Ver detalles' : min === 0 ? 'Gratis' : `Desde ${formatClp(min)}`}</p>
            </div>
        </Link>
    );
}
