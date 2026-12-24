'use client';

import { useAuth } from '@simple/auth';
import { JsonLd } from '@simple/ui/content';
import { PublicListingDetailPage, splitListingFact, useSavedListing } from '@simple/ui/listings';
import { SellerProductsCrossSell } from '@/components/listings/seller-products-cross-sell';
import { buildSimuladorHipotecarioHrefFromListing } from '@/lib/hipotecario/listing-href';
import { VALOR_UF_REFERENCIAL } from '@/lib/hipotecario/tasas-referenciales';
import { type PublicListing } from '@/lib/public-listings';
import { buildPropertyJsonLd } from '@/lib/schema';

const SECTION_HREF: Record<PublicListing['section'], string> = {
    sale: '/ventas',
    rent: '/arriendos',
    project: '/proyectos',
};

/** «3D» se guarda corto; en la ficha se lee completo. */
const COMPACT_TAGS: Array<[RegExp, string, string]> = [
    [/^(\d+)\s*D$/i, 'dormitorio', 'dormitorios'],
    [/^(\d+)\s*B$/i, 'baño', 'baños'],
    [/^(\d+)\s*E$/i, 'estacionamiento', 'estacionamientos'],
    [/^(\d+)\s*Bo$/i, 'bodega', 'bodegas'],
];

function expandTag(entry: string): string {
    for (const [pattern, one, many] of COMPACT_TAGS) {
        const match = entry.trim().match(pattern);
        if (match) return `${match[1]} ${match[1] === '1' ? one : many}`;
    }
    return entry;
}

const FACT_PATTERNS = [/dorm|habitaci/i, /ba[ñn]o/i, /m²|m2|metros/i];
const PROPERTY_TYPE = /^(casa|depto|departamento|oficina|local|terreno|parcela|bodega\b)/i;

function formatAvailabilityDate(value?: string | null) {
    const match = value?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return match ? `${match[3]}/${match[2]}/${match[1]}` : null;
}

function availabilityNotice(item: PublicListing): string | undefined {
    if (item.section !== 'project') return undefined;
    if (item.availabilityStatus !== 'confirmed') return 'Disponibilidad por confirmar. Escríbenos y revisamos qué unidades quedan.';
    const date = formatAvailabilityDate(item.availabilityVerifiedAt);
    return `Disponibilidad confirmada${date ? ` el ${date}` : ''}. Consulta qué unidades quedan antes de avanzar.`;
}

export default function PropertyDetailClient({ item, valorUF = VALOR_UF_REFERENCIAL }: { item: PublicListing; valorUF?: number }) {
    const { user, requireAuth, openAuth } = useAuth();
    const { saved, toggle } = useSavedListing({
        id: item.id,
        href: item.href,
        title: item.title,
        price: item.price,
        images: item.images,
        location: item.location,
        meta: item.summary,
        section: item.section,
    }, requireAuth);

    const tags = item.summary.map(expandTag);
    const factTags = FACT_PATTERNS.map((pattern) => tags.find((tag) => pattern.test(tag))).filter((tag) => tag !== undefined);
    const details = tags.filter((tag) => !factTags.includes(tag)).map((tag) => {
        if (PROPERTY_TYPE.test(tag)) return { label: 'Tipo', value: tag };
        const amount = splitListingFact(tag, 'Característica');
        return { label: amount.label.charAt(0).toUpperCase() + amount.label.slice(1), value: amount.value };
    });

    return (
        <>
            <JsonLd data={buildPropertyJsonLd(item)} />
            <PublicListingDetailPage
                accent="propiedades"
                item={item}
                sectionHref={SECTION_HREF[item.section]}
                priceLabel={item.section === 'rent' ? 'Arriendo' : 'Precio'}
                facts={factTags.map((tag) => splitListingFact(tag, 'superficie'))}
                details={details}
                notice={availabilityNotice(item)}
                tool={item.section === 'rent' ? null : {
                    href: buildSimuladorHipotecarioHrefFromListing(item, valorUF),
                    label: 'Simula tu crédito hipotecario',
                    detail: 'Valores referenciales, sujetos a evaluación',
                }}
                saved={saved}
                onToggleSaved={() => void toggle()}
                user={user}
                onLogin={() => openAuth('login')}
            >
                {item.seller?.username ? (
                    <SellerProductsCrossSell
                        sellerUsername={item.seller.username}
                        sellerName={item.seller.name}
                        profileHref={item.seller.profileHref}
                    />
                ) : null}
            </PublicListingDetailPage>
        </>
    );
}
