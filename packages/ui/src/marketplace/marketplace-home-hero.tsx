'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type FormEvent, type ReactNode, type TouchEvent } from 'react';
import { IconAdjustmentsHorizontal, IconArrowRight, IconSearch } from '@tabler/icons-react';
import {
    createAdvertisingClient,
    getActiveCampaignsByFormat,
    getActiveHeroCampaigns,
    getCampaignDestinationHref,
    type AdCampaign,
} from '@simple/utils';

/** Qué se busca: cambia el destino del buscador y las publicaciones que se muestran debajo. */
export type MarketplaceHomeMode<Key extends string = string> = {
    key: Key;
    label: string;
    placeholder: string;
    /** Listado donde se muestran los resultados. */
    href: string;
};

export type MarketplaceHomeHeroProps<Key extends string> = {
    title: string;
    photo: { src: string; alt: string };
    modes: MarketplaceHomeMode<Key>[];
    mode: Key;
    onModeChange: (mode: Key) => void;
    /** Otras secciones, junto a los modos. */
    links: Array<{ href: string; label: string }>;
    /** Búsqueda con todos los filtros; se abre desde el buscador. */
    filters: ReactNode;
    /** De qué app son los avisos pagados. */
    vertical: 'autos' | 'propiedades';
    /** Publicaciones; van antes de los avisos pagados chicos. */
    children: ReactNode;
};

const isExternal = (href: string) => /^https?:\/\//.test(href);

function CampaignPicture({ campaign, sizes }: { campaign: AdCampaign; sizes: string }) {
    const mobile = campaign.mobileImageDataUrl ?? campaign.desktopImageDataUrl;
    return (
        <>
            <Image src={campaign.desktopImageDataUrl} alt="" fill sizes={sizes} unoptimized className="hidden object-cover md:block" />
            <Image src={mobile} alt="" fill sizes={sizes} unoptimized className="object-cover md:hidden" />
        </>
    );
}

/** Aviso pagado: siempre dice que lo es. */
function CampaignLink({ campaign, tabbable = true }: { campaign: AdCampaign; tabbable?: boolean }) {
    const href = getCampaignDestinationHref(campaign);
    const external = isExternal(href);
    const title = campaign.overlayEnabled ? campaign.overlayTitle?.trim() : '';
    const subtitle = campaign.overlayEnabled ? campaign.overlaySubtitle?.trim() : '';
    const content = (
        <>
            <span className="text-sm">Publicidad</span>
            {title ? <span className="text-xl font-semibold tracking-tight lg:text-3xl">{title}</span> : null}
            {subtitle ? <span className="line-clamp-2 text-sm lg:text-base">{subtitle}</span> : null}
        </>
    );
    if (href === '#') return <div className="simple-cover__ad">{content}</div>;
    return (
        <Link
            href={href}
            target={external ? '_blank' : undefined}
            rel={external ? 'noopener noreferrer' : undefined}
            tabIndex={tabbable ? undefined : -1}
            aria-label={title ? `Publicidad: ${title}` : 'Ir al anuncio'}
            className="simple-cover__ad"
        >
            {content}
        </Link>
    );
}

/** Portada de Autos y Propiedades: título, buscador sobre la foto y las publicaciones al alcance. */
export function MarketplaceHomeHero<Key extends string>({
    title, photo, modes, mode, onModeChange, links, filters, vertical, children,
}: MarketplaceHomeHeroProps<Key>) {
    const router = useRouter();
    const [query, setQuery] = useState('');
    const [filtersOpen, setFiltersOpen] = useState(false);
    const [heroAds, setHeroAds] = useState<AdCampaign[]>([]);
    const [cardAds, setCardAds] = useState<AdCampaign[]>([]);
    const [slide, setSlide] = useState(0);
    const [paused, setPaused] = useState(false);
    const touchStart = useRef<number | null>(null);
    const active = modes.find(({ key }) => key === mode) ?? modes[0];
    const slideCount = heroAds.length + 1;
    const current = slide % slideCount;

    useEffect(() => {
        let mounted = true;
        const advertising = createAdvertisingClient(vertical);
        const load = async () => {
            const campaigns = await advertising.fetchPublicAdCampaigns();
            if (!mounted) return;
            setHeroAds(getActiveHeroCampaigns(campaigns));
            setCardAds(getActiveCampaignsByFormat(campaigns, 'card').slice(0, 3));
        };
        const reload = () => { void load(); };
        reload();
        window.addEventListener(advertising.AD_UPDATE_EVENT, reload);
        return () => {
            mounted = false;
            window.removeEventListener(advertising.AD_UPDATE_EVENT, reload);
        };
    }, [vertical]);

    useEffect(() => {
        if (paused || slideCount <= 1 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const timer = setInterval(() => setSlide((value) => (value + 1) % slideCount), 6000);
        return () => clearInterval(timer);
    }, [paused, slideCount]);

    const search = (event: FormEvent) => {
        event.preventDefault();
        const [path, own = ''] = active.href.split('?');
        const params = new URLSearchParams(own);
        if (query.trim()) params.set('q', query.trim());
        const suffix = params.toString();
        router.push(suffix ? `${path}?${suffix}` : path);
    };

    const endTouch = (event: TouchEvent) => {
        if (touchStart.current === null) return;
        const delta = event.changedTouches[0].clientX - touchStart.current;
        touchStart.current = null;
        if (Math.abs(delta) > 48) setSlide((value) => (value + (delta < 0 ? 1 : slideCount - 1)) % slideCount);
    };

    return (
        <div className="container-app simple-enter grid grid-cols-[minmax(0,1fr)] gap-4 pt-3 pb-10 lg:gap-6 lg:pt-8 lg:pb-16">
            <h1 className="type-hero-title max-w-[14ch] lg:max-w-none">{title}</h1>

            <section
                className="simple-cover"
                aria-label="Buscar"
                onMouseEnter={() => setPaused(true)}
                onMouseLeave={() => setPaused(false)}
                onFocus={() => setPaused(true)}
                onBlur={() => setPaused(false)}
                onTouchStart={(event) => { touchStart.current = slideCount > 1 ? event.touches[0].clientX : null; }}
                onTouchEnd={endTouch}
            >
                {heroAds.map((campaign, index) => (
                    <div key={campaign.id} className="simple-cover__slide" data-active={current === index || undefined}>
                        <CampaignPicture campaign={campaign} sizes="(max-width: 1280px) 100vw, 1280px" />
                        <CampaignLink campaign={campaign} tabbable={current === index} />
                    </div>
                ))}
                <div className="simple-cover__slide" data-active={current === slideCount - 1 || undefined}>
                    <Image src={photo.src} alt={photo.alt} fill priority sizes="(max-width: 1280px) 100vw, 1280px" />
                </div>

                {slideCount > 1 ? (
                    <div className="simple-cover__dots">
                        {Array.from({ length: slideCount }, (_, index) => (
                            <button key={index} type="button" onClick={() => setSlide(index)} aria-label={`Imagen ${index + 1} de ${slideCount}`} aria-current={current === index || undefined} />
                        ))}
                    </div>
                ) : null}

                <form className="simple-search" role="search" onSubmit={search}>
                    <IconSearch size={20} className="shrink-0" aria-hidden />
                    <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={active.placeholder} aria-label={active.placeholder} enterKeyHint="search" />
                    <button type="button" className="simple-search__filters" onClick={() => setFiltersOpen((open) => !open)} aria-expanded={filtersOpen} aria-label="Más filtros">
                        <IconAdjustmentsHorizontal size={20} />
                    </button>
                    <button type="submit" className="simple-search__go" aria-label="Buscar">
                        <IconArrowRight size={22} stroke={2} />
                    </button>
                </form>
            </section>

            <div className="simple-scroll-row -mx-(--container-pad) px-(--container-pad)" role="group" aria-label="Qué buscas">
                <div className="simple-group">
                {modes.map(({ key, label }) => (
                    <button key={key} type="button" className="simple-chip" aria-pressed={key === mode} onClick={() => onModeChange(key)}>{label}</button>
                ))}
                {links.map(({ href, label }) => <Link key={href} href={href} className="simple-chip">{label}</Link>)}
                </div>
            </div>

            {filtersOpen ? <div className="simple-card animate-scale-in p-2 lg:p-3">{filters}</div> : null}

            {children}

            {cardAds.length > 0 ? (
                <div className="grid gap-3 md:grid-cols-3">
                    {cardAds.map((campaign) => (
                        <div key={campaign.id} className="relative min-h-44 overflow-hidden rounded-[2.25rem] bg-(--bg-muted) text-white">
                            <CampaignPicture campaign={campaign} sizes="(max-width: 768px) 100vw, 420px" />
                            <CampaignLink campaign={campaign} />
                        </div>
                    ))}
                </div>
            ) : null}
        </div>
    );
}
