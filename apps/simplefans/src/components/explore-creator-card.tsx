'use client';

import Link from 'next/link';
import { IconCalendar, IconCheck, IconGift, IconPackage, IconStarFilled } from '@tabler/icons-react';
import {
    formatApproximateCurrency,
    type FansContentLane,
    type FansCreatorKind,
    type FansCurrencyCode,
} from '@/lib/fans-api';
import { ContentLaneBadge, CreatorKindBadge } from './creator-badge';
import { CreatorAvatar } from './fans-ui';

/** Tarjeta de creador de Explorar; también la usa la portada pública. */
export type ExploreCreator = {
    id: string;
    handle: string;
    displayName: string;
    headline?: string | null;
    bio?: string | null;
    category: string;
    countryCode: string;
    currency: FansCurrencyCode;
    avatarUrl?: string | null;
    coverUrl?: string | null;
    creatorKind: FansCreatorKind;
    creatorKindBadge: string;
    isAiProfile: boolean;
    verificationStatus: string;
    contentLane: FansContentLane;
    agendaSlug?: string | null;
    linkInBioTheme?: {
        accentColor?: string;
        layoutStyle?: 'editorial' | 'cards' | 'minimal';
        ctaLabel?: string;
    };
    followersCount: number;
    subscribersCount: number;
    isFeatured?: boolean;
    featuredUntil?: string | null;
    minPriceAmount: number | null;
    maxTrialDays: number;
    collectionsCount: number;
    activeVipPass: {
        code: string;
        label: string;
        durationHours: number;
        remainingUses: number;
    } | null;
    followingByMe: boolean;
    subscribedByMe: boolean;
};

export function ExploreCreatorCard({
    cr,
    displayCurrency,
    onFollowToggle,
}: {
    cr: ExploreCreator;
    displayCurrency: FansCurrencyCode;
    onFollowToggle: (creatorId: string) => void;
}) {
    const accent = cr.linkInBioTheme?.accentColor
        || (cr.contentLane === 'adult_verified' ? '#E11D48' : cr.isAiProfile ? '#7C3AED' : '#18181B');
    // El negro por defecto no se ve sobre fondo oscuro: para textos y bordes usamos el color del tema.
    const accentInk = accent.toUpperCase() === '#18181B' ? 'var(--fg)' : accent;
    const profileHref = cr.activeVipPass
        ? `/creador/${cr.handle}?pass=${encodeURIComponent(cr.activeVipPass.code)}`
        : `/creador/${cr.handle}`;

    return (
        <article
            className="rounded-3xl border overflow-hidden flex flex-col justify-between transition hover:shadow-md"
            style={{
                borderColor: cr.isFeatured ? 'color-mix(in srgb, #F59E0B 45%, var(--border))' : 'var(--border)',
                background: 'var(--surface)',
            }}
        >
            <div>
                <Link
                    href={`/creador/${cr.handle}`}
                    className="block h-24 relative overflow-hidden"
                    style={{ background: `linear-gradient(135deg, ${accent}, #0F172A)` }}
                >
                    {cr.coverUrl ? (
                        <>
                            <img src={cr.coverUrl} alt="" className="absolute inset-0 h-full w-full object-cover" />
                            <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/15 to-transparent" />
                        </>
                    ) : null}
                    <div className="absolute top-2.5 left-2.5">
                        {cr.isFeatured ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500 px-2.5 py-0.5 text-[10px] font-extrabold text-slate-950 shadow">
                                <IconStarFilled size={10} /> Destacado
                            </span>
                        ) : null}
                    </div>
                    <div className="absolute top-2.5 right-2.5 flex items-center gap-1">
                        {cr.activeVipPass ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600/95 px-2.5 py-0.5 text-[10px] font-extrabold text-white shadow">
                                <IconGift size={11} /> Acceso exclusivo {cr.activeVipPass.durationHours}h
                            </span>
                        ) : cr.maxTrialDays > 0 ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600/95 px-2.5 py-0.5 text-[10px] font-extrabold text-white shadow">
                                {cr.maxTrialDays} días gratis
                            </span>
                        ) : null}
                    </div>
                </Link>

                <div className="px-4 pb-3 -mt-9 relative space-y-2">
                    <div className="flex items-end justify-between gap-2">
                        <Link
                            href={`/creador/${cr.handle}`}
                            className="rounded-full border-4 border-(--surface) shrink-0 shadow"
                        >
                            <CreatorAvatar
                                src={cr.avatarUrl}
                                name={cr.displayName}
                                size="lg"
                                isAi={cr.isAiProfile}
                            />
                        </Link>
                        <button
                            type="button"
                            onClick={() => onFollowToggle(cr.id)}
                            className="h-8 rounded-full px-3.5 text-xs font-bold border transition"
                            style={{
                                borderColor: cr.followingByMe ? 'var(--border)' : accentInk,
                                background: cr.followingByMe ? 'transparent' : `${accent}18`,
                                color: cr.followingByMe ? 'var(--fg)' : accentInk,
                            }}
                        >
                            {cr.followingByMe ? (
                                <span className="inline-flex items-center gap-1"><IconCheck size={13} /> Siguiendo</span>
                            ) : 'Seguir'}
                        </button>
                    </div>

                    <div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                            <Link href={`/creador/${cr.handle}`} className="text-base font-extrabold hover:underline">
                                {cr.displayName}
                            </Link>
                            <CreatorKindBadge creatorKind={cr.creatorKind} verificationStatus={cr.verificationStatus} compact />
                            {cr.contentLane === 'adult_verified' ? <ContentLaneBadge lane={cr.contentLane} /> : null}
                        </div>
                        <div className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                            @{cr.handle} · {cr.countryCode} · {cr.subscribersCount} suscriptores · {cr.followersCount} seguidores
                        </div>
                    </div>

                    {cr.headline || cr.bio ? (
                        <p className="text-xs line-clamp-2 leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
                            {cr.headline || cr.bio}
                        </p>
                    ) : null}

                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                        {cr.agendaSlug ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-(--border) px-2 py-0.5 text-[10px] font-semibold">
                                <IconCalendar size={11} style={{ color: accentInk }} /> Sesiones 1 a 1
                            </span>
                        ) : null}
                        {cr.collectionsCount > 0 ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-(--border) px-2 py-0.5 text-[10px] font-semibold">
                                <IconPackage size={11} style={{ color: accentInk }} /> {cr.collectionsCount} pack{cr.collectionsCount === 1 ? '' : 's'}
                            </span>
                        ) : null}
                    </div>
                </div>
            </div>

            <div className="px-4 py-3 border-t flex items-center justify-between gap-2" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}>
                <div className="text-xs">
                    {cr.minPriceAmount !== null ? (
                        <span>
                            Desde <strong style={{ color: accentInk }}>{formatApproximateCurrency(cr.minPriceAmount, cr.currency, displayCurrency)}</strong>/mes
                        </span>
                    ) : (
                        <span style={{ color: 'var(--fg-muted)' }}>Perfil gratuito</span>
                    )}
                </div>
                <Link
                    href={profileHref}
                    className="h-8 shrink-0 whitespace-nowrap rounded-full px-4 text-xs font-bold inline-flex items-center"
                    style={accentInk === accent ? { background: accent, color: '#FFFFFF' } : { background: 'var(--fans-ink)', color: 'var(--fans-ink-contrast)' }}
                >
                    {cr.activeVipPass ? 'Probar acceso →' : 'Ver perfil →'}
                </Link>
            </div>
        </article>
    );
}
