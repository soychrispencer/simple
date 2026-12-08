import type { Metadata } from 'next';
import { getCreatorShareData } from '@/lib/creator-share';

export async function generateMetadata({ params }: { params: Promise<{ handle: string }> }): Promise<Metadata> {
    const { handle } = await params;
    const creator = await getCreatorShareData(handle);
    if (!creator) {
        return { title: `@${handle} · SimpleFans` };
    }
    const title = `${creator.displayName} (@${creator.handle}) · SimpleFans`;
    const description = [creator.headline, creator.priceLabel ? `Suscríbete ${creator.priceLabel}.` : null]
        .filter(Boolean)
        .join(' · ') || `Contenido exclusivo de ${creator.displayName} en SimpleFans.`;
    return {
        title,
        description,
        alternates: { canonical: `/creador/${creator.handle}` },
        openGraph: {
            type: 'profile',
            title,
            description,
            url: `/creador/${creator.handle}`,
        },
        twitter: {
            card: 'summary_large_image',
            title,
            description,
        },
    };
}

export default function CreatorLayout({ children }: { children: React.ReactNode }) {
    return children;
}
