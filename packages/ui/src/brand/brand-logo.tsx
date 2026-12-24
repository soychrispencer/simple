'use client';

import clsx from 'clsx';
import { getSimpleAppBrand, getSimpleBrandArtwork, type SimpleAppId } from '@simple/config';

export type BrandLogoVariant = 'default' | 'ghost' | 'onAccent' | 'watermark';

export type BrandLogoProps = {
    appId: SimpleAppId;
    className?: string;
    showWordmark?: boolean;
    showIcon?: boolean;
    size?: 'sm' | 'md' | 'lg' | 'xl';
    /** default: dibujo negro sobre el color de la app; ghost: solo el dibujo; watermark: sobre fotos. */
    variant?: BrandLogoVariant;
    /** `app`: solo el nombre de la app (encabezado del celular); `full`: «Simple» en gris y el nombre. */
    wordmark?: 'full' | 'app';
};

/** Ícono de una app: cuadro del color de la app con su dibujo (colores en theme-base.css). */
export function BrandIcon({ appId, size = 'md', variant = 'default', className }: Pick<BrandLogoProps, 'appId' | 'size' | 'variant' | 'className'>) {
    const artwork = getSimpleBrandArtwork(appId);
    return (
        <span className={clsx('brand-logo__icon', `brand-logo__icon--${size}`, `brand-logo__icon--${variant}`, className)} data-brand={appId}>
            <svg
                aria-hidden="true"
                viewBox="0 0 64 64"
                fill="none"
                dangerouslySetInnerHTML={{ __html: size === 'sm' || variant === 'watermark' ? artwork.micro : artwork.full }}
            />
        </span>
    );
}

export function BrandLogo({
    appId,
    className,
    showWordmark = true,
    showIcon = true,
    size = 'md',
    variant = 'default',
    wordmark = 'full',
}: BrandLogoProps) {
    const brand = getSimpleAppBrand(appId);
    const appName = appId === 'simpleplataforma' ? '' : brand.shortName.replace(/^Simple/, '') || brand.shortName;

    return (
        <span
            role="img"
            aria-label={brand.name}
            className={clsx('brand-logo', `brand-logo--${size}`, variant === 'watermark' && 'brand-logo--watermark', variant === 'onAccent' && 'brand-logo--on-accent', className)}
        >
            {showIcon ? <BrandIcon appId={appId} size={size} variant={variant} /> : null}
            {showWordmark ? (
                <span aria-hidden="true" className="brand-logo__wordmark">
                    {wordmark === 'full' || !appName ? <span className={appName ? 'brand-logo__simple' : undefined}>Simple</span> : null}
                    {appName}
                </span>
            ) : null}
        </span>
    );
}
