import { type Metadata } from 'next';
import { buildSimplePageMetadata } from '@simple/config';
import { notFound } from 'next/navigation';
import { fetchValorUF } from '@/lib/hipotecario/fetch-uf';
import { fetchPublicListing } from '@/lib/public-listings';
import PropertyDetailClient from './PropertyDetailClient';

interface Props {
    params: Promise<{ slug: string }> | { slug: string };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
    const resolvedParams = await params;
    const slug = resolvedParams.slug;
    const item = await fetchPublicListing(slug);

    if (!item) return buildSimplePageMetadata('simplepropiedades', { title: 'Publicación no encontrada', description: 'Esta publicación ya no está disponible.', index: false });

    return buildSimplePageMetadata('simplepropiedades', {
        title: `${item.title} - ${item.price}`,
        description: item.description || `${item.title} en ${item.location || 'Chile'}. Contacta directo en SimplePropiedades.`,
        image: item.images?.[0],
    });
}

export default async function PropertyDetailPage({ params }: Props) {
    const resolvedParams = await params;
    const slug = resolvedParams.slug;
    const [item, uf] = await Promise.all([
        fetchPublicListing(slug),
        fetchValorUF(),
    ]);

    if (!item) {
        notFound();
    }

    return <PropertyDetailClient item={item} valorUF={uf.valor} />;
}
