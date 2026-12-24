'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
    IconBed,
    IconBuilding,
    IconRuler,
    IconBath,
    IconChevronDown,
} from '@tabler/icons-react';
import { PublicBreadcrumbs } from '@simple/ui/layout';
import { useAuth } from '@simple/auth';
import { PublicListingContactCard } from '@simple/ui/listings';
import { buildSimuladorHipotecarioHrefFromListing } from '@/lib/hipotecario/listing-href';
import { VALOR_UF_REFERENCIAL } from '@/lib/hipotecario/tasas-referenciales';
import { type PublicListing } from '@/lib/public-listings';
import { JsonLd } from '@simple/ui/content';
import { buildPropertyJsonLd } from '@/lib/schema';
import {
    PublicListingDetailGallery,
    PublicListingDetailHeader,
    PublicListingDetailPriceCard,
    PublicListingDetailSellerCard,
    PublicListingDetailSpecGrid,
    PublicListingDetailSpecItem,
} from '@simple/ui/listings';
import { PanelBlockHeader } from '@simple/ui/panel';
import { PanelCard } from '@simple/ui/panel';
import { SellerProductsCrossSell } from '@/components/listings/seller-products-cross-sell';

function sectionBadgeTone(section: PublicListing['section']) {
    if (section === 'project') return 'info' as const;
    if (section === 'rent') return 'warning' as const;
    return 'success' as const;
}

function sectionHref(section: PublicListing['section']) {
    if (section === 'rent') return '/arriendos';
    if (section === 'project') return '/proyectos';
    return '/ventas';
}

function propertyHighlightTags(summary: string[]) {
    return summary
        .filter((entry) => /proyecto|nuevo|entrega|inmobiliaria|dueño/i.test(entry))
        .slice(0, 3);
}

function expandCompactPropertyTag(entry: string): string {
    const dorm = entry.match(/^(\d+)\s*D$/i);
    if (dorm) return `${dorm[1]} dormitorio${dorm[1] === '1' ? '' : 's'}`;
    const bath = entry.match(/^(\d+)\s*B$/i);
    if (bath) return `${bath[1]} baño${bath[1] === '1' ? '' : 's'}`;
    const parking = entry.match(/^(\d+)\s*E$/i);
    if (parking) return `${parking[1]} estacionamiento${parking[1] === '1' ? '' : 's'}`;
    const storage = entry.match(/^(\d+)\s*Bo$/i);
    if (storage) return `${storage[1]} bodega${storage[1] === '1' ? '' : 's'}`;
    return entry;
}

function findSummaryValue(summary: string[], patterns: RegExp[]) {
    const match = summary.find((entry) => patterns.some((pattern) => pattern.test(entry)));
    return match ? expandCompactPropertyTag(match) : 'Por definir';
}

function formatAvailabilityDate(value?: string | null) {
    const match = value?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return match ? `${match[3]}/${match[2]}/${match[1]}` : null;
}

interface PropertyDetailClientProps {
    item: PublicListing;
    valorUF?: number;
}

function CollapsibleSection({
    title,
    children,
    defaultExpanded = false,
}: {
    title: string;
    children: React.ReactNode;
    defaultExpanded?: boolean;
}) {
    const [isExpanded, setIsExpanded] = useState(defaultExpanded);

    return (
        <PanelCard size="lg">
            <button
                type="button"
                onClick={() => setIsExpanded(!isExpanded)}
                className="flex w-full items-center justify-between text-left"
                aria-expanded={isExpanded}
            >
                <PanelBlockHeader title={title} className="mb-0" />
                <IconChevronDown
                    size={20}
                    className="transition-transform duration-200 text-(--fg-secondary)"
                    style={{ transform: isExpanded ? 'rotate(180deg)' : 'rotate(0deg)' }}
                />
            </button>
            {isExpanded && <div className="mt-4">{children}</div>}
        </PanelCard>
    );
}

export default function PropertyDetailClient({
    item,
    valorUF = VALOR_UF_REFERENCIAL,
}: PropertyDetailClientProps) {
    const { user } = useAuth();
    const financingLink =
        item.section === 'sale' || item.section === 'project' ? (
            <Link
                href={buildSimuladorHipotecarioHrefFromListing(item, valorUF)}
                className="mt-5 flex w-full items-center justify-center rounded-xl border px-4 py-3 text-sm font-semibold transition-colors hover:bg-[var(--bg-subtle)] text-(--fg)"
                style={{ borderColor: 'var(--border)' }}
            >
                Simular crédito hipotecario
            </Link>
        ) : null;

    const sellerBlock = (
        <>
            <PublicListingDetailSellerCard
                sellerName={item.seller?.name ?? 'Cuenta SimplePropiedades'}
                sellerBadge={item.seller ? 'En SimplePropiedades' : undefined}
                profileHref={item.seller?.profileHref}
                profileLinkLabel="Ver perfil público"
                avatarUrl={item.seller?.avatarUrl}
            />
            <PublicListingContactCard
                vertical="propiedades"
                user={user}
                listingId={item.id}
                listingTitle={item.title}
                sourcePage={item.href}
                seller={item.seller ? {
                    email: item.seller.email,
                    phone: item.seller.phone,
                    whatsapp: item.seller.whatsapp,
                } : null}
            />
            {financingLink}
        </>
    );

    return (
        <div className="container-app py-8">
            <JsonLd data={buildPropertyJsonLd(item)} />
            <PublicBreadcrumbs
                className="mb-6 flex items-center gap-1.5 text-sm"
                items={[
                    { label: 'Inicio', href: '/' },
                    { label: item.sectionLabel ?? 'Propiedad', href: sectionHref(item.section) },
                    { label: item.title ?? 'Detalle' },
                ]}
            />

            <div className="public-listing-detail-layout">
                <div className="public-listing-detail-layout__main">
                    <PublicListingDetailGallery
                        listingId={item.id}
                        title={item.title}
                        images={item.images}
                        videoUrl={item.videoUrl}
                        shareText={`Mira esta propiedad en SimplePropiedades: ${item.title}`}
                    />

                    <PublicListingDetailHeader
                        title={item.title}
                        location={item.location}
                        badgeLabel={item.sectionLabel}
                        badgeTone={sectionBadgeTone(item.section)}
                        highlightTags={propertyHighlightTags(item.summary)}
                    />

                    <PublicListingDetailSpecGrid>
                        <PublicListingDetailSpecItem
                            icon={<IconBed size={20} />}
                            label="Dormitorios"
                            value={findSummaryValue(item.summary, [/^\d+\s*D$/i, /dorm/i, /habitaci/i])}
                        />
                        <PublicListingDetailSpecItem
                            icon={<IconBath size={20} />}
                            label="Baños"
                            value={findSummaryValue(item.summary, [/^\d+\s*B$/i, /baño/i, /bano/i])}
                        />
                        <PublicListingDetailSpecItem
                            icon={<IconRuler size={20} />}
                            label={item.summary.some((entry) => /^\d+\s*E$/i.test(entry) || /estacionamiento/i.test(entry))
                                && !item.summary.some((entry) => /m²|m2|metros/i.test(entry))
                                ? 'Estacionamientos'
                                : 'Superficie'}
                            value={
                                findSummaryValue(item.summary, [/m²/i, /m2/i, /metros/i]) !== 'Por definir'
                                    ? findSummaryValue(item.summary, [/m²/i, /m2/i, /metros/i])
                                    : findSummaryValue(item.summary, [/^\d+\s*E$/i, /estacionamiento/i])
                            }
                        />
                        <PublicListingDetailSpecItem
                            icon={<IconBuilding size={20} />}
                            label={item.summary.some((entry) => /^\d+\s*Bo$/i.test(entry) || /bodega/i.test(entry))
                                && !item.summary.some((entry) => /casa|depto|departamento|oficina|local|terreno/i.test(entry))
                                ? 'Bodegas'
                                : 'Tipo'}
                            value={
                                findSummaryValue(item.summary, [/casa|depto|departamento|oficina|local|terreno/i]) !== 'Por definir'
                                    ? findSummaryValue(item.summary, [/casa|depto|departamento|oficina|local|terreno/i])
                                    : findSummaryValue(item.summary, [/^\d+\s*Bo$/i, /bodega/i])
                            }
                        />
                    </PublicListingDetailSpecGrid>

                    {item.summary.length > 0 ? (
                        <CollapsibleSection title="Resumen" defaultExpanded={true}>
                            <div className="flex flex-wrap gap-2">
                                {item.summary.map((entry) => (
                                    <span
                                        key={entry}
                                        className="rounded-full px-3 py-1 text-xs bg-(--bg-muted) text-(--fg-secondary)"
                                    >
                                        {expandCompactPropertyTag(entry)}
                                    </span>
                                ))}
                            </div>
                        </CollapsibleSection>
                    ) : null}

                    <CollapsibleSection title="Descripción" defaultExpanded={false}>
                        <p className="text-sm leading-relaxed whitespace-pre-wrap md:text-base text-(--fg-secondary)">
                            {item.description || 'Esta publicación no incluye descripción adicional.'}
                        </p>
                    </CollapsibleSection>

                    {item.seller?.username ? (
                        <CollapsibleSection title="Más publicaciones del vendedor" defaultExpanded={false}>
                            <SellerProductsCrossSell
                                sellerUsername={item.seller.username}
                                sellerName={item.seller.name}
                                profileHref={item.seller.profileHref}
                            />
                        </CollapsibleSection>
                    ) : null}
                </div>

                <aside className="public-listing-detail-layout__aside">
                    <PublicListingDetailPriceCard
                        price={item.price}
                        priceOriginal={item.priceOriginal}
                        discountPercent={item.discountPercent}
                        publishedAgo={item.publishedAgo}
                        views={item.views}
                        children={item.section === 'project' ? (
                            <p className="mt-4 rounded-xl border p-3 text-sm leading-relaxed prop-section-border text-(--fg-secondary)">
                                {item.availabilityStatus === 'confirmed'
                                    ? `Disponibilidad confirmada${formatAvailabilityDate(item.availabilityVerifiedAt) ? ` el ${formatAvailabilityDate(item.availabilityVerifiedAt)}` : ''}. Consulta las unidades vigentes antes de avanzar.`
                                    : 'Disponibilidad por confirmar con la inmobiliaria. Escríbenos y verificaremos las unidades vigentes.'}
                            </p>
                        ) : undefined}
                    />
                    {sellerBlock}
                </aside>
            </div>
        </div>
    );
}
