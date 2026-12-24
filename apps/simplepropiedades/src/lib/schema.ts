import { parseListingPrice } from '@simple/utils';
import type { PublicListing } from './public-listings';

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'https://simplepropiedades.app';

// ─── Property JSON-LD ────────────────────────────────────────────────────────

export function buildPropertyJsonLd(item: PublicListing): object {
    const offer = parseListingPrice(item.price);
    const pageUrl = `${APP_URL}${item.href}`;
    const sectionPath = item.section === 'rent' ? '/arriendos' : item.section === 'project' ? '/proyectos' : '/ventas';
    const sectionLabel = item.sectionLabel;

    const listing: Record<string, unknown> = {
        '@type': 'RealEstateListing',
        name: item.title,
        url: pageUrl,
    };

    if (item.description) listing.description = item.description;
    if (item.images.length > 0) listing.image = item.images;
    if (item.location) {
        listing.address = {
            '@type': 'PostalAddress',
            addressLocality: item.location,
            addressCountry: 'CL',
        };
    }

    if (offer) {
        listing.offers = {
            '@type': 'Offer',
            price: offer.price,
            priceCurrency: offer.currency,
            ...(item.section !== 'project' || item.availabilityStatus === 'confirmed'
                ? { availability: 'https://schema.org/InStock' }
                : {}),
            url: pageUrl,
            ...(item.seller ? {
                seller: {
                    '@type': 'Person',
                    name: item.seller.name,
                },
            } : {}),
        };
    }

    const breadcrumb = {
        '@type': 'BreadcrumbList',
        itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Inicio', item: APP_URL },
            { '@type': 'ListItem', position: 2, name: sectionLabel, item: `${APP_URL}${sectionPath}` },
            { '@type': 'ListItem', position: 3, name: item.title },
        ],
    };

    return {
        '@context': 'https://schema.org',
        '@graph': [listing, breadcrumb],
    };
}
