'use client';

import { useRouter } from 'next/navigation';
import { useRef } from 'react';
import { IconArrowRight } from '@tabler/icons-react';
import type { TicketEventView } from '@simple/types';
import { formatClp, plural } from '@/lib/format';
import { CheckoutPanel } from './checkout/checkout-panel';
import { useCheckout, type CheckoutParams } from './checkout/use-checkout';
import { EventDetails } from './event-details';
import { EventPixels, trackPixel } from './event-pixels';

export function EventCheckoutClient({ event: initialEvent, params, embedded = false }: { event: TicketEventView; params: CheckoutParams; embedded?: boolean }) {
    const router = useRouter();
    const box = useRef<HTMLDivElement | null>(null);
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
    const pixels = (
        <EventPixels metaPixelId={event.organizer?.metaPixelId} gaMeasurementId={event.organizer?.gaMeasurementId} onReady={() => trackPixel('ViewContent')} />
    );

    if (embedded) return <div className="p-4">{pixels}<CheckoutPanel checkout={checkout} /></div>;
    const canSell = event.status === 'published' && new Date(event.endsAt) > new Date();
    return (
        <div className="container-app py-8 pb-28 lg:py-12">
            {pixels}
            <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:gap-10">
                <EventDetails event={event} />
                <div ref={box} className="scroll-mt-24 lg:sticky lg:top-24 lg:max-h-[calc(100dvh-7rem)] lg:self-start lg:overflow-y-auto">
                    <div className="tickets-card p-5 shadow-sm sm:p-6"><CheckoutPanel checkout={checkout} /></div>
                </div>
            </div>
            {canSell && step === 'select' ? (
                <div className="fixed inset-x-0 bottom-0 z-40 border-t border-(--border) bg-(--surface) px-4 py-3 lg:hidden">
                    <div className="mx-auto flex max-w-xl items-center justify-between gap-3">
                        <div className="tickets-nums min-w-0">
                            <p className="text-xs text-(--fg-muted)">{ticketCount ? `${plural(ticketCount, 'entrada')}` : 'Entradas a la venta'}</p>
                            {ticketCount ? <p className="text-base font-bold text-(--fg)">{total === 0 ? 'Gratis' : formatClp(total)}</p> : null}
                        </div>
                        <button type="button" className="tk-btn shrink-0" onClick={() => {
                            if (ticketCount && checkout.ready) checkout.continueToDetails();
                            box.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        }}>{ticketCount ? 'Continuar' : 'Ver entradas'}<IconArrowRight size={16} /></button>
                    </div>
                </div>
            ) : null}
        </div>
    );
}
