'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import type { TicketEventView } from '@simple/types';
import { SimpleAction } from '@simple/ui/layout';
import { formatClp, plural } from '@/lib/format';
import { CheckoutPanel } from './checkout/checkout-panel';
import { useCheckout, type CheckoutParams } from './checkout/use-checkout';
import { priceFrom } from './event-card';
import { EventDetails, EventHeading } from './event-details';
import { EventPixels, trackPixel } from './event-pixels';

export function EventCheckoutClient({ event: initialEvent, params, embedded = false }: { event: TicketEventView; params: CheckoutParams; embedded?: boolean }) {
    const router = useRouter();
    const box = useRef<HTMLDivElement | null>(null);
    const [boxVisible, setBoxVisible] = useState(false);
    const checkout = useCheckout({
        initialEvent, params,
        onDone: ({ checkoutUrl, orderUrl }) => {
            // Mercado Pago no se puede abrir dentro de otro sitio: sale a la ventana completa.
            if (embedded) (window.top ?? window).location.href = checkoutUrl ?? new URL(orderUrl, window.location.origin).toString();
            else if (checkoutUrl) window.location.href = checkoutUrl;
            else router.push(orderUrl);
        },
    });
    const { event, step, ticketCount, total } = checkout;
    const canSell = event.status === 'published' && new Date(event.endsAt) > new Date();

    // La acción de abajo se retira cuando las entradas ya están en pantalla.
    useEffect(() => {
        const element = box.current;
        if (!element) return;
        const observer = new IntersectionObserver(([entry]) => setBoxVisible(entry.isIntersecting), { rootMargin: '0px 0px -30% 0px' });
        observer.observe(element);
        return () => observer.disconnect();
    }, []);

    const pixels = (
        <EventPixels metaPixelId={event.organizer?.metaPixelId} gaMeasurementId={event.organizer?.gaMeasurementId} onReady={() => trackPixel('ViewContent')} />
    );
    if (embedded) return <div className="p-4">{pixels}<CheckoutPanel checkout={checkout} /></div>;

    return (
        <div className="container-app simple-enter pt-3 pb-12 lg:pt-8 lg:pb-16">
            {pixels}
            <div className="grid grid-cols-[minmax(0,1fr)] gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,1fr)_27rem] lg:gap-y-12">
                <EventHeading event={event} />
                <aside className="lg:col-start-2 lg:row-span-2 lg:row-start-1">
                    <div ref={box} className="simple-card scroll-mt-24 p-5 sm:p-6 lg:sticky lg:top-24 lg:max-h-[calc(100dvh-7rem)] lg:overflow-y-auto"><CheckoutPanel checkout={checkout} /></div>
                </aside>
                <EventDetails event={event} />
            </div>
            {canSell && step === 'select' ? (
                <div className="simple-dock" data-away={boxVisible || undefined}>
                    <SimpleAction
                        detail={ticketCount ? `${plural(ticketCount, 'entrada')}, ${total === 0 ? 'gratis' : formatClp(total)}` : priceFrom(event)}
                        onClick={() => {
                            if (ticketCount && checkout.ready) checkout.continueToDetails();
                            box.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        }}
                    >
                        {ticketCount ? 'Continuar' : 'Elegir entradas'}
                    </SimpleAction>
                </div>
            ) : null}
        </div>
    );
}
