'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    IconChevronLeft,
    IconChevronRight,
    IconHeart,
    IconHeartFilled,
    IconPlayerPlay,
    IconShare3,
    IconVideo,
    IconX,
} from '@tabler/icons-react';
import { buildListingDetailMediaSlides, LISTING_IMAGE_WIDTHS, type ListingDetailMediaSlide } from '@simple/utils';
import { BrandIcon } from '../brand/brand-logo';
import type { SimpleAppId } from '@simple/config';
import { ListingImage } from './listing-image';

export type PublicListingDetailGalleryProps = {
    appId: SimpleAppId;
    /** Fotos cuadradas y completas: productos. */
    square?: boolean;
    /** Foto que corresponde a la opción elegida; al cambiar, la galería va hasta ella. */
    focusUrl?: string | null;
    title: string;
    images?: string[];
    videoUrl?: string | null;
    shareText?: string;
    saved: boolean;
    onToggleSaved: () => void;
};

/** Fotos y video de la ficha: se deslizan con el dedo y al tocar se abren en grande. */
export default function PublicListingDetailGallery({
    appId,
    square = false,
    focusUrl,
    title,
    images = [],
    videoUrl,
    shareText,
    saved,
    onToggleSaved,
}: PublicListingDetailGalleryProps) {
    const slides = useMemo(
        () => buildListingDetailMediaSlides({ images, videoUrl }),
        [images, videoUrl],
    );
    const poster = images[0];
    const hasMultiple = slides.length > 1;
    const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
    const [current, setCurrent] = useState(0);
    const trackRef = useRef<HTMLDivElement>(null);
    const [copyNotice, setCopyNotice] = useState<string | null>(null);

    const openLightbox = useCallback((index: number) => {
        setLightboxIndex(((index % slides.length) + slides.length) % slides.length);
    }, [slides.length]);

    const closeLightbox = useCallback(() => {
        setLightboxIndex(null);
    }, []);

    const goLightbox = useCallback((index: number) => {
        if (slides.length <= 0) return;
        setLightboxIndex(((index % slides.length) + slides.length) % slides.length);
    }, [slides.length]);

    const goTo = (index: number) => {
        const track = trackRef.current;
        track?.scrollTo({ left: index * track.clientWidth, behavior: 'smooth' });
    };

    useEffect(() => {
        const index = focusUrl ? slides.findIndex((slide) => slide.url === focusUrl) : -1;
        const track = trackRef.current;
        if (index >= 0 && track) track.scrollTo({ left: index * track.clientWidth, behavior: 'smooth' });
    }, [focusUrl, slides]);

    const handleShare = useCallback(async () => {
        const url = typeof window === 'undefined' ? '' : window.location.href;
        const text = shareText ?? title;

        if (typeof navigator !== 'undefined' && navigator.share) {
            try {
                await navigator.share({ title: text, text, url });
                return;
            } catch {
                // cancelado
            }
        }

        const copied = await navigator.clipboard.writeText(url).then(() => true, () => false);
        setCopyNotice(copied ? 'Enlace copiado' : 'Copia el enlace desde la barra del navegador');
        window.setTimeout(() => setCopyNotice(null), copied ? 2000 : 5000);
    }, [shareText, title]);

    useEffect(() => {
        if (lightboxIndex === null) return;
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';

        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') closeLightbox();
            if (event.key === 'ArrowLeft') goLightbox(lightboxIndex - 1);
            if (event.key === 'ArrowRight') goLightbox(lightboxIndex + 1);
        };

        window.addEventListener('keydown', onKeyDown);
        return () => {
            document.body.style.overflow = previousOverflow;
            window.removeEventListener('keydown', onKeyDown);
        };
    }, [closeLightbox, goLightbox, lightboxIndex]);

    return (
        <>
            <div className="simple-photo" data-square={square || undefined}>
                {slides.length === 0 ? (
                    <div className="simple-photo__empty">
                        <BrandIcon appId={appId} size="xl" variant="ghost" />
                        <span>Aún sin fotos</span>
                    </div>
                ) : (
                    <div
                        ref={trackRef}
                        className="simple-photo__track"
                        onScroll={(event) => {
                            const { scrollLeft, clientWidth } = event.currentTarget;
                            if (clientWidth > 0) setCurrent(Math.round(scrollLeft / clientWidth));
                        }}
                    >
                        {slides.map((slide, index) => (
                            <button
                                key={`${slide.type}-${slide.url}-${index}`}
                                type="button"
                                className="simple-photo__slide"
                                onClick={() => openLightbox(index)}
                                aria-label={slide.type === 'image' ? `Ver foto ${index + 1} en grande` : 'Ver video'}
                            >
                                <TileMedia slide={slide} title={title} poster={poster} priority={index === 0} />
                                {slide.type !== 'image' ? <span className="simple-round simple-photo__play"><IconPlayerPlay size={22} aria-hidden /></span> : null}
                            </button>
                        ))}
                    </div>
                )}

                <div className="simple-photo__actions">
                    <button type="button" onClick={onToggleSaved} className="simple-round" aria-pressed={saved} aria-label={saved ? 'Quitar de guardados' : 'Guardar'}>
                        {saved ? <IconHeartFilled size={20} /> : <IconHeart size={20} />}
                    </button>
                    <button type="button" onClick={() => void handleShare()} className="simple-round" aria-label="Compartir">
                        <IconShare3 size={20} />
                    </button>
                </div>

                {hasMultiple ? (
                    <>
                        <button type="button" className="simple-round simple-photo__nav" data-side="prev" aria-label="Foto anterior" disabled={current === 0} onClick={() => goTo(current - 1)}>
                            <IconChevronLeft size={20} />
                        </button>
                        <button type="button" className="simple-round simple-photo__nav" data-side="next" aria-label="Foto siguiente" disabled={current === slides.length - 1} onClick={() => goTo(current + 1)}>
                            <IconChevronRight size={20} />
                        </button>
                        <span className="simple-listing__count">{current + 1} de {slides.length}</span>
                    </>
                ) : null}
                {copyNotice ? <span className="simple-listing__toast" role="status">{copyNotice}</span> : null}
            </div>

            {lightboxIndex !== null && slides[lightboxIndex] ? (
                <Lightbox
                    slides={slides}
                    index={lightboxIndex}
                    title={title}
                    poster={poster}
                    onClose={closeLightbox}
                    onSelect={goLightbox}
                    onPrev={() => goLightbox(lightboxIndex - 1)}
                    onNext={() => goLightbox(lightboxIndex + 1)}
                />
            ) : null}
        </>
    );
}

function TileMedia({
    slide,
    title,
    poster,
    priority,
}: {
    slide: ListingDetailMediaSlide;
    title: string;
    poster?: string;
    priority?: boolean;
}) {
    const width = priority ? LISTING_IMAGE_WIDTHS.detail : LISTING_IMAGE_WIDTHS.card;
    const src = slide.type === 'image' ? slide.url : poster;
    if (!src) return <span className="public-listing-detail-gallery__tile-fallback" aria-hidden />;

    return (
        <ListingImage
            src={src}
            alt={slide.type === 'image' ? title : ''}
            width={width}
            className="public-listing-detail-gallery__tile-img"
            sizes={priority ? '(max-width: 1024px) 100vw, 60vw' : '(max-width: 1024px) 50vw, 20vw'}
            priority={priority}
        />
    );
}

function Lightbox({
    slides,
    index,
    title,
    poster,
    onClose,
    onSelect,
    onPrev,
    onNext,
}: {
    slides: ListingDetailMediaSlide[];
    index: number;
    title: string;
    poster?: string;
    onClose: () => void;
    onSelect: (index: number) => void;
    onPrev: () => void;
    onNext: () => void;
}) {
    const slide = slides[index]!;
    const hasMultiple = slides.length > 1;

    return (
        <div
            className="public-listing-detail-lightbox"
            role="dialog"
            aria-modal="true"
            aria-label={`Galería de ${title}`}
        >
            <button
                type="button"
                className="public-listing-detail-lightbox__backdrop"
                aria-label="Cerrar galería"
                onClick={onClose}
            />

            <div className="public-listing-detail-lightbox__chrome">
                <span className="public-listing-detail-lightbox__counter">
                    {index + 1} / {slides.length}
                </span>
                <button
                    type="button"
                    className="public-listing-detail-lightbox__close"
                    onClick={onClose}
                    aria-label="Cerrar"
                >
                    <IconX size={22} />
                </button>
            </div>

            {hasMultiple ? (
                <>
                    <button
                        type="button"
                        className="public-listing-detail-lightbox__nav public-listing-detail-lightbox__nav--prev"
                        onClick={onPrev}
                        aria-label="Anterior"
                    >
                        <IconChevronLeft size={24} />
                    </button>
                    <button
                        type="button"
                        className="public-listing-detail-lightbox__nav public-listing-detail-lightbox__nav--next"
                        onClick={onNext}
                        aria-label="Siguiente"
                    >
                        <IconChevronRight size={24} />
                    </button>
                </>
            ) : null}

            <div className="public-listing-detail-lightbox__stage">
                <LightboxMedia slide={slide} title={title} poster={poster} />
            </div>

            {hasMultiple ? (
                <div className="public-listing-detail-lightbox__thumbs" aria-label="Miniaturas">
                    {slides.map((entry, thumbIndex) => (
                        <button
                            key={`lb-${entry.type}-${entry.url}-${thumbIndex}`}
                            type="button"
                            className={[
                                'public-listing-detail-lightbox__thumb',
                                thumbIndex === index ? 'public-listing-detail-lightbox__thumb--active' : '',
                            ].filter(Boolean).join(' ')}
                            onClick={() => onSelect(thumbIndex)}
                            aria-label={entry.type === 'image' ? `Ir a imagen ${thumbIndex + 1}` : 'Ir al video'}
                            aria-current={thumbIndex === index}
                        >
                            <LightboxThumb slide={entry} poster={poster} />
                        </button>
                    ))}
                </div>
            ) : null}
        </div>
    );
}

function LightboxThumb({
    slide,
    poster,
}: {
    slide: ListingDetailMediaSlide;
    poster?: string;
}) {
    if (slide.type === 'image') {
        return <ListingImage
            src={slide.url}
            alt=""
            width={LISTING_IMAGE_WIDTHS.thumb}
            dimensions={{ width: 72, height: 54 }}
            sizes="72px"
            className="h-full w-full object-cover"
        />;
    }
    if (poster) {
        return (
            <span className="public-listing-detail-lightbox__thumb-video">
                <ListingImage
                    src={poster}
                    alt=""
                    width={LISTING_IMAGE_WIDTHS.thumb}
                    dimensions={{ width: 72, height: 54 }}
                    sizes="72px"
                    className="h-full w-full object-cover"
                />
                <span className="public-listing-detail-lightbox__thumb-video-icon">
                    <IconVideo size={16} />
                </span>
            </span>
        );
    }
    return (
        <span className="public-listing-detail-lightbox__thumb-video">
            <span className="public-listing-detail-lightbox__thumb-video-icon">
                <IconVideo size={18} />
            </span>
        </span>
    );
}

function LightboxMedia({
    slide,
    title,
    poster,
}: {
    slide: ListingDetailMediaSlide;
    title: string;
    poster?: string;
}) {
    if (slide.type === 'video-native') {
        return (
            <video
                key={slide.url}
                src={slide.url}
                className="public-listing-detail-lightbox__media public-listing-detail-lightbox__media--video"
                controls
                playsInline
                autoPlay
                preload="metadata"
                poster={poster}
            />
        );
    }

    if (slide.type === 'video-embed') {
        return (
            <iframe
                key={slide.url}
                src={slide.url}
                title={`Video de ${title}`}
                className="public-listing-detail-lightbox__media public-listing-detail-lightbox__media--embed"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
            />
        );
    }

    return (
        <ListingImage
            key={slide.url}
            src={slide.url}
            alt={title}
            width={LISTING_IMAGE_WIDTHS.detail}
            dimensions={{ width: 1600, height: 1200 }}
            sizes="100vw"
            className="public-listing-detail-lightbox__media public-listing-detail-lightbox__media--photo"
            priority
        />
    );
}
