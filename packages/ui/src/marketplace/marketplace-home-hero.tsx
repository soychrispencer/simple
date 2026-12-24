'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { IconArrowRight, IconSparkles } from '@tabler/icons-react';
import {
    getActiveCampaignsByFormat,
    getActiveHeroCampaigns,
    getCampaignDestinationHref,
    type AdCampaign,
    type AdOverlayAlign,
    type createAdvertisingClient,
} from '@simple/utils';
import { PanelButtonLink } from '../panel/index.js';

type HeroSlide = {
    id: string;
    headline: string;
    sub: string;
    cta: string;
    href: string;
    sponsored: boolean;
    overlayEnabled: boolean;
    align: AdOverlayAlign;
    desktopImageUrl?: string;
    mobileImageUrl?: string;
    heroPosition?: string;
};

type SponsoredBlock = {
    id: string;
    href: string;
    external: boolean;
    title: string;
    subtitle: string;
    cta: string;
    imageUrl?: string;
    mobileImageUrl?: string;
    overlayEnabled: boolean;
};

/** Diapositiva propia de la app; las pagadas se agregan antes. */
export type MarketplaceHomeSlide = Pick<HeroSlide, 'headline' | 'sub' | 'cta' | 'href' | 'heroPosition'> & { imageUrl: string };

export type MarketplaceHomeHeroProps = {
    appName: string;
    /** Definir fuera del componente: es el punto de partida del carrusel. */
    slides: MarketplaceHomeSlide[];
    advertising: Pick<ReturnType<typeof createAdvertisingClient>, 'AD_UPDATE_EVENT' | 'fetchPublicAdCampaigns'>;
    adPlaceholders: Array<{ imageUrl: string; label: string }>;
    search: ReactNode;
};

function toHeroSlide({ imageUrl, ...slide }: MarketplaceHomeSlide, index: number): HeroSlide {
    return {
        ...slide,
        id: `base-${index + 1}`,
        sponsored: false,
        overlayEnabled: true,
        align: 'left',
        desktopImageUrl: imageUrl,
        mobileImageUrl: imageUrl,
    };
}

function dotClass(active: boolean, onImage: boolean): string {
    if (onImage) return active ? 'bg-white' : 'bg-white/35';
    return active ? 'bg-(--fg)' : 'bg-(--fg-faint)';
}

function campaignToSlide(campaign: AdCampaign): HeroSlide {
    return {
        id: campaign.id,
        headline: campaign.overlayTitle?.trim() ?? '',
        sub: campaign.overlaySubtitle?.trim() ?? '',
        cta: campaign.overlayCta?.trim() ?? '',
        href: getCampaignDestinationHref(campaign),
        sponsored: true,
        overlayEnabled: campaign.overlayEnabled,
        align: campaign.overlayAlign,
        desktopImageUrl: campaign.desktopImageDataUrl,
        mobileImageUrl: campaign.mobileImageDataUrl ?? undefined,
        heroPosition: 'center center',
    };
}

function alignmentClass(align: AdOverlayAlign): string {
    if (align === 'right') return 'items-end text-right ml-auto';
    if (align === 'center') return 'items-center text-center mx-auto';
    return 'items-start text-left';
}

/** Portada: carrusel, buscador y espacios publicitarios. */
export function MarketplaceHomeHero({ appName, slides: ownSlides, advertising, adPlaceholders, search }: MarketplaceHomeHeroProps) {
    const baseSlides = useMemo(() => ownSlides.map(toHeroSlide), [ownSlides]);
    const [idx, setIdx] = useState(0);
    const [paused, setPaused] = useState(false);
    const [slides, setSlides] = useState<HeroSlide[]>(baseSlides);
    const [cardAds, setCardAds] = useState<SponsoredBlock[]>([]);
    const [isMobileViewport, setIsMobileViewport] = useState(false);
    const [hasMounted, setHasMounted] = useState(false);

    const dragStartXRef = useRef<number | null>(null);
    const dragDeltaXRef = useRef(0);
    const suppressClickRef = useRef(false);

    const reloadSlides = useCallback(async () => {
        const campaigns = await advertising.fetchPublicAdCampaigns();
        const activeHeroSlides = getActiveHeroCampaigns(campaigns).map(campaignToSlide);
        const activeCardAds = getActiveCampaignsByFormat(campaigns, 'card')
            .slice(0, 3)
            .map((campaign) => ({
                id: campaign.id,
                href: getCampaignDestinationHref(campaign),
                external:
                    getCampaignDestinationHref(campaign).startsWith('http://') ||
                    getCampaignDestinationHref(campaign).startsWith('https://'),
                title: campaign.overlayTitle?.trim() || '',
                subtitle: campaign.overlaySubtitle?.trim() || '',
                cta: campaign.overlayCta?.trim() || '',
                imageUrl: campaign.desktopImageDataUrl,
                mobileImageUrl: campaign.mobileImageDataUrl ?? undefined,
                overlayEnabled: campaign.overlayEnabled,
            }));
        setSlides([...activeHeroSlides, ...baseSlides]);
        setCardAds(activeCardAds);
    }, [advertising, baseSlides]);

    useEffect(() => {
        setHasMounted(true);
        void reloadSlides();
        const onCampaignUpdate = () => { void reloadSlides(); };

        window.addEventListener(advertising.AD_UPDATE_EVENT, onCampaignUpdate as EventListener);

        return () => {
            window.removeEventListener(advertising.AD_UPDATE_EVENT, onCampaignUpdate as EventListener);
        };
    }, [advertising, reloadSlides]);

    useEffect(() => {
        const media = window.matchMedia('(max-width: 767px)');
        const apply = () => setIsMobileViewport(media.matches);
        apply();
        media.addEventListener('change', apply);
        return () => media.removeEventListener('change', apply);
    }, []);

    useEffect(() => {
        setIdx((current) => {
            if (slides.length === 0) return 0;
            return current % slides.length;
        });
    }, [slides.length]);

    const next = useCallback(() => {
        setIdx((current) => (slides.length > 0 ? (current + 1) % slides.length : 0));
    }, [slides.length]);

    const prev = useCallback(() => {
        setIdx((current) => (slides.length > 0 ? (current - 1 + slides.length) % slides.length : 0));
    }, [slides.length]);

    useEffect(() => {
        if (paused || slides.length <= 1) return;
        const timer = setInterval(next, 5500);
        return () => clearInterval(timer);
    }, [paused, next, slides.length]);

    const activeSlide = slides[idx] ?? baseSlides[0];

    const handleHeroPointerDown = useCallback(
        (event: React.PointerEvent<HTMLDivElement>) => {
            if (slides.length <= 1) return;
            if (event.pointerType === 'mouse' && event.button !== 0) return;
            dragStartXRef.current = event.clientX;
            dragDeltaXRef.current = 0;
            setPaused(true);
            event.currentTarget.setPointerCapture(event.pointerId);
        },
        [slides.length]
    );

    const handleHeroPointerMove = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
        if (dragStartXRef.current === null) return;
        dragDeltaXRef.current = event.clientX - dragStartXRef.current;
    }, []);

    const endHeroDrag = useCallback(() => {
        dragStartXRef.current = null;
        dragDeltaXRef.current = 0;
        setPaused(false);
    }, []);

    const handleHeroPointerUp = useCallback(
        (event: React.PointerEvent<HTMLDivElement>) => {
            if (dragStartXRef.current === null) return;

            if (Math.abs(dragDeltaXRef.current) > 56) {
                suppressClickRef.current = true;
                if (dragDeltaXRef.current < 0) next();
                else prev();
            }

            if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                event.currentTarget.releasePointerCapture(event.pointerId);
            }
            endHeroDrag();
        },
        [next, prev, endHeroDrag]
    );

    const handleHeroPointerCancel = useCallback(
        (event: React.PointerEvent<HTMLDivElement>) => {
            if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                event.currentTarget.releasePointerCapture(event.pointerId);
            }
            endHeroDrag();
        },
        [endHeroDrag]
    );

    const handleHeroClickCapture = useCallback((event: React.MouseEvent<HTMLDivElement>) => {
        if (!suppressClickRef.current) return;
        event.preventDefault();
        event.stopPropagation();
        suppressClickRef.current = false;
    }, []);

    // Use desktop image during SSR to ensure consistent hydration,
    // then switch to mobile-aware selection after mount.
    const heroImage = hasMounted && isMobileViewport
        ? activeSlide.mobileImageUrl ?? activeSlide.desktopImageUrl
        : activeSlide.desktopImageUrl ?? activeSlide.mobileImageUrl;

    const heroStyle = heroImage
        ? { '--hero-image': `url(${heroImage})`, backgroundPosition: activeSlide.heroPosition ?? 'center' } as CSSProperties
        : undefined;

    const showOverlayContent = !activeSlide.sponsored || activeSlide.overlayEnabled;
    const isExternalHref = activeSlide.href.startsWith('http://') || activeSlide.href.startsWith('https://');
    const cardSlots = useMemo(() => Array.from({ length: 3 }, (_, index) => cardAds[index] ?? null), [cardAds]);

    return (
        <section className="relative vertical-hero-texture" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
            <div
                className={`relative min-h-[560px] touch-pan-y select-none overflow-hidden ${heroImage ? 'marketplace-hero' : 'bg-(--bg-subtle)'}`}
                style={heroStyle}
                onPointerDown={handleHeroPointerDown}
                onPointerMove={handleHeroPointerMove}
                onPointerUp={handleHeroPointerUp}
                onPointerCancel={handleHeroPointerCancel}
                onPointerLeave={handleHeroPointerCancel}
                onClickCapture={handleHeroClickCapture}
            >
                {activeSlide.sponsored && activeSlide.href !== '#' ? (
                    <Link
                        href={activeSlide.href}
                        target={isExternalHref ? '_blank' : undefined}
                        rel={isExternalHref ? 'noopener noreferrer' : undefined}
                        aria-label="Ir al anuncio patrocinado"
                        className="absolute inset-0 z-1"
                    />
                ) : null}

                <div className="container-app relative z-2 flex min-h-[500px] items-center">
                    <div
                        className={`w-full max-w-2xl pt-16 pb-28 md:py-20 animate-fade-in ${alignmentClass(activeSlide.align)}`}
                        key={`${idx}-${activeSlide.id}`}
                    >
                        {showOverlayContent ? (
                            <>
                                {!activeSlide.sponsored ? (
                                    <p
                                        className={`mb-3 text-sm font-semibold tracking-[0.14em] uppercase ${heroImage ? 'text-white/80' : 'text-(--fg-muted)'}`}
                                    >
                                        {appName}
                                    </p>
                                ) : null}
                                <h1 className={`type-hero-title mb-5 ${heroImage ? 'text-white' : 'text-(--fg)'}`}>
                                    {activeSlide.headline}
                                </h1>
                                {activeSlide.sub ? (
                                    <p className={`text-[clamp(1rem,1.8vw,1.15rem)] mb-8 max-w-lg ${heroImage ? 'text-white/85' : 'text-(--fg-secondary)'}`}>
                                        {activeSlide.sub}
                                    </p>
                                ) : null}
                                <div className="flex items-center gap-3 flex-wrap">
                                    {activeSlide.cta ? (
                                        <PanelButtonLink
                                            variant="primary"
                                            href={activeSlide.href}
                                            target={isExternalHref ? '_blank' : undefined}
                                            rel={isExternalHref ? 'noopener noreferrer' : undefined}
                                            className="h-12 px-7 text-sm"
                                        >
                                            {activeSlide.cta} <IconArrowRight size={15} />
                                        </PanelButtonLink>
                                    ) : null}
                                    {!activeSlide.sponsored ? (
                                        <PanelButtonLink variant="secondary" href="/servicios" className="h-12 px-7 text-sm">
                                            Servicios <IconSparkles size={14} />
                                        </PanelButtonLink>
                                    ) : null}
                                </div>
                            </>
                        ) : null}
                    </div>
                </div>

                <div className="absolute inset-x-0 bottom-20 md:bottom-20 z-12">
                    <div className="container-app flex items-center justify-center">
                        <div
                            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 shadow-sm ${heroImage ? 'border-white/30 bg-black/35' : 'border-(--border) bg-(--surface)'}`}
                        >
                            {slides.map((_, index) => (
                                <button
                                    key={index}
                                    onClick={() => setIdx(index)}
                                    aria-label={`Ir al slide ${index + 1}`}
                                    className={`h-1 rounded-full transition-all duration-300 ${idx === index ? 'w-6' : 'w-2'} ${dotClass(idx === index, Boolean(heroImage))}`}
                                />
                            ))}
                        </div>
                    </div>
                </div>
            </div>

            {search}

            <div className="container-app pt-8 pb-10">
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                    {cardSlots.map((ad, slotIndex) => {
                        if (!ad) {
                            const placeholder = adPlaceholders[slotIndex] ?? adPlaceholders[0];
                            return (
                                <article
                                    key={`empty-slot-${slotIndex}`}
                                    className="relative overflow-hidden rounded-xl min-h-42.5 border border-(--border) bg-cover bg-center"
                                    style={{ backgroundImage: `linear-gradient(to right, rgba(0,0,0,0.58), rgba(0,0,0,0.24)), url(${placeholder.imageUrl})` }}
                                >
                                    <div className="relative z-2 h-full p-4 flex items-start">
                                        <span className="inline-flex w-fit rounded-full border border-white/20 bg-black/25 px-2.5 py-1 text-2xs font-medium uppercase tracking-[0.18em] text-white/80">
                                            {placeholder.label}
                                        </span>
                                    </div>
                                </article>
                            );
                        }

                        const href = ad.href || '#';
                        const hasLink = href !== '#';
                        const image = isMobileViewport ? ad.mobileImageUrl ?? ad.imageUrl : ad.imageUrl ?? ad.mobileImageUrl;
                        return (
                            <article
                                key={ad.id}
                                className="relative rounded-xl overflow-hidden min-h-42.5 border border-(--border) bg-(--bg-muted) bg-cover bg-center"
                                style={image ? { backgroundImage: `linear-gradient(to right, rgba(0,0,0,0.45), rgba(0,0,0,0.2)), url(${image})` } : undefined}
                            >
                                {hasLink ? (
                                    <Link
                                        href={href}
                                        target={ad.external ? '_blank' : undefined}
                                        rel={ad.external ? 'noopener noreferrer' : undefined}
                                        className="absolute inset-0 z-1"
                                        aria-label="Ir al anuncio"
                                    />
                                ) : null}
                                <div className="relative z-2 h-full p-4 flex flex-col justify-end">
                                    {ad.overlayEnabled ? (
                                        <>
                                            {ad.title ? <h3 className="text-base font-semibold text-white leading-tight line-clamp-2">{ad.title}</h3> : null}
                                            {ad.subtitle ? <p className="text-sm text-white/80 mt-1 line-clamp-2">{ad.subtitle}</p> : null}
                                        </>
                                    ) : (
                                        ad.title ? <p className="text-sm text-white/90">{ad.title}</p> : null
                                    )}
                                </div>
                            </article>
                        );
                    })}
                </div>
            </div>
        </section>
    );
}
