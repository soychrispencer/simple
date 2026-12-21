import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { OrderTracking } from '@/components/table-order/order-tracking';
import { ThemeToggle } from '@/components/theme-toggle';
import { fetchPublicOrder } from '@/lib/public-menu';

export const metadata: Metadata = { title: 'Tu pedido', robots: { index: false, follow: false }, referrer: 'no-referrer' };

/** Seguimiento del pedido con el token que recibió el cliente al pedir. */
export default async function OrderTrackingPage({ params }: { params: Promise<{ slug: string; trackingToken: string }> }) {
    const { trackingToken } = await params;
    const order = await fetchPublicOrder(trackingToken);
    if (!order) notFound();
    return (
        <main className="rm-page min-h-screen">
            <header className="mx-auto flex w-full max-w-lg items-center justify-between px-5 pt-6 sm:px-8">
                <p className="text-sm font-semibold">{order.location.name}</p>
                <ThemeToggle />
            </header>
            <OrderTracking initialOrder={order} />
        </main>
    );
}
