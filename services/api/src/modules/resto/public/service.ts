import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { accounts } from '../../../db/schema.js';
import {
    restoCategories,
    restoCoupons,
    restoLocations,
    restoOffers,
    restoProductAvailability,
    restoProducts,
} from '../../../db/schema/resto.js';
import { DomainError } from '../../platform/domain/errors.js';
import { loadModifierGroups, type ModifierGroupDto } from '../catalog/service.js';
import { activePriceRules, effectivePrice } from '../catalog/price-rules.js';
import { scheduleActive } from '../shared/schedule.js';
import { acceptsPickup } from '../guest/pickup.js';
import { frequentlyTogether } from '../guest/suggestions.js';
import { pickLanguages, type CategoryTranslations, type MenuLanguage, type ProductTranslations } from '../shared/diet.js';
import { resolveDeliverySetup } from '../delivery/store.js';
import { customersEnabled } from '../customers/benefits.js';
import { bookingEnabled, waitlistEnabled } from '../customers/reservations.js';
import { isRestoFeatureEnabled, parseLocationSettings } from '../shared/flags.js';
import { openingStatus, type OpeningPeriod, type OpeningStatus } from '../shared/hours.js';

export type PublicMenuProductDto = {
    id: string;
    name: string;
    description: string | null;
    imageUrl: string | null;
    /** `regularMinor`: precio de siempre, si ahora rige una promoción. */
    price: { amountMinor: number; currency: string; regularMinor: number | null };
    promo: string | null;
    /** Últimas porciones; null si quedan más o no se cuentan. */
    left: number | null;
    /** false = agotado hoy: se muestra, pero no se puede pedir. */
    available: boolean;
    /** null = el local no lo informa: no se puede asumir que no contiene. */
    allergens: string[] | null;
    diets: string[];
    translations: ProductTranslations;
    /** Productos que suelen pedirse junto a este. */
    goesWith: string[];
    modifierGroups: ModifierGroupDto[];
};

export type PublicMenuDto = {
    location: {
        slug: string;
        name: string;
        businessName: string;
        businessType: string;
        addressLine: string | null;
        phone: string | null;
        currency: string;
        timezone: string;
        pricesIncludeTax: boolean;
        /** Acepta pedidos con despacho desde su menú público. */
        delivery: boolean;
        /** Recibe pedidos para retirar desde su menú público. */
        pickup: boolean;
        /** Recibe reservas o lista de espera en línea. */
        booking: boolean;
        /** Tiene algún cupón activo: se muestra el campo para escribirlo. */
        coupons: boolean;
        languages: MenuLanguage[];
        /** null = el local no publicó su horario. */
        hours: (OpeningStatus & { periods: OpeningPeriod[] }) | null;
    };
    categories: Array<{ id: string | null; name: string; translations: CategoryTranslations; products: PublicMenuProductDto[] }>;
};

/**
 * Menú público de un local (sin sesión). Solo existe si el flag `public_menu`
 * está activo Y el dueño lo publicó en Ajustes; si no, responde 404 igual que
 * un slug inexistente, para no revelar locales privados.
 * Muestra productos publicados con precio en ese local; los agotados van marcados.
 */
export async function getPublicMenu(db: any, slug: string): Promise<PublicMenuDto> {
    const notFound = () => new DomainError('not_found', 'No encontramos este menú.');
    const [location] = await db.select().from(restoLocations)
        .where(and(sql`lower(${restoLocations.slug}) = lower(${slug})`, eq(restoLocations.status, 'active')))
        .limit(1);
    if (!location) throw notFound();
    const settings = parseLocationSettings(location.settings);
    if (!settings.publicMenu || !isRestoFeatureEnabled(settings, 'public_menu') || !isRestoFeatureEnabled(settings, 'catalog')) {
        throw notFound();
    }

    const menu = await buildLocationMenu(db, location);
    return { ...menu, location: { ...menu.location, booking: bookingEnabled(settings, location) || waitlistEnabled(settings, location), delivery: Boolean(await resolveDeliverySetup(db, location)), pickup: acceptsPickup(settings, location.timezone) } };
}

type LocationRow = typeof restoLocations.$inferSelect;

const LAST_PORTIONS = 5;

/** Carta visible de un local: productos publicados con precio en él, por categoría. */
export async function buildLocationMenu(db: any, location: LocationRow): Promise<PublicMenuDto> {
    const [coupon] = customersEnabled(location) ? await db.select({ id: restoCoupons.id }).from(restoCoupons).where(and(eq(restoCoupons.locationId, location.id), eq(restoCoupons.active, true))).limit(1) : [];
    const settings = parseLocationSettings(location.settings);
    const [business] = await db.select({ name: accounts.name }).from(accounts).where(eq(accounts.id, location.accountId)).limit(1);

    const rows = await db.select({
        product: restoProducts,
        amountMinor: restoOffers.amountMinor,
        currency: restoOffers.currency,
        available: restoProductAvailability.available,
        remaining: restoProductAvailability.remaining,
    })
        .from(restoProducts)
        .innerJoin(restoOffers, and(eq(restoOffers.productId, restoProducts.id), eq(restoOffers.locationId, location.id)))
        .leftJoin(restoProductAvailability, and(
            eq(restoProductAvailability.productId, restoProducts.id),
            eq(restoProductAvailability.locationId, location.id),
        ))
        .where(and(eq(restoProducts.accountId, location.accountId), eq(restoProducts.status, 'published')))
        .orderBy(asc(restoProducts.position), asc(restoProducts.createdAt));

    const categoryIds = [...new Set(rows.map((row: any) => row.product.categoryId).filter(Boolean))] as string[];
    const categories = categoryIds.length === 0 ? [] : await db.select().from(restoCategories)
        .where(and(inArray(restoCategories.id, categoryIds), eq(restoCategories.status, 'active')))
        .orderBy(asc(restoCategories.position), asc(restoCategories.createdAt));
    const now = new Date();
    const modifiers = await loadModifierGroups(db, rows.map((row: any) => row.product.id), location.id);
    const rules = await activePriceRules(db, location, now);
    const offHours = new Set(categories.filter((category: any) => !scheduleActive(category.schedule, location.timezone, now)).map((category: any) => category.id));

    const visible = new Set(rows.filter((row: any) => !offHours.has(row.product.categoryId)).map((row: any) => row.product.id));
    const together = await frequentlyTogether(db, location.id);
    const byCategory = new Map<string | null, PublicMenuProductDto[]>();
    const activeCategoryIds = new Set(categories.map((category: any) => category.id));
    for (const row of rows) {
        if (offHours.has(row.product.categoryId)) continue;
        const price = effectivePrice(rules, { id: row.product.id, categoryId: row.product.categoryId, amountMinor: row.amountMinor });
        const key = row.product.categoryId && activeCategoryIds.has(row.product.categoryId) ? row.product.categoryId : null;
        const list = byCategory.get(key) ?? [];
        list.push({
            id: row.product.id,
            name: row.product.name,
            description: row.product.description,
            imageUrl: row.product.imageUrl,
            price: { amountMinor: price.amountMinor, currency: row.currency, regularMinor: price.regularMinor },
            promo: price.promo,
            left: row.remaining !== null && row.remaining <= LAST_PORTIONS ? row.remaining : null,
            available: row.available ?? true,
            allergens: row.product.allergens,
            diets: row.product.diets,
            translations: pickLanguages(row.product.translations as ProductTranslations, settings.menuLanguages),
            goesWith: (together.get(row.product.id) ?? []).filter((id) => visible.has(id)),
            modifierGroups: modifiers.get(row.product.id) ?? [],
        });
        byCategory.set(key, list);
    }

    const sections: PublicMenuDto['categories'] = categories
        .filter((category: any) => byCategory.has(category.id))
        .map((category: any) => ({ id: category.id, name: category.name, translations: pickLanguages(category.translations as CategoryTranslations, settings.menuLanguages), products: byCategory.get(category.id)! }));
    const uncategorized = byCategory.get(null);
    if (uncategorized?.length) sections.push({ id: null, name: 'Otros', translations: pickLanguages({ en: 'More', pt: 'Outros' }, settings.menuLanguages), products: uncategorized });

    return {
        location: {
            slug: location.slug,
            name: location.name,
            businessName: business?.name ?? location.name,
            businessType: location.businessType,
            addressLine: location.addressLine,
            phone: location.phone,
            currency: location.currency,
            timezone: location.timezone,
            pricesIncludeTax: settings.pricesIncludeTax,
            delivery: false,
            pickup: false,
            booking: false,
            coupons: Boolean(coupon),
            languages: settings.menuLanguages,
            hours: settings.openingHours && { ...openingStatus(settings.openingHours, location.timezone), periods: settings.openingHours },
        },
        categories: sections,
    };
}
