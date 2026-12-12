import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AgendaPublicSite } from './agenda-public-site';
import { NotPublishedPage } from './not-published-page';
import { APP_URL, getProfessionalProfile } from './profile-data';

export async function generateMetadata({
    params,
}: {
    params: Promise<{ slug: string }>;
}): Promise<Metadata> {
    const { slug } = await params;
    const result = await getProfessionalProfile(slug);
    if (result.status === 'not_published') {
        return { title: 'Perfil en configuración' };
    }
    if (result.status === 'not_found') {
        return { title: 'Perfil no encontrado' };
    }
    if (result.status === 'unavailable') {
        return { title: 'Agenda temporalmente no disponible' };
    }

    const { profile } = result;
    const professionOrHeadline = profile.profession || profile.headline || 'Atención profesional';
    const locationCity = profile.city ? ` en ${profile.city}` : '';
    const ogTitle = `${profile.displayName} · Reserva tu hora online`;
    // El layout raíz ya agrega " | SimpleAgenda" con su plantilla de título.
    const seoTitle = profile.landingPage?.seoTitle
        || `${profile.displayName} — ${professionOrHeadline}${locationCity}`;

    const description = profile.landingPage?.seoDescription
        || profile.bio?.slice(0, 160)
        || `Reserva tu cita online con ${profile.displayName} (${professionOrHeadline}${locationCity}). Elige fecha y hora según disponibilidad en tiempo real.`;

    const canonicalUrl = profile.customDomain ? `https://${profile.customDomain}` : `${APP_URL}/${slug}`;

    return {
        title: seoTitle,
        description,
        alternates: {
            canonical: canonicalUrl,
        },
        openGraph: {
            title: ogTitle,
            description,
            type: 'website',
            siteName: 'SimpleAgenda',
            url: canonicalUrl,
            // La imagen la genera opengraph-image.tsx (foto, nombre, especialidad y modalidad).
        },
        twitter: {
            card: 'summary_large_image',
            title: ogTitle,
            description,
        },
    };
}

export default async function PublicBookingPage({ params }: { params: Promise<{ slug: string }> }) {
    const { slug } = await params;
    const result = await getProfessionalProfile(slug);

    if (result.status === 'not_found') return notFound();
    if (result.status === 'not_published') {
        return <NotPublishedPage displayName={result.displayName} />;
    }
    if (result.status === 'unavailable') throw new Error('No se pudo cargar la agenda pública.');

    return <AgendaPublicSite profile={result.profile} />;
}
