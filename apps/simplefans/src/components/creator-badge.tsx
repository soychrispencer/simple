'use client';

import {
    IconAlertTriangle,
    IconFlame,
    IconRobot,
    IconRosetteDiscountCheck,
    IconRosetteDiscountCheckFilled,
    IconSparkles,
} from '@tabler/icons-react';
import type { FansContentLane, FansCreatorKind } from '@/lib/fans-api';

export function CreatorKindBadge({
    creatorKind,
    verificationStatus,
    compact = false,
}: {
    creatorKind: FansCreatorKind;
    verificationStatus?: string;
    compact?: boolean;
}) {
    if (creatorKind === 'ai_virtual') {
        return (
            <span
                className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold"
                style={{ background: 'var(--fans-ai-subtle)', color: 'var(--fans-ai)' }}
                title="Perfil 100% Virtual IA con operador humano verificado"
            >
                <IconRobot size={13} strokeWidth={2.2} />
                {compact ? 'Perfil IA' : 'Perfil IA · Verificado'}
            </span>
        );
    }

    if (creatorKind === 'ai_authorized_twin') {
        return (
            <span
                className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold"
                style={{ background: 'rgba(13, 148, 136, 0.14)', color: '#0D9488' }}
                title="Gemelo Digital IA autorizado legalmente por la persona real"
            >
                <IconSparkles size={13} strokeWidth={2.2} />
                {compact ? 'Gemelo IA' : 'Gemelo IA Autorizado'}
            </span>
        );
    }

    return (
        <span
            className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold"
            style={{
                background: verificationStatus === 'verified' ? 'var(--accent-subtle)' : 'rgba(148,163,184,0.16)',
                color: verificationStatus === 'verified' ? 'var(--accent-ink)' : 'var(--fg-muted)',
            }}
            title="Persona física verificada"
        >
            <IconRosetteDiscountCheck size={13} strokeWidth={2.2} />
            {compact
                ? (verificationStatus === 'verified' ? 'Real' : 'Pendiente')
                : (verificationStatus === 'verified' ? 'Creador Verificado' : 'Identidad pendiente')}
        </span>
    );
}

export function ContentLaneBadge({ lane }: { lane: FansContentLane }) {
    if (lane === 'adult_verified') {
        return (
            <span
                className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold"
                style={{ background: 'var(--fans-adult-subtle)', color: 'var(--fans-adult)' }}
            >
                <IconFlame size={12} strokeWidth={2.2} />
                +18 Verificado
            </span>
        );
    }
    return null;
}

/**
 * Marcas de confianza compactas junto al nombre: un check si es una persona verificada
 * (o la etiqueta IA, que siempre debe verse) y una etiqueta pequeña "+18".
 */
export function CreatorTrustMarks({
    creatorKind,
    verificationStatus,
    lane,
    size = 'md',
}: {
    creatorKind: FansCreatorKind;
    verificationStatus?: string;
    lane?: FansContentLane;
    size?: 'sm' | 'md';
}) {
    const iconSize = size === 'sm' ? 15 : 19;
    return (
        <span className="inline-flex items-center gap-1 shrink-0">
            {creatorKind === 'human_verified' ? (
                verificationStatus === 'verified' ? (
                    <span title="Creador verificado" aria-label="Creador verificado" className="inline-flex">
                        <IconRosetteDiscountCheckFilled size={iconSize} style={{ color: 'var(--accent-ink)' }} aria-hidden />
                    </span>
                ) : null
            ) : (
                <CreatorKindBadge creatorKind={creatorKind} verificationStatus={verificationStatus} compact />
            )}
            {lane === 'adult_verified' ? (
                <span
                    className={`inline-flex items-center rounded-md font-extrabold leading-none ${size === 'sm' ? 'px-1 py-0.5 text-[9px]' : 'px-1.5 py-0.5 text-[10px]'}`}
                    style={{ background: 'var(--fans-adult-subtle)', color: 'var(--fans-adult)' }}
                    title="Contenido para mayores de 18 años"
                >
                    +18
                </span>
            ) : null}
        </span>
    );
}

export function AiDisclosureBanner({ text, compact = false }: { text?: string | null; compact?: boolean }) {
    return (
        <div
            className={`flex items-start gap-2 rounded-xl border ${compact ? 'px-2.5 py-1.5 text-[11px]' : 'px-3 py-2 text-xs'}`}
            style={{
                borderColor: 'rgba(124, 58, 237, 0.25)',
                background: 'var(--fans-ai-subtle)',
                color: 'var(--fg)',
            }}
        >
            <IconAlertTriangle size={compact ? 14 : 16} className="shrink-0 mt-0.5" style={{ color: 'var(--fans-ai)' }} />
            <span>
                <strong style={{ color: 'var(--fans-ai)' }}>Transparencia IA:</strong>{' '}
                {text || 'Personaje digital operado con IA en SimpleFans. No es una persona presencial.'}
            </span>
        </div>
    );
}
