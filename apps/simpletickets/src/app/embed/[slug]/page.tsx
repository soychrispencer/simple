import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { EmbedFrame } from '@/components/public/embed-frame';
import { readCheckoutParams, type EventSearchParams } from '@/lib/checkout-params';
import { loadPublicEvent } from '@/lib/public-server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function EmbedPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<EventSearchParams> }) {
    const { slug } = await params;
    const checkout = readCheckoutParams(await searchParams);
    const event = await loadPublicEvent(slug, checkout.code);
    if (!event) notFound();
    return <EmbedFrame event={event} params={checkout} />;
}
