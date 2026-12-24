'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import type { SimpleAppId } from '@simple/config';
import { BrandIcon } from '../brand';
import { MediaImage } from '../content/media-image';

export type OperatorDirectoryCardProps = {
    appId: SimpleAppId;
    href: string;
    name: string;
    coverUrl?: string | null;
    logoUrl?: string | null;
    /** Etiquetas sobre la foto: «Destacado», «Nuevo». */
    tags?: string[];
    /** Dónde atiende, qué incluye, nota. Una línea cada una. */
    details?: Array<string | null | undefined>;
    /** Precio o modalidad, abajo. */
    foot?: ReactNode;
    /** Botón de guardar; usa la clase simple-listing__save. */
    action?: ReactNode;
};

/** Tarjeta de un mariachi o profesional: foto limpia; nombre, datos y precio debajo. */
export function OperatorDirectoryCard({ appId, href, name, coverUrl, logoUrl, tags = [], details = [], foot, action }: OperatorDirectoryCardProps) {
    return (
        <article className="simple-listing">
            <div className="simple-listing__media">
                {coverUrl ? (
                    <MediaImage src={coverUrl} alt="" className="size-full object-cover" loading="lazy" />
                ) : (
                    <div className="simple-listing__empty"><BrandIcon appId={appId} size="xl" variant="ghost" /></div>
                )}
                {tags.length > 0 ? <div className="simple-listing__chips">{tags.map((tag) => <span key={tag}>{tag}</span>)}</div> : null}
            </div>
            <Link href={href} className="absolute inset-0 z-1 rounded-[inherit]" aria-label={`Ver ${name}`} />
            {action}
            <div className="simple-listing__body">
                <div className="flex min-w-0 items-center gap-3">
                    {logoUrl ? <MediaImage src={logoUrl} alt="" className="size-10 shrink-0 rounded-full object-cover" loading="lazy" /> : null}
                    <h3 className="simple-listing__title text-lg">{name}</h3>
                </div>
                {details.filter(Boolean).map((detail) => <p key={detail} className="simple-listing__detail line-clamp-2">{detail}</p>)}
                {foot ? <div className="simple-listing__foot">{foot}</div> : null}
            </div>
        </article>
    );
}
