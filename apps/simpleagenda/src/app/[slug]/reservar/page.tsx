import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { NotPublishedPage } from '../not-published-page';
import { getProfessionalProfile } from '../profile-data';
import { AgendaBookingEmbed } from './booking-embed';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
    const { slug } = await params;
    const result = await getProfessionalProfile(slug);
    return {
        title: result.status === 'found' ? `Reserva con ${result.profile.displayName}` : 'Reserva tu hora',
        robots: { index: false, follow: false },
    };
}

/** Versión para insertar en otras webs: solo la reserva. */
export default async function AgendaBookingEmbedPage({ params }: { params: Promise<{ slug: string }> }) {
    const { slug } = await params;
    const result = await getProfessionalProfile(slug);
    if (result.status === 'not_found') return notFound();
    if (result.status === 'not_published') return <NotPublishedPage displayName={result.displayName} />;
    if (result.status === 'unavailable') throw new Error('No se pudo cargar la agenda pública.');
    return <AgendaBookingEmbed profile={result.profile} />;
}
