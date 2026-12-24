import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { buildSimplePageMetadata } from '@simple/config';
import { resolveAppMediaUrl } from '@simple/utils';
import { fetchPublicProfile } from '@/lib/public-listings';

export async function generateMetadata({ params }: { params: Promise<{ username: string }> }): Promise<Metadata> {
    const { username } = await params;
    const profile = (await fetchPublicProfile(username))?.profile;
    if (!profile) return buildSimplePageMetadata('simplepropiedades', { title: 'Perfil no encontrado', description: 'Este perfil ya no está disponible.', index: false });

    const name = profile.companyName || profile.name;
    const place = profile.locationLabel ? ` en ${profile.locationLabel}` : '';
    return buildSimplePageMetadata('simplepropiedades', {
        title: name,
        description: profile.headline || profile.bio || `Publicaciones de ${name}${place} en SimplePropiedades.`,
        image: resolveAppMediaUrl(profile.coverImageUrl) ?? resolveAppMediaUrl(profile.avatarImageUrl),
    });
}

export default function PerfilLayout({ children }: { children: ReactNode }) {
    return children;
}
