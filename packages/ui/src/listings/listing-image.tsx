'use client';

import Image from 'next/image';
import { useEffect, useState } from 'react';
import { IconPhotoOff } from '@tabler/icons-react';
import { optimizeListingImageUrl } from '@simple/utils';

export type ListingImageProps = {
    src: string;
    alt: string;
    /** Ancho en píxeles que se pide al servidor de imágenes. */
    width: number;
    sizes: string;
    className?: string;
    loading?: 'lazy' | 'eager';
    priority?: boolean;
    /** Medidas fijas; sin ellas, la foto llena su contenedor. */
    dimensions?: { width: number; height: number };
    /** Si se entrega, quien la usa decide qué mostrar cuando la foto no existe. */
    onFatalError?: () => void;
};

/** Foto de una publicación: versión liviana, luego la original y, si tampoco carga, un ícono neutro. */
export function ListingImage({ src, alt, width, sizes, className, loading = 'lazy', priority = false, dimensions, onFatalError }: ListingImageProps) {
    const light = optimizeListingImageUrl(src, { width });
    const [stage, setStage] = useState<'light' | 'original' | 'failed'>('light');

    useEffect(() => setStage('light'), [light]);

    if (stage === 'failed') {
        return (
            <span className="media-fallback" role={alt ? 'img' : undefined} aria-label={alt || undefined}>
                <IconPhotoOff size={24} stroke={1.6} aria-hidden />
            </span>
        );
    }

    const usingLight = stage === 'light' && light !== src;
    const current = usingLight ? light : src;
    return (
        <Image
            src={current}
            alt={alt}
            {...(dimensions ?? { fill: true })}
            sizes={sizes}
            quality={65}
            className={className}
            draggable={false}
            loading={priority ? undefined : loading}
            priority={priority}
            // Lo que ya viene liviano (o incrustado) no se vuelve a procesar.
            unoptimized={usingLight || current.startsWith('data:') || current.startsWith('blob:')}
            onError={() => {
                if (usingLight) {
                    setStage('original');
                    return;
                }
                if (onFatalError) onFatalError();
                else setStage('failed');
            }}
        />
    );
}
