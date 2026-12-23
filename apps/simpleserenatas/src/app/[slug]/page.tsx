import type { Metadata } from 'next';
import { buildSimplePageMetadata } from '@simple/config';
import { notFound } from 'next/navigation';
import { fetchPublicMariachiBySlug } from '@/lib/fetch-public-mariachi';
import { isReservedPublicSlug } from '@/lib/public-mariachi-routes';
import { PublicMariachiPage } from '@/components/public/public-mariachi-page';

type PageProps = {
    params: Promise<{ slug: string }>;
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
    const { slug } = await params;
    if (isReservedPublicSlug(slug)) return {};
    const profile = await fetchPublicMariachiBySlug(slug);
    if (!profile) {
        return buildSimplePageMetadata('simpleserenatas', { title: 'Mariachi no encontrado', description: 'Este mariachi ya no está disponible.', index: false });
    }
    const location = [profile.group.comunaBase, profile.group.region].filter(Boolean).join(', ');
    const description = profile.group.description?.trim()
        || `Contrata ${profile.group.name}${location ? ` en ${location}` : ''} con SimpleSerenatas.`;
    return buildSimplePageMetadata('simpleserenatas', {
        title: profile.group.name,
        description,
        image: profile.group.coverUrl,
    });
}

export default async function MariachiPublicProfilePage({ params }: PageProps) {
    const { slug } = await params;
    if (isReservedPublicSlug(slug)) notFound();
    const profile = await fetchPublicMariachiBySlug(slug);
    if (!profile) notFound();
    return <PublicMariachiPage slug={slug} initialData={profile} />;
}
