import type { PublicMenu } from './public-menu';
import type { RestoCatalog, RestoLocation } from './resto-api';

/** La carta del local con la forma del menú del cliente, para usar el mismo carrito y la misma ficha. */
export function toStaffMenu(location: RestoLocation, catalog: RestoCatalog): PublicMenu {
    const products = catalog.products
        .filter((product) => product.status === 'published' && product.price)
        .sort((a, b) => a.position - b.position)
        .map((product) => ({
            categoryId: product.categoryId,
            id: product.id,
            name: product.name,
            description: product.description,
            imageUrl: product.imageUrl,
            price: { ...product.price!, amountMinor: product.promo?.amountMinor ?? product.price!.amountMinor, regularMinor: product.promo ? product.price!.amountMinor : null },
            promo: product.promo?.name ?? null,
            left: product.remaining,
            available: product.available,
            allergens: product.allergens,
            diets: product.diets,
            translations: {},
            goesWith: [],
            modifierGroups: product.modifierGroups,
        }));
    const known = new Set(catalog.categories.map((category) => category.id));
    const sections = [
        ...[...catalog.categories].sort((a, b) => a.position - b.position)
            .map((category) => ({ id: category.id as string | null, name: category.name, translations: {}, products: products.filter((product) => product.categoryId === category.id) })),
        { id: null, name: 'Otros', translations: {}, products: products.filter((product) => !product.categoryId || !known.has(product.categoryId)) },
    ];
    return {
        location: {
            slug: location.slug,
            name: location.name,
            businessName: location.name,
            businessType: location.businessType,
            addressLine: location.addressLine,
            phone: location.phone,
            currency: location.currency,
            timezone: location.timezone,
            pricesIncludeTax: location.settings.pricesIncludeTax,
            delivery: false,
            pickup: false,
            booking: false,
            coupons: false,
            languages: [],
            hours: null,
        },
        categories: sections.filter((section) => section.products.length > 0),
    };
}
