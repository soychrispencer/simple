'use client';

import { useAuth } from '@simple/auth';
import { JsonLd } from '@simple/ui/content';
import { PublicListingDetailPage, splitListingFact, useSavedListing } from '@simple/ui/listings';
import { isVehicleConditionValue } from '@simple/utils';
import { SellerProductsCrossSell } from '@/components/listings/seller-products-cross-sell';
import { buildSimuladorCreditoHrefFromListing } from '@/lib/financiamiento/listing-href';
import { type PublicListing } from '@/lib/public-listings';
import { buildVehicleJsonLd } from '@/lib/schema';

const SECTION_HREF: Record<PublicListing['section'], string> = {
    sale: '/ventas?section=sale',
    rent: '/arriendos',
    auction: '/subastas',
};

const PRICE_LABEL: Record<PublicListing['section'], string> = { sale: 'Precio', rent: 'Arriendo', auction: 'Oferta actual' };

const YEAR = /^\d{4}$/;
const KILOMETERS = /\d\s*km$/i;
const TRANSMISSION = /manual|autom[aá]tic|cvt|secuencial|dct|dsg|tiptronic/i;
const BODY = /^(hatchback|sed[aá]n|suv|city car|camioneta|pick|coup[eé]|convertible|station|van|minivan|furg[oó]n)/i;
const FUEL = /^(bencina|di[eé]sel|el[eé]ctrico|h[ií]brido|gas)/i;

function resolveCondition(item: PublicListing): string | undefined {
    return item.condition?.trim() || item.summary.find((entry) => isVehicleConditionValue(entry));
}

export default function VehicleDetailClient({ item }: { item: PublicListing }) {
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

    const year = item.year || item.summary.find((entry) => YEAR.test(entry));
    const kilometers = item.summary.find((entry) => KILOMETERS.test(entry));
    const transmission = item.summary.find((entry) => TRANSMISSION.test(entry));
    const fuel = item.summary.find((entry) => FUEL.test(entry));
    const condition = resolveCondition(item);
    const body = item.summary.find((entry) => BODY.test(entry));
    const others = item.summary.filter((entry) => ![year, kilometers, transmission, fuel, condition, body].includes(entry));

    const facts = [
        year ? { value: String(year), label: 'año' } : null,
        kilometers ? splitListingFact(kilometers, 'kilómetros') : null,
        transmission ? { value: transmission, label: 'transmisión' } : null,
    ].filter((fact) => fact !== null);

    const details = [
        condition ? { label: 'Condición', value: condition } : null,
        fuel ? { label: 'Combustible', value: fuel } : null,
        body ? { label: 'Carrocería', value: body } : null,
        others.length > 0 ? { label: 'Además', value: others.join(', ') } : null,
    ].filter((detail) => detail !== null);

    return (
        <>
            <JsonLd data={buildVehicleJsonLd(item)} />
            <PublicListingDetailPage
                accent="autos"
                item={item}
                sectionHref={SECTION_HREF[item.section]}
                priceLabel={PRICE_LABEL[item.section]}
                facts={facts}
                details={details}
                tool={item.section === 'sale' ? {
                    href: buildSimuladorCreditoHrefFromListing(item),
                    label: 'Simula tu crédito',
                    detail: 'Valores referenciales, sujetos a evaluación',
                } : null}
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
