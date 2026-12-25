import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { UnsubscribeView } from '@/components/guest/unsubscribe';
import { ThemeToggle } from '@/components/theme-toggle';
import { fetchSubscription } from '@/lib/public-menu';

export const metadata: Metadata = { title: 'Promociones por correo', robots: { index: false, follow: false }, referrer: 'no-referrer' };

export default async function SubscriptionPage({ params }: { params: Promise<{ slug: string; token: string }> }) {
    const subscription = await fetchSubscription((await params).token);
    if (!subscription) notFound();
    return (
        <main className="rm-page min-h-screen">
            <header className="mx-auto flex w-full max-w-lg items-center justify-between px-5 pt-6 sm:px-8">
                <Link href={`/${subscription.location.slug}`} className="text-sm font-semibold">{subscription.location.name}</Link>
                <ThemeToggle />
            </header>
            <UnsubscribeView initial={subscription} />
        </main>
    );
}
