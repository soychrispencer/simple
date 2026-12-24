'use client';

import { useEffect, useRef } from 'react';
import type { TicketEventView } from '@simple/types';
import { formatShortDate } from '@/lib/format';
import type { CheckoutParams } from './checkout/use-checkout';
import { EventCheckoutClient } from './event-checkout-client';

/** Venta dentro de otro sitio: avisa su altura para que el marco se ajuste solo. */
export function EmbedFrame({ event, params }: { event: TicketEventView; params: CheckoutParams }) {
    const root = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const element = root.current;
        if (!element || window.parent === window) return;
        const observer = new ResizeObserver(() => {
            window.parent.postMessage({ type: 'simpletickets:height', slug: event.slug, height: Math.ceil(element.getBoundingClientRect().height) }, '*');
        });
        observer.observe(element);
        return () => observer.disconnect();
    }, [event.slug]);
    return (
        <div ref={root} className="bg-(--surface)">
            <div className="border-b border-(--border) px-4 py-3">
                <p className="text-sm font-semibold text-(--fg)">{event.title}</p>
                <p className="text-xs text-(--fg-muted)">{formatShortDate(event.startsAt, event.timezone)} · {event.venueName}</p>
            </div>
            <EventCheckoutClient event={event} params={params} embedded />
        </div>
    );
}
