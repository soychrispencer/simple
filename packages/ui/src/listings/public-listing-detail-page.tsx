'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { IconArrowRight, IconMessageCircle } from '@tabler/icons-react';
import { formatListingPrice, resolveListingSellerAvatarUrl, trackItemView } from '@simple/utils';
import { PublicBreadcrumbs } from '../layout/public-breadcrumbs';
import { SimpleAction } from '../layout/simple-action';
import type { ListingAccent } from '../listing-card/types';
import { initialsFromPublicProfileName } from '../public-profile';
import { PublicListingContactCard, type ListingContactUser } from './public-listing-contact-card';
import PublicListingDetailGallery from './public-listing-detail-gallery';

export type PublicListingDetailItem = {
    id: string;
    href: string;
    title: string;
    description?: string | null;
    location?: string | null;
    price: string;
    priceOriginal?: string | null;
    discountPercent?: number | null;
    publishedAgo: string;
    views: number;
    images?: string[];
    videoUrl?: string | null;
    sectionLabel: string;
    seller?: {
        name: string;
        profileHref?: string | null;
        avatarUrl?: string | null;
        email: string;
        phone: string | null;
        whatsapp?: string | null;
    } | null;
};

export type PublicListingDetailPageProps = {
    accent: ListingAccent;
    item: PublicListingDetailItem;
    /** Listado del que viene, para volver. */
    sectionHref: string;
    /** «Arriendo» u «Oferta actual»; en venta, «Precio». */
    priceLabel?: string;
    /** Año y dueños en un auto; nada en una propiedad. Va antes del lugar. */
    lead?: string;
    /** Los tres datos que más pesan al decidir. */
    facts: Array<{ value: string; label: string }>;
    details: Array<{ label: string; value: string }>;
    /** Aviso bajo el precio (disponibilidad de un proyecto, por ejemplo). */
    notice?: ReactNode;
    /** Simulador de crédito. */
    tool?: { href: string; label: string; detail: string } | null;
    saved: boolean;
    onToggleSaved: () => void;
    user: ListingContactUser;
    onLogin: () => void;
    /** Más publicaciones de quien vende. */
    children?: ReactNode;
};

/** Separa «3 dormitorios» en el número grande y su nombre. */
export function splitListingFact(text: string, fallbackLabel: string): { value: string; label: string } {
    const match = text.trim().match(/^([\d.,]+)\s*(.+)$/);
    if (!match) return { value: text.trim(), label: fallbackLabel };
    const unit = match[2].trim();
    if (/^km$/i.test(unit)) return { value: match[1], label: 'kilómetros' };
    if (/^m[²2]/i.test(unit)) return { value: match[1], label: 'm²' };
    return { value: match[1], label: unit };
}

function SellerAvatar({ name, avatarUrl }: { name: string; avatarUrl?: string | null }) {
    const src = resolveListingSellerAvatarUrl({ avatarUrl });
    const [failed, setFailed] = useState(false);
    return (
        <span className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-(--bg-muted) font-semibold" aria-hidden>
            {src && !failed
                ? <Image src={src} alt="" width={48} height={48} className="size-full object-cover" onError={() => setFailed(true)} />
                : initialsFromPublicProfileName(name)}
        </span>
    );
}

/** Ficha pública de un auto o una propiedad. */
export function PublicListingDetailPage({
    accent, item, sectionHref, priceLabel = 'Precio', lead, facts, details, notice, tool, saved, onToggleSaved, user, onLogin, children,
}: PublicListingDetailPageProps) {
    const contactRef = useRef<HTMLDivElement>(null);
    const [contactVisible, setContactVisible] = useState(false);
    const seller = item.seller;
    const sellerName = seller?.name ?? 'Quien publica';
    const hasOffer = Boolean(item.priceOriginal?.trim() && item.priceOriginal !== item.price);
    const published = /^\d/.test(item.publishedAgo) ? `hace ${item.publishedAgo}` : item.publishedAgo;

    useEffect(() => {
        if (!contactRef.current) return;
        const observer = new IntersectionObserver(([entry]) => setContactVisible(entry.isIntersecting), { threshold: 0.35 });
        observer.observe(contactRef.current);
        return () => observer.disconnect();
    }, []);

    useEffect(() => trackItemView(accent, item.id), [accent, item.id]);

    const goToContact = () => {
        contactRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        contactRef.current?.querySelector('textarea')?.focus({ preventScroll: true });
    };

    const sellerIdentity = (
        <>
            <SellerAvatar name={sellerName} avatarUrl={seller?.avatarUrl} />
            <span className="min-w-0">
                <span className="block truncate font-semibold">{sellerName}</span>
                {seller?.profileHref ? <span className="block text-sm text-(--fg-muted)">Ver perfil</span> : null}
            </span>
        </>
    );

    return (
        <div className="container-app pb-28 lg:pt-6 lg:pb-16">
            <PublicBreadcrumbs
                className="mb-6 hidden items-center gap-1.5 text-sm lg:flex"
                items={[{ label: 'Inicio', href: '/' }, { label: item.sectionLabel, href: sectionHref }, { label: item.title }]}
            />

            <div className="simple-enter grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_26rem] lg:grid-rows-[auto_1fr] lg:gap-x-10">
                <PublicListingDetailGallery
                    appId={accent === 'propiedades' ? 'simplepropiedades' : 'simpleautos'}
                    title={item.title}
                    images={item.images}
                    videoUrl={item.videoUrl}
                    shareText={`Mira ${item.title} en Simple`}
                    saved={saved}
                    onToggleSaved={onToggleSaved}
                />

                <aside className="lg:col-start-2 lg:row-span-2 lg:row-start-1">
                    <div className="grid gap-6 lg:sticky lg:top-24">
                        <header className="grid gap-1.5">
                            <h1 className="text-[1.75rem] leading-[1.12] font-semibold tracking-tight text-pretty">{item.title}</h1>
                            <p className="text-(--fg-muted)">{[lead, item.location || 'Ubicación por confirmar'].filter(Boolean).join(', ')}</p>
                        </header>

                        {facts.length > 0 ? (
                            <dl className="simple-facts">
                                {facts.slice(0, 3).map((fact) => (
                                    <div key={fact.label} className="simple-stat flex-col-reverse">
                                        <dt className="simple-stat__label truncate">{fact.label}</dt>
                                        <dd className="simple-stat__value truncate">{fact.value}</dd>
                                    </div>
                                ))}
                            </dl>
                        ) : null}

                        <div className="flex items-center justify-between gap-3">
                            {seller?.profileHref
                                ? <Link href={seller.profileHref} className="flex min-w-0 items-center gap-3">{sellerIdentity}</Link>
                                : <span className="flex min-w-0 items-center gap-3">{sellerIdentity}</span>}
                            <button type="button" onClick={goToContact} className="simple-round" aria-label={`Escribir a ${sellerName}`}>
                                <IconMessageCircle size={20} aria-hidden />
                            </button>
                        </div>

                        <div className="grid gap-3">
                            <div className="simple-price">
                                <p className="text-sm text-(--fg-muted)">
                                    {hasOffer ? <>Antes <s>{formatListingPrice(item.priceOriginal!)}</s></> : priceLabel}
                                    {hasOffer && item.discountPercent ? <span className="simple-listing__discount ml-2 text-(--fg)">-{item.discountPercent}%</span> : null}
                                </p>
                                <p className="simple-price__amount">{formatListingPrice(item.price)}</p>
                            </div>
                            <p className="text-sm text-(--fg-muted)">Publicado {published}, {item.views.toLocaleString('es-CL')} {item.views === 1 ? 'visita' : 'visitas'}</p>
                            {notice ? <p className="simple-notice">{notice}</p> : null}
                        </div>

                        <div ref={contactRef} className="scroll-mt-28">
                            <PublicListingContactCard
                                vertical={accent === 'propiedades' ? 'propiedades' : 'autos'}
                                user={user}
                                onLogin={onLogin}
                                listingId={item.id}
                                listingTitle={item.title}
                                seller={seller}
                            />
                        </div>

                        {tool ? (
                            <Link href={tool.href} className="simple-card flex items-center justify-between gap-4 p-5">
                                <span>
                                    <span className="block font-semibold">{tool.label}</span>
                                    <span className="block text-sm text-(--fg-muted)">{tool.detail}</span>
                                </span>
                                <IconArrowRight size={20} className="shrink-0" aria-hidden />
                            </Link>
                        ) : null}
                    </div>
                </aside>

                <div className="grid content-start gap-8 lg:gap-10">
                    <section className="grid gap-3">
                        <h2 className="type-section-title">Descripción</h2>
                        <p className="max-w-[68ch] leading-relaxed whitespace-pre-wrap text-(--fg-secondary)">
                            {item.description || 'Quien publica no agregó una descripción. Escríbele para saber más.'}
                        </p>
                    </section>

                    {details.length > 0 ? (
                        <section className="grid gap-3">
                            <h2 className="type-section-title">Detalles</h2>
                            <dl className="simple-card px-5 py-2">
                                {details.map((detail) => (
                                    <div key={`${detail.label}-${detail.value}`} className="flex min-h-12 items-center justify-between gap-4 border-b border-(--border) py-2 last:border-b-0">
                                        <dt className="text-(--fg-muted)">{detail.label}</dt>
                                        <dd className="text-right font-medium">{detail.value}</dd>
                                    </div>
                                ))}
                            </dl>
                        </section>
                    ) : null}

                    {children}
                </div>
            </div>

            <div className="simple-dock" data-away={contactVisible || undefined}>
                <SimpleAction onClick={goToContact}>Contactar</SimpleAction>
            </div>
        </div>
    );
}
