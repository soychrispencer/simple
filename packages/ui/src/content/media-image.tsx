'use client';

import { useEffect, useRef, useState, type ImgHTMLAttributes } from 'react';
import { IconPhotoOff } from '@tabler/icons-react';

type MediaImageProps = ImgHTMLAttributes<HTMLImageElement> & { src: string; alt: string };

/** Foto subida por una persona: si no carga, muestra un ícono neutro en vez del texto roto. */
export function MediaImage({ src, alt, className, ...rest }: MediaImageProps) {
    const ref = useRef<HTMLImageElement | null>(null);
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        const image = ref.current;
        // También cubre las que fallaron antes de que la página terminara de activarse.
        setFailed(Boolean(image?.complete && image.naturalWidth === 0 && !src.startsWith('data:image/svg')));
    }, [src]);

    if (failed) {
        return (
            <span className={`media-fallback ${className ?? ''}`} role={alt ? 'img' : undefined} aria-label={alt || undefined}>
                <IconPhotoOff size={22} stroke={1.6} aria-hidden />
            </span>
        );
    }
    return <img ref={ref} src={src} alt={alt} className={className} onError={() => setFailed(true)} {...rest} />;
}
