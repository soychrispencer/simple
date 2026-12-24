'use client';

import { OperatorDirectoryCard } from '@simple/ui/listings';
import { resolveProfessionalMediaUrl, type MarketplaceProfessional } from '@/lib/marketplace-professionals';

export type FeaturedProfessional = MarketplaceProfessional & {
    coverUrl?: string | null;
    boosted?: boolean;
};

function modalityLabel(professional: FeaturedProfessional): string {
    if (professional.servesOnline && professional.servesPresential) return 'Online y presencial';
    if (professional.servesOnline) return 'Online';
    if (professional.servesPresential) return 'Presencial';
    return 'Modalidad por confirmar';
}

function locationLabel(professional: FeaturedProfessional): string {
    return [professional.city, professional.region].filter(Boolean).join(', ') || professional.countryCode;
}

export function PublicProfessionalCard({ professional }: { professional: FeaturedProfessional }) {
    return (
        <OperatorDirectoryCard
            appId="simpleagenda"
            href={`/${professional.slug}`}
            name={professional.displayName?.trim() || 'Profesional'}
            // Sin portada va el dibujo de la app; la foto de perfil queda solo en el círculo.
            coverUrl={professional.coverUrl ? resolveProfessionalMediaUrl(professional.coverUrl) : null}
            logoUrl={resolveProfessionalMediaUrl(professional.avatarUrl)}
            tags={professional.boosted ? ['Destacado'] : []}
            details={[
                [professional.profession?.trim(), locationLabel(professional)].filter(Boolean).join(', '),
                professional.headline?.trim(),
            ]}
            foot={<span className="font-semibold">{modalityLabel(professional)}</span>}
        />
    );
}
