'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
    IconChevronLeft,
    IconChevronRight,
    IconDotsVertical,
    IconHeart,
    IconHeartFilled,
    IconPlayerPause,
    IconPlayerPlay,
    IconVolume,
    IconVolumeOff,
} from '@tabler/icons-react';
import { BrandIcon } from '../brand/brand-logo';
import { formatListingPrice, LISTING_IMAGE_WIDTHS, optimizeListingImageUrl } from '@simple/utils';
import { ListingImage } from '../listings/listing-image';
import type { ListingMode, ListingAccent } from './types';
import { joinClasses } from '../shared/join-classes';
import {
    MarketplaceReelShareMenu,
    buildDefaultReelShareMenuItems,
    type MarketplaceReelShareMenuItem,
} from './marketplace-reel-share-menu';
import { ListingReportDialog } from '../listings/listing-report-dialog';
import { shortenListingLocation } from './shared/build-reel-specs';
import { isEmbedOnlyVideoUrl } from '@simple/utils';

export type MarketplaceReelSpec = {
    icon?: ReactNode;
    label: string;
};

export type MarketplaceReelChip = {
    label: string;
};

type MediaItem =
    | { type: 'video'; url: string; thumbnail?: string }
    | { type: 'image'; url: string; thumbnail?: string };

export type MarketplaceReelListingCardProps = {
    href: string;
    title: string;
    price: string;
    /** Descuento junto al precio oferta. */
    discountPercent?: number;
    location: string;
    mode?: ListingMode;
    /** App de la publicación: define el dibujo que aparece cuando no hay fotos. */
    accent?: ListingAccent;
    images?: string[];
    videoUrl?: string;
    videoThumbnail?: string;
    /** Línea de datos bajo el título (sin comuna). Sin ella se arma con las primeras características. */
    details?: string;
    specs?: MarketplaceReelSpec[];
    /** Etiquetas sobre la foto: la primera es el tipo de publicación. */
    chips?: MarketplaceReelChip[];
    isSaved?: boolean;
    onSave?: (event: React.MouseEvent) => void;
    onNavigate: () => void;
    shareText: string;
    shareMenuItems?: MarketplaceReelShareMenuItem[];
    /** Publicación que se puede reportar desde el menú. Sin ella, la opción no aparece. */
    reportListingId?: string;
    emptyMediaLabel?: string;
    /** Vista previa al publicar: misma apariencia, sin navegación ni menús. */
    preview?: boolean;
    /** Foto más alta y video que se reproduce solo cuando la tarjeta está a la vista. */
    socialFeed?: boolean;
    /** Acciones de quien publica (panel): reemplazan el menú de compartir. */
    footerActions?: ReactNode;
    className?: string;
};

function isNativePlayableVideoUrl(url: string | undefined): url is string {
    const trimmed = url?.trim() ?? '';
    if (!trimmed) return false;
    if (isEmbedOnlyVideoUrl(trimmed)) return false;
    return trimmed.startsWith('blob:')
        || trimmed.startsWith('data:')
        || trimmed.startsWith('http');
}

export default function MarketplaceReelListingCard({
    href,
    title,
    price,
    discountPercent,
    location,
    mode = 'grid',
    accent = 'autos',
    images = [],
    videoUrl,
    videoThumbnail,
    details,
    specs = [],
    chips = [],
    isSaved = false,
    onSave,
    onNavigate,
    shareText,
    shareMenuItems,
    reportListingId,
    emptyMediaLabel,
    preview = false,
    socialFeed = false,
    footerActions,
    className,
}: MarketplaceReelListingCardProps) {
    const [currentMediaIndex, setCurrentMediaIndex] = useState(0);
    const [manualPlay, setManualPlay] = useState(false);
    const [suppressHoverPlay, setSuppressHoverPlay] = useState(false);
    const [isMuted, setIsMuted] = useState(true);
    const [isHovering, setIsHovering] = useState(false);
    const [isInView, setIsInView] = useState(false);
    const [showShareToast, setShowShareToast] = useState(false);
    const [shareToastMessage, setShareToastMessage] = useState('Link copiado');
    const [showMoreMenu, setShowMoreMenu] = useState(false);
    const [reportOpen, setReportOpen] = useState(false);
    const videoRef = useRef<HTMLVideoElement>(null);
    const cardRef = useRef<HTMLDivElement>(null);
    const menuAnchorRef = useRef<HTMLDivElement>(null);
    const touchStartX = useRef(0);
    const touchStartY = useRef(0);

    const isList = mode === 'list';

    const nativeVideoUrl = isNativePlayableVideoUrl(videoUrl) ? videoUrl : undefined;
    const fallbackThumbnail = videoThumbnail || images[0];

    const media: MediaItem[] = useMemo(() => {
        const photoItems = images.map((url) => ({ type: 'image' as const, url }));
        if (nativeVideoUrl) {
            return [
                { type: 'video' as const, url: nativeVideoUrl, thumbnail: fallbackThumbnail },
                ...photoItems,
            ];
        }
        return photoItems;
    }, [fallbackThumbnail, images, nativeVideoUrl]);

    const advanceMediaOnError = useCallback(() => {
        setCurrentMediaIndex((prev) => (prev < media.length - 1 ? prev + 1 : prev));
    }, [media.length]);

    const goToMedia = useCallback((direction: number, event: React.MouseEvent) => {
        event.stopPropagation();
        setCurrentMediaIndex((prev) => {
            const next = prev + direction;
            if (next < 0) return media.length - 1;
            if (next >= media.length) return 0;
            return next;
        });
    }, [media.length]);

    const shareUrl = useCallback(() => {
        if (typeof window === 'undefined') return href;
        return href.startsWith('http') ? href : `${window.location.origin}${href}`;
    }, [href]);

    const menuItems = useMemo(
        () =>
            shareMenuItems ??
            buildDefaultReelShareMenuItems({
                shareUrl: shareUrl(),
                shareText,
                onClose: () => setShowMoreMenu(false),
                onCopied: (message) => {
                    setShareToastMessage(message || 'Link copiado');
                    setShowShareToast(true);
                    setTimeout(() => setShowShareToast(false), 2000);
                },
                onReport: reportListingId && !preview ? () => setReportOpen(true) : undefined,
                onOpenListing: preview
                    ? undefined
                    : () => {
                        if (typeof window === 'undefined') return;
                        window.open(shareUrl(), '_blank', 'noopener,noreferrer');
                    },
            }),
        [reportListingId, preview, shareMenuItems, shareText, shareUrl],
    );

    const currentMedia = media[currentMediaIndex];
    const imageWidth = isList ? LISTING_IMAGE_WIDTHS.list : LISTING_IMAGE_WIDTHS.card;
    const videoPosterSource = currentMedia?.type === 'video'
        ? (currentMedia.thumbnail || images[0])
        : undefined;
    const videoPoster = videoPosterSource
        ? optimizeListingImageUrl(videoPosterSource, { width: imageWidth })
        : undefined;
    const isVideoPlaying = currentMedia?.type === 'video'
        && (manualPlay || ((isHovering || (socialFeed && isInView)) && !suppressHoverPlay));

    useEffect(() => {
        if (currentMediaIndex >= media.length) {
            setCurrentMediaIndex(0);
        }
    }, [currentMediaIndex, media.length]);

    useEffect(() => {
        setCurrentMediaIndex(0);
        setManualPlay(false);
        setSuppressHoverPlay(false);
    }, [nativeVideoUrl, images]);

    useEffect(() => {
        if (currentMedia?.type !== 'video') {
            setManualPlay(false);
            setSuppressHoverPlay(false);
        }
    }, [currentMedia?.type]);

    useEffect(() => {
        const video = videoRef.current;
        if (!video) return;

        if (isVideoPlaying) {
            void video.play().catch(() => undefined);
        } else {
            video.pause();
        }
    }, [isVideoPlaying, currentMediaIndex]);

    useEffect(() => {
        if (!socialFeed || !cardRef.current || typeof IntersectionObserver === 'undefined') {
            setIsInView(false);
            return;
        }

        const observer = new IntersectionObserver(
            ([entry]) => {
                const visible = entry.isIntersecting && entry.intersectionRatio >= 0.55;
                setIsInView(visible);
                if (!visible) setSuppressHoverPlay(false);
            },
            { threshold: [0, 0.55] },
        );
        observer.observe(cardRef.current);
        return () => observer.disconnect();
    }, [socialFeed]);

    const handleCardMouseEnter = () => {
        setIsHovering(true);
        setSuppressHoverPlay(false);
    };
    const handleCardMouseLeave = () => {
        setIsHovering(false);
    };
    const toggleVideoPlayback = (event: React.MouseEvent) => {
        event.stopPropagation();
        if (isVideoPlaying) {
            setManualPlay(false);
            setSuppressHoverPlay(true);
        } else {
            setManualPlay(true);
            setSuppressHoverPlay(false);
        }
    };

    const handleTouchStart = (event: React.TouchEvent) => {
        touchStartX.current = event.touches[0].clientX;
        touchStartY.current = event.touches[0].clientY;
    };

    const handleTouchEnd = (event: React.TouchEvent) => {
        if (media.length <= 1) return;
        const deltaX = event.changedTouches[0].clientX - touchStartX.current;
        const deltaY = event.changedTouches[0].clientY - touchStartY.current;
        if (Math.abs(deltaX) < 40 || Math.abs(deltaY) > Math.abs(deltaX)) return;
        if (deltaX < 0 && currentMediaIndex < media.length - 1) {
            setCurrentMediaIndex((prev) => prev + 1);
        } else if (deltaX > 0 && currentMediaIndex > 0) {
            setCurrentMediaIndex((prev) => prev - 1);
        }
    };

    const handleWheel = (event: React.WheelEvent) => {
        if (media.length <= 1) return;
        if (Math.abs(event.deltaX) > Math.abs(event.deltaY) && Math.abs(event.deltaX) > 30) {
            event.preventDefault();
            if (event.deltaX > 0 && currentMediaIndex < media.length - 1) {
                setCurrentMediaIndex((prev) => prev + 1);
            } else if (event.deltaX < 0 && currentMediaIndex > 0) {
                setCurrentMediaIndex((prev) => prev - 1);
            }
        }
    };

    // En la lista no hay etiqueta sobre la foto: el tipo va primero en los datos.
    const kind = isList && chips[0]?.label !== 'Venta' ? chips[0]?.label : undefined;
    const summary = [
        kind,
        details ?? specs.slice(0, 3).map((spec) => spec.label.trim()).filter((label) => label && label !== '—').join(', '),
        location ? shortenListingLocation(location) : '',
    ].filter(Boolean).join(', ');

    const mediaLayer = currentMedia ? (
        currentMedia.type === 'video' ? (
            <>
                {videoPoster ? (
                    <img
                        src={videoPoster}
                        alt=""
                        aria-hidden
                        className="absolute inset-0 h-full w-full object-cover"
                        draggable={false}
                        decoding="async"
                        loading={socialFeed ? 'lazy' : undefined}
                    />
                ) : null}
                <video
                    ref={videoRef}
                    src={currentMedia.url}
                    poster={socialFeed && !isInView ? undefined : videoPoster}
                    className="absolute inset-0 z-[1] h-full w-full object-cover"
                    autoPlay={false}
                    muted={isMuted}
                    loop
                    playsInline
                    preload={socialFeed && !isInView ? 'none' : 'metadata'}
                    controls={false}
                    onError={advanceMediaOnError}
                />
            </>
        ) : (
            <ListingImage
                src={currentMedia.url}
                alt={title}
                width={imageWidth}
                sizes={isList ? '160px' : '(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 420px'}
                className="object-cover"
                loading={preview ? 'eager' : 'lazy'}
                priority={preview}
                onFatalError={advanceMediaOnError}
            />
        )
    ) : (
        <div className="simple-listing__empty">
            <BrandIcon appId={accent === 'propiedades' ? 'simplepropiedades' : 'simpleautos'} size="xl" variant="ghost" />
            {emptyMediaLabel && !isList ? <span>{emptyMediaLabel}</span> : null}
        </div>
    );

    const mediaNav = media.length > 1 && !isList ? (
        <>
            <button type="button" aria-label="Imagen anterior" onClick={(event) => goToMedia(-1, event)} className="simple-listing__nav" data-side="prev">
                <IconChevronLeft size={18} />
            </button>
            <button type="button" aria-label="Imagen siguiente" onClick={(event) => goToMedia(1, event)} className="simple-listing__nav" data-side="next">
                <IconChevronRight size={18} />
            </button>
            <span className="simple-listing__count">{currentMediaIndex + 1} de {media.length}</span>
        </>
    ) : null;

    const videoControls = currentMedia?.type === 'video' ? (
        <div className="simple-listing__video">
            <button type="button" onClick={toggleVideoPlayback} className="simple-round" aria-label={isVideoPlaying ? 'Pausar' : 'Reproducir'}>
                {isVideoPlaying ? <IconPlayerPause size={18} /> : <IconPlayerPlay size={18} />}
            </button>
            {isList ? null : (
                <button
                    type="button"
                    onClick={(event) => {
                        event.stopPropagation();
                        if (!videoRef.current) return;
                        videoRef.current.muted = !isMuted;
                        setIsMuted(!isMuted);
                    }}
                    className="simple-round"
                    aria-label={isMuted ? 'Activar sonido' : 'Silenciar'}
                >
                    {isMuted ? <IconVolumeOff size={18} /> : <IconVolume size={18} />}
                </button>
            )}
        </div>
    ) : null;

    const moreMenu = preview ? null : (
        <div className="relative shrink-0" ref={menuAnchorRef}>
            <button
                type="button"
                onClick={(event) => {
                    event.stopPropagation();
                    setShowMoreMenu((prev) => !prev);
                }}
                className="simple-listing__menu"
                aria-label="Más opciones"
                aria-expanded={showMoreMenu}
            >
                <IconDotsVertical size={18} />
            </button>
            <MarketplaceReelShareMenu
                open={showMoreMenu}
                anchorRef={menuAnchorRef}
                onClose={() => setShowMoreMenu(false)}
                items={menuItems}
            />
        </div>
    );

    return (
        <div
            ref={cardRef}
            role={preview ? 'img' : 'link'}
            aria-label={preview ? `Vista previa: ${title}` : undefined}
            tabIndex={preview ? -1 : 0}
            data-mode={isList ? 'list' : 'grid'}
            data-tall={socialFeed || undefined}
            onClick={() => {
                if (preview || showMoreMenu) return;
                onNavigate();
            }}
            onKeyDown={(event) => {
                if (preview || event.target !== event.currentTarget) return;
                if (event.key === 'Enter') onNavigate();
            }}
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
            onWheel={handleWheel}
            onMouseEnter={handleCardMouseEnter}
            onMouseLeave={handleCardMouseLeave}
            className={joinClasses('simple-listing', className)}
        >
            <div className="simple-listing__media">
                {mediaLayer}
                {chips.length > 0 && !isList ? (
                    <div className="simple-listing__chips">
                        {chips.slice(0, 2).map((chip) => <span key={chip.label}>{chip.label}</span>)}
                    </div>
                ) : null}
                {mediaNav}
                {videoControls}
            </div>

            {onSave ? (
                <button
                    type="button"
                    onClick={(event) => {
                        event.stopPropagation();
                        onSave(event);
                    }}
                    className="simple-listing__save"
                    aria-pressed={isSaved}
                    aria-label={isSaved ? 'Quitar de guardados' : 'Guardar'}
                >
                    {isSaved ? <IconHeartFilled size={20} /> : <IconHeart size={20} />}
                </button>
            ) : null}

            <div className="simple-listing__body">
                <h3 className="simple-listing__title">{title}</h3>
                {summary ? <p className="simple-listing__detail">{summary}</p> : null}
                <div className="simple-listing__foot">
                    <p className="simple-listing__price">{formatListingPrice(price)}</p>
                    {discountPercent && discountPercent > 0 ? <span className="simple-listing__discount">-{discountPercent}%</span> : null}
                    {footerActions || isList ? null : moreMenu}
                </div>
                {footerActions && !isList ? <div className="simple-listing__owner">{footerActions}</div> : null}
            </div>
            {footerActions && isList ? <div className="simple-listing__owner">{footerActions}</div> : null}

            {showShareToast ? <div className="simple-listing__toast" role="status">{shareToastMessage}</div> : null}
            {reportListingId ? (
                <ListingReportDialog open={reportOpen} listingId={reportListingId} title={title} onClose={() => setReportOpen(false)} />
            ) : null}
        </div>
    );
}
