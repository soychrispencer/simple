import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ReservationStatusView } from '@/components/reservations/reservation-status';
import { ThemeToggle } from '@/components/theme-toggle';
import { fetchPublicReservation } from '@/lib/public-menu';

export const metadata: Metadata = { title: 'Tu reserva', robots: { index: false, follow: false }, referrer: 'no-referrer' };

export default async function ReservationPage({ params }: { params: Promise<{ slug: string; token: string }> }) {
    const reservation = await fetchPublicReservation((await params).token);
    if (!reservation) notFound();
    return (
        <main className="rm-page min-h-screen">
            <header className="mx-auto flex w-full max-w-lg items-center justify-between px-5 pt-6 sm:px-8">
                <Link href={`/${reservation.location.slug}`} className="text-sm font-semibold">{reservation.location.name}</Link>
                <ThemeToggle />
            </header>
            <ReservationStatusView initial={reservation} />
        </main>
    );
}
