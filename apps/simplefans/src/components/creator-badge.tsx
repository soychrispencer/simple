'use client';

import { IconRobot, IconRosetteDiscountCheckFilled } from '@tabler/icons-react';
import type { FansContentLane, FansCreatorKind } from '@/lib/fans-api';

const pill = 'inline-flex shrink-0 items-center gap-1.5 rounded-full bg-(--bg-muted) px-2.5 py-1 text-sm font-semibold';

/** Quién está detrás del perfil: una persona verificada o un personaje hecho con IA, que siempre se avisa. */
export function CreatorKindBadge({ creatorKind, verificationStatus, compact = false }: {
    creatorKind: FansCreatorKind;
    verificationStatus?: string;
    compact?: boolean;
}) {
    if (creatorKind !== 'human_verified') {
        const twin = creatorKind === 'ai_authorized_twin';
        return (
            <span className={pill} title={twin ? 'Versión con IA autorizada por la persona real' : 'Personaje creado con IA, con un responsable verificado'}>
                <IconRobot size={16} aria-hidden /> {compact ? 'IA' : twin ? 'IA autorizada' : 'Hecho con IA'}
            </span>
        );
    }
    const verified = verificationStatus === 'verified';
    return <span className={pill}>{verified ? <IconRosetteDiscountCheckFilled size={16} aria-hidden /> : null}{verified ? 'Verificado' : 'Identidad por verificar'}</span>;
}

export function ContentLaneBadge({ lane }: { lane: FansContentLane }) {
    return lane === 'adult_verified' ? <span className={pill} title="Contenido para mayores de 18 años">+18</span> : null;
}

/** Marcas junto al nombre: el check de identidad (o el aviso de IA) y «+18». */
export function CreatorTrustMarks({ creatorKind, verificationStatus, lane, size = 'md' }: {
    creatorKind: FansCreatorKind;
    verificationStatus?: string;
    lane?: FansContentLane;
    size?: 'sm' | 'md';
}) {
    return (
        <span className="inline-flex shrink-0 items-center gap-1.5">
            {creatorKind !== 'human_verified' ? (
                <CreatorKindBadge creatorKind={creatorKind} compact />
            ) : verificationStatus === 'verified' ? (
                <span title="Identidad verificada" role="img" aria-label="Identidad verificada" className="inline-flex"><IconRosetteDiscountCheckFilled size={size === 'sm' ? 18 : 24} aria-hidden /></span>
            ) : null}
            {lane ? <ContentLaneBadge lane={lane} /> : null}
        </span>
    );
}

export function AiDisclosureBanner({ text, compact = false }: { text?: string | null; compact?: boolean }) {
    return (
        <p className={`flex items-start gap-3 rounded-[1.25rem] ${compact ? 'bg-(--bg-subtle) px-4 py-3 text-sm' : 'bg-(--surface) px-5 py-4'}`}>
            <IconRobot size={20} className="mt-0.5 shrink-0" aria-hidden />
            <span>{text || 'Este personaje fue creado con IA. No es una persona real.'}</span>
        </p>
    );
}
