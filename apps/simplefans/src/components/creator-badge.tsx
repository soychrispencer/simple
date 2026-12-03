'use client';

import {
    IconAlertTriangle,
    IconFlame,
    IconRobot,
    IconRosetteDiscountCheck,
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
                color: verificationStatus === 'verified' ? 'var(--accent)' : 'var(--fg-muted)',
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
