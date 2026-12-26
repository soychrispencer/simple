'use client';

import { getImageProps } from 'next/image';
import { useEffect, useRef, useState, type ImgHTMLAttributes, type ReactNode } from 'react';
import { IconPhotoOff } from '@tabler/icons-react';

type MediaImageProps = ImgHTMLAttributes<HTMLImageElement> & {
    src: string;
    alt: string;
    /** Lo que se muestra si la foto no carga; sin esto, un ícono neutro. */
    fallback?: ReactNode;
};

/** Vistas previas, dibujos, animaciones y enlaces firmados se muestran tal cual. */
const CAN_PREPARE = /^(https:\/\/|\/(?!\/|api\/))[^?]+$/i;
const AS_IS = /\.(svg|gif)$/i;

/** La misma foto en varios tamaños, para que el navegador baje solo el que necesita. */
function lightSources(src: string, sizes: string) {
    if (!CAN_PREPARE.test(src) || AS_IS.test(src)) return null;
    // Las medidas solo sirven para armar la lista de tamaños; el espacio lo decide quien la usa.
    const { props } = getImageProps({ src, alt: '', width: 1200, height: 900, sizes, quality: 65 });
    return { src: props.src, srcSet: props.srcSet };
}

/**
 * Foto subida por una persona: versión liviana, luego la original y, si tampoco carga, un ícono neutro.
 * El navegador calcula el tamaño; para las que ocupan todo el ancho, `sizes="100vw"`.
 */
export function MediaImage({ src, alt, className, sizes = 'auto, 320px', loading = 'lazy', fallback, ...rest }: MediaImageProps) {
    const ref = useRef<HTMLImageElement | null>(null);
    const [stage, setStage] = useState<'light' | 'original' | 'failed'>('light');
    const light = stage === 'light' ? lightSources(src, sizes) : null;
    const fail = () => setStage(light ? 'original' : 'failed');

    useEffect(() => {
        const image = ref.current;
        // También cubre las que fallaron antes de que la página terminara de activarse.
        const broken = Boolean(image?.complete && image.currentSrc && image.naturalWidth === 0 && !src.startsWith('data:image/svg'));
        setStage(!broken ? 'light' : lightSources(src, sizes) ? 'original' : 'failed');
    }, [src, sizes]);

    if (stage === 'failed' && fallback !== undefined) return fallback;
    if (stage === 'failed') {
        return (
            <span className={`media-fallback ${className ?? ''}`} role={alt ? 'img' : undefined} aria-label={alt || undefined}>
                <IconPhotoOff size={22} stroke={1.6} aria-hidden />
            </span>
        );
    }
    return <img ref={ref} alt={alt} className={className} loading={loading} sizes={light ? sizes : undefined} srcSet={light?.srcSet} src={light?.src ?? src} onError={fail} {...rest} />;
}
