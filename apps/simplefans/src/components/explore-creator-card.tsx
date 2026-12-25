'use client';

import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { IconCheck, IconPlus } from '@tabler/icons-react';
import { BrandIcon } from '@simple/ui/brand';
import {
    convertFansAmount,
    formatFansMoney,
    type FansContentLane,
    type FansCreatorKind,
    type FansCurrencyCode,
} from '@/lib/fans-api';

/** Datos de un creador en Explorar. */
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

/** Tarjeta de creador de Explorar; también la usan el inicio y la portada pública: foto en blanco y negro, nombre y precio debajo. */
export function ExploreCreatorCard({ cr, displayCurrency, onFollowToggle, isLive = false }: {
    cr: Pick<ExploreCreator, 'id' | 'handle' | 'displayName' | 'currency'> & Partial<ExploreCreator>;
    displayCurrency: FansCurrencyCode;
    onFollowToggle: (creatorId: string) => void;
    isLive?: boolean;
}) {
    const [failed, setFailed] = useState(false);
    const photo = failed ? null : cr.avatarUrl || cr.coverUrl;
    const tags = [
        isLive ? 'En vivo' : cr.isFeatured ? 'Destacado' : null,
        cr.creatorKind && cr.creatorKind !== 'human_verified' ? 'Hecho con IA' : null,
        cr.contentLane === 'adult_verified' ? '+18' : null,
    ].filter((tag): tag is string => Boolean(tag));
    const offer = cr.activeVipPass
        ? `Gratis por ${cr.activeVipPass.durationHours} horas`
        : (cr.maxTrialDays ?? 0) > 0 ? `Prueba ${cr.maxTrialDays} días gratis` : null;
    const href = cr.activeVipPass ? `/creador/${cr.handle}?pass=${encodeURIComponent(cr.activeVipPass.code)}` : `/creador/${cr.handle}`;

    return (
        <article className="simple-listing" data-size="compact">
            <div className="simple-listing__media aspect-[4/5]!">
                {photo
                    ? <img src={photo} alt="" loading="lazy" className="size-full object-cover grayscale" onError={() => setFailed(true)} />
                    : <div className="simple-listing__empty"><BrandIcon appId="simplefans" size="xl" variant="ghost" /></div>}
                {tags.length > 0 ? <div className="simple-listing__chips">{tags.map((tag) => <span key={tag}>{tag}</span>)}</div> : null}
            </div>
            <Link href={href} className="absolute inset-0 z-1 rounded-[inherit]" aria-label={`Ver a ${cr.displayName}`} />
            <button
                type="button"
                className="simple-listing__save"
                onClick={() => onFollowToggle(cr.id)}
                aria-pressed={Boolean(cr.followingByMe)}
                aria-label={cr.followingByMe ? `Dejar de seguir a ${cr.displayName}` : `Seguir a ${cr.displayName}`}
            >
                {cr.followingByMe ? <IconCheck size={20} aria-hidden /> : <IconPlus size={20} aria-hidden />}
            </button>
            <div className="simple-listing__body">
                <h3 className="simple-listing__title">{cr.displayName}</h3>
                {cr.headline ? <p className="simple-listing__detail line-clamp-2">{cr.headline}</p> : null}
                <p className="mt-auto pt-2 font-semibold">
                    {typeof cr.minPriceAmount === 'number' ? (
                        <>{formatFansMoney(convertFansAmount(cr.minPriceAmount, cr.currency, displayCurrency), displayCurrency)} <span className="font-normal text-(--fg-muted)">al mes</span></>
                    ) : 'Gratis'}
                </p>
                {offer ? <p className="simple-listing__detail">{offer}</p> : null}
            </div>
        </article>
    );
}

export function CreatorGrid({ children }: { children: ReactNode }) {
    return <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:gap-5 xl:grid-cols-4">{children}</div>;
}
