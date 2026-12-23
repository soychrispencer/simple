import { type Metadata } from 'next';
import { buildSimplePageMetadata } from '@simple/config';
import { notFound } from 'next/navigation';
import { fetchPublicListing } from '@/lib/public-listings';
import VehicleDetailClient from './VehicleDetailClient';

interface Props {
    params: Promise<{ slug: string }> | { slug: string };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
    const resolvedParams = await params;
    const slug = resolvedParams.slug;
    const item = await fetchPublicListing(slug);

    if (!item) return buildSimplePageMetadata('simpleautos', { title: 'Publicación no encontrada', description: 'Esta publicación ya no está disponible.', index: false });

    return buildSimplePageMetadata('simpleautos', {
        title: `${item.title} - ${item.price}`,
        description: item.description || `${item.title} en ${item.location || 'Chile'}. Contacta directo en SimpleAutos.`,
        image: item.images?.[0],
    });
}

export default async function VehicleDetailPage({ params }: Props) {
    const resolvedParams = await params;
    const slug = resolvedParams.slug;
    const item = await fetchPublicListing(slug);

    if (!item) {
        notFound();
    }

    return <VehicleDetailClient item={item} />;
}
