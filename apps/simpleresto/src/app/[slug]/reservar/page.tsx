import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BookingForm } from '@/components/reservations/booking-form';
import { ThemeToggle } from '@/components/theme-toggle';
import { fetchBookingInfo } from '@/lib/public-menu';

type PageProps = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
    const info = await fetchBookingInfo((await params).slug);
    if (!info) return { title: 'Reservas no disponibles', robots: { index: false } };
    return { title: `Reservar en ${info.location.name}`, description: `Reserva tu mesa en ${info.location.name} en segundos, sin crear una cuenta.`, alternates: { canonical: `/${info.location.slug}/reservar` } };
}

export default async function BookingPage({ params }: PageProps) {
    const info = await fetchBookingInfo((await params).slug);
    if (!info) notFound();
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: info.location.timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    return (
        <main className="rm-page min-h-screen">
            <header className="mx-auto flex w-full max-w-lg items-center justify-between px-5 pt-6 sm:px-8">
                <Link href={`/${info.location.slug}`} className="text-sm font-semibold">{info.location.name}</Link>
                <ThemeToggle />
            </header>
            <div className="mx-auto w-full max-w-lg px-5 pb-16 pt-10 sm:px-8">
                <h1 className="font-display text-3xl font-semibold tracking-tight">{info.booking ? 'Reserva tu mesa' : 'Lista de espera'}</h1>
                {info.location.addressLine ? <p className="mt-2 text-[15px] text-fg-secondary">{info.location.addressLine}</p> : null}
                <BookingForm info={info} today={today} />
            </div>
        </main>
    );
}
