import { and, asc, eq, inArray, ne, sql } from 'drizzle-orm';
import {
    restoCategories,
    restoModifierGroups,
    restoModifierOptions,
    restoOffers,
    restoProductAvailability,
    restoProducts,
    type RestoSchedule,
} from '../../../db/schema/resto.js';
import { isOwnedStorageUrl } from '../../listings/media-delivery.js';
import { DomainError } from '../../platform/domain/errors.js';
import { buildEvent, type CommandContext, type DomainEventEnvelope } from '../../platform/domain/events.js';
import { stableStringify } from '../../platform/domain/idempotency.js';
import { writeOutbox } from '../../platform/domain/outbox.js';
import type { CategoryTranslations, ProductTranslations } from '../shared/diet.js';
import { isRestoFeatureEnabled, parseLocationSettings } from '../shared/flags.js';
import {
    loadLocationForActor,
    requirePermission,
    type RestoActor,
    type RestoLocationRow,
} from '../tenant/service.js';
import {
    availabilityChangedV1,
    categoryArchivedV1,
    categoryCreatedV1,
    categoryUpdatedV1,
    offerChangedV1,
    productArchivedV1,
    productCreatedV1,
    productModifiersChangedV1,
    productPublishedV1,
    productUnpublishedV1,
    productUpdatedV1,
} from './events.js';
import { activePriceRules, effectivePrice, type PriceRule } from './price-rules.js';
import { listStations, type StationDto } from './stations.js';
import type {
    CreateCategoryInput,
    CreateProductInput,
    SetAvailabilityInput,
    SetModifiersInput,
    SetOfferInput,
    UpdateCategoryInput,
    UpdateProductInput,
    VersionOnlyInput,
} from './schemas.js';

type CategoryRow = typeof restoCategories.$inferSelect;
type ProductRow = typeof restoProducts.$inferSelect;
type CommandOutput<T> = { value: T; events: DomainEventEnvelope[] };

export type CategoryDto = { id: string; name: string; position: number; version: number; translations: CategoryTranslations; stationId: string | null; schedule: RestoSchedule | null };

/** `productId`: la opción es otro producto (combo); `available` false = ese producto está agotado. */
export type ModifierOptionDto = { id: string; name: string; priceDeltaMinor: number; productId?: string | null; available?: boolean };
export type ModifierGroupDto = { id: string; name: string; minSelect: number; maxSelect: number; options: ModifierOptionDto[] };

export type ProductDto = {
    id: string;
    categoryId: string | null;
    name: string;
    description: string | null;
    imageUrl: string | null;
    /** null = sin informar. */
    allergens: string[] | null;
    diets: string[];
    translations: ProductTranslations;
    /** Extras y opciones; el delta de precio usa la moneda del local. */
    modifierGroups: ModifierGroupDto[];
    status: 'draft' | 'published' | 'archived';
    position: number;
    version: number;
    /** Precio en este local; null si aún no tiene. */
    price: { amountMinor: number; currency: string } | null;
    /** Precio por horario que rige ahora. */
    promo: { amountMinor: number; name: string } | null;
    /** Porciones que quedan; null = sin contar. */
    remaining: number | null;
    /** Disponible para vender hoy en este local (false = agotado). */
    available: boolean;
    /** Publicado, con precio y disponible en este local. */
    sellable: boolean;
};

export type LocationCatalogDto = { locationId: string; currency: string; stations: StationDto[]; categories: CategoryDto[]; products: ProductDto[] };

// ── Helpers ───────────────────────────────────────────────────────────────────

function isUniqueViolation(error: unknown): boolean {
    const candidate = error as { code?: string; cause?: { code?: string } };
    return candidate?.code === '23505' || candidate?.cause?.code === '23505';
}

/** Carga el local del actor y exige que el módulo Carta esté activo en él. */
export async function loadCatalogLocation(dbOrTx: any, actor: RestoActor, locationId: string): Promise<RestoLocationRow> {
    const location = await loadLocationForActor(dbOrTx, actor, locationId);
    if (!isRestoFeatureEnabled(parseLocationSettings(location.settings), 'catalog')) {
        throw new DomainError('feature_disabled', 'La carta aún no está disponible para este local.');
    }
    return location;
}

function toCategoryDto(row: CategoryRow): CategoryDto {
    return { id: row.id, name: row.name, position: row.position, version: row.version, translations: row.translations as CategoryTranslations, stationId: row.stationId, schedule: row.schedule };
}

export function toProductDto(
    row: ProductRow,
    offer: { amountMinor: number; currency: string } | null,
    stock: { available: boolean; remaining: number | null },
    modifierGroups: ModifierGroupDto[] = [],
    rules: PriceRule[] = [],
): ProductDto {
    const { available, remaining } = stock;
    const now = offer && effectivePrice(rules, { id: row.id, categoryId: row.categoryId, amountMinor: offer.amountMinor });
    const status = row.status as ProductDto['status'];
    return {
        id: row.id,
        categoryId: row.categoryId,
        name: row.name,
        description: row.description,
        imageUrl: row.imageUrl,
        allergens: row.allergens,
        diets: row.diets,
        translations: row.translations as ProductTranslations,
        modifierGroups,
        status,
        position: row.position,
        version: row.version,
        price: offer,
        promo: now?.promo ? { amountMinor: now.amountMinor, name: now.promo } : null,
        remaining,
        available,
        sellable: status === 'published' && offer !== null && available,
    };
}

/** Grupos de modificadores de varios productos, ordenados por posición. Con `locationId` dice si el producto de cada opción está disponible ahí. */
export async function loadModifierGroups(dbOrTx: any, productIds: string[], locationId?: string): Promise<Map<string, ModifierGroupDto[]>> {
    const result = new Map<string, ModifierGroupDto[]>();
    if (productIds.length === 0) return result;
    const groups = await dbOrTx.select().from(restoModifierGroups)
        .where(inArray(restoModifierGroups.productId, productIds))
        .orderBy(asc(restoModifierGroups.position));
    if (groups.length === 0) return result;
    const options = await dbOrTx.select().from(restoModifierOptions)
        .where(inArray(restoModifierOptions.groupId, groups.map((group: any) => group.id)))
        .orderBy(asc(restoModifierOptions.position));
    const linked = [...new Set(options.map((option: any) => option.productId).filter(Boolean))] as string[];
    const usable = new Set<string>(linked.length === 0 ? [] : (await dbOrTx.select({ id: restoProducts.id, available: restoProductAvailability.available }).from(restoProducts)
        .leftJoin(restoProductAvailability, and(eq(restoProductAvailability.productId, restoProducts.id), locationId ? eq(restoProductAvailability.locationId, locationId) : sql`false`))
        .where(and(inArray(restoProducts.id, linked), ne(restoProducts.status, 'archived')))).filter((row: any) => row.available !== false).map((row: any) => row.id));
    const optionsByGroup = new Map<string, ModifierOptionDto[]>();
    for (const option of options) {
        const list = optionsByGroup.get(option.groupId) ?? [];
        list.push({
            id: option.id, name: option.name, priceDeltaMinor: option.priceDeltaMinor,
            ...(option.productId ? { productId: option.productId, available: usable.has(option.productId) } : {}),
        });
        optionsByGroup.set(option.groupId, list);
    }
    for (const group of groups) {
        const list = result.get(group.productId) ?? [];
        list.push({
            id: group.id,
            name: group.name,
            minSelect: group.minSelect,
            maxSelect: group.maxSelect,
            options: optionsByGroup.get(group.id) ?? [],
        });
        result.set(group.productId, list);
    }
    return result;
}

/** Solo aceptamos fotos subidas a nuestro storage (`/api/media/upload`). */
function assertOwnedImage(url: string | null | undefined): void {
    if (!url) return;
    if (!isOwnedStorageUrl(url)) {
        throw new DomainError('validation', 'Sube la foto desde SimpleResto.', { fieldErrors: { imageUrl: 'La foto debe subirse desde SimpleResto.' } });
    }
}

async function loadProductForUpdate(tx: any, actor: RestoActor, productId: string): Promise<ProductRow> {
    const [row] = await tx.select().from(restoProducts)
        .where(and(eq(restoProducts.id, productId), eq(restoProducts.accountId, actor.businessId)))
        .limit(1)
        .for('update');
    if (!row || row.status === 'archived') throw new DomainError('not_found', 'No encontramos ese producto.');
    return row;
}

async function loadCategoryForUpdate(tx: any, actor: RestoActor, categoryId: string): Promise<CategoryRow> {
    const [row] = await tx.select().from(restoCategories)
        .where(and(eq(restoCategories.id, categoryId), eq(restoCategories.accountId, actor.businessId)))
        .limit(1)
        .for('update');
    if (!row || row.status !== 'active') throw new DomainError('not_found', 'No encontramos esa categoría.');
    return row;
}

async function assertCategoryUsable(tx: any, actor: RestoActor, categoryId: string | null | undefined): Promise<void> {
    if (!categoryId) return;
    const [row] = await tx.select({ id: restoCategories.id }).from(restoCategories)
        .where(and(
            eq(restoCategories.id, categoryId),
            eq(restoCategories.accountId, actor.businessId),
            eq(restoCategories.status, 'active'),
        ))
        .limit(1);
    if (!row) throw new DomainError('validation', 'La categoría elegida no existe.', { fieldErrors: { categoryId: 'Elige una categoría válida.' } });
}

const NO_STOCK_LIMIT = { available: true, remaining: null };

async function productView(dbOrTx: any, row: ProductRow, location: RestoLocationRow): Promise<ProductDto> {
    const [offer] = await dbOrTx.select({ amountMinor: restoOffers.amountMinor, currency: restoOffers.currency })
        .from(restoOffers)
        .where(and(eq(restoOffers.productId, row.id), eq(restoOffers.locationId, location.id)))
        .limit(1);
    const [availability] = await dbOrTx.select({ available: restoProductAvailability.available, remaining: restoProductAvailability.remaining })
        .from(restoProductAvailability)
        .where(and(eq(restoProductAvailability.productId, row.id), eq(restoProductAvailability.locationId, location.id)))
        .limit(1);
    const modifiers = await loadModifierGroups(dbOrTx, [row.id], location.id);
    return toProductDto(row, offer ?? null, availability ?? NO_STOCK_LIMIT, modifiers.get(row.id) ?? [], await activePriceRules(dbOrTx, location));
}

function assertProductVersion(row: ProductRow, expectedVersion: number, current: () => Promise<ProductDto>) {
    if (row.version === expectedVersion) return Promise.resolve();
    return current().then((product) => {
        throw new DomainError('version_conflict', 'El producto cambió mientras editabas. Revisa los datos actualizados.', { product });
    });
}

function assertCategoryVersion(row: CategoryRow, expectedVersion: number): void {
    if (row.version !== expectedVersion) {
        throw new DomainError('version_conflict', 'La categoría cambió mientras editabas.', { category: toCategoryDto(row) });
    }
}

// ── Lecturas ──────────────────────────────────────────────────────────────────

/** Carta vista desde un local: categorías activas y productos no archivados con su precio y disponibilidad ahí. */
export async function getLocationCatalog(db: any, actor: RestoActor, location: RestoLocationRow): Promise<LocationCatalogDto> {
    const categories: CategoryRow[] = await db.select().from(restoCategories)
        .where(and(eq(restoCategories.accountId, actor.businessId), eq(restoCategories.status, 'active')))
        .orderBy(asc(restoCategories.position), asc(restoCategories.createdAt));
    const products: ProductRow[] = await db.select().from(restoProducts)
        .where(and(eq(restoProducts.accountId, actor.businessId), ne(restoProducts.status, 'archived')))
        .orderBy(asc(restoProducts.position), asc(restoProducts.createdAt));

    const ids = products.map((product) => product.id);
    const offers = ids.length === 0 ? [] : await db.select().from(restoOffers)
        .where(and(eq(restoOffers.locationId, location.id), inArray(restoOffers.productId, ids)));
    const availability = ids.length === 0 ? [] : await db.select().from(restoProductAvailability)
        .where(and(eq(restoProductAvailability.locationId, location.id), inArray(restoProductAvailability.productId, ids)));

    const offerByProduct = new Map<string, { amountMinor: number; currency: string }>(
        offers.map((offer: any) => [offer.productId, { amountMinor: offer.amountMinor, currency: offer.currency }]),
    );
    const stockByProduct = new Map<string, { available: boolean; remaining: number | null }>(availability.map((row: any) => [row.productId, row]));
    const modifiersByProduct = await loadModifierGroups(db, ids, location.id);
    const rules = await activePriceRules(db, location);

    return {
        locationId: location.id,
        currency: location.currency,
        stations: await listStations(db, actor.businessId),
        categories: categories.map(toCategoryDto),
        products: products.map((product) => toProductDto(
            product,
            offerByProduct.get(product.id) ?? null,
            stockByProduct.get(product.id) ?? NO_STOCK_LIMIT,
            modifiersByProduct.get(product.id) ?? [],
            rules,
        )),
    };
}

// ── Commands: categorías ──────────────────────────────────────────────────────

export async function createCategoryCommand(
    tx: any,
    actor: RestoActor,
    context: CommandContext,
    location: RestoLocationRow,
    input: CreateCategoryInput,
): Promise<CommandOutput<CategoryDto>> {
    requirePermission(actor, 'catalog:write');
    const [{ next }] = await tx.select({ next: sql<number>`coalesce(max(${restoCategories.position}) + 1, 0)::int` })
        .from(restoCategories)
        .where(and(eq(restoCategories.accountId, actor.businessId), eq(restoCategories.status, 'active')));

    let row: CategoryRow;
    try {
        [row] = await tx.insert(restoCategories).values({ accountId: actor.businessId, name: input.name, position: next }).returning();
    } catch (error) {
        if (isUniqueViolation(error)) throw new DomainError('conflict', 'Ya tienes una categoría con ese nombre.', { fieldErrors: { name: 'Ese nombre ya existe.' } });
        throw error;
    }
    const event = buildEvent(categoryCreatedV1, { ...context, locationId: location.id }, {
        aggregateId: row.id,
        payload: { name: row.name, position: row.position },
    });
    await writeOutbox(tx, [event]);
    return { value: toCategoryDto(row), events: [event] };
}

export async function updateCategoryCommand(
    tx: any,
    actor: RestoActor,
    context: CommandContext,
    location: RestoLocationRow,
    categoryId: string,
    input: UpdateCategoryInput,
): Promise<CommandOutput<CategoryDto>> {
    requirePermission(actor, 'catalog:write');
    const row = await loadCategoryForUpdate(tx, actor, categoryId);
    assertCategoryVersion(row, input.expectedVersion);

    const changes: Record<string, { from: unknown; to: unknown }> = {};
    const patch: Partial<CategoryRow> = {};
    if (input.name !== undefined && input.name !== row.name) {
        changes.name = { from: row.name, to: input.name };
        patch.name = input.name;
    }
    if (input.position !== undefined && input.position !== row.position) {
        changes.position = { from: row.position, to: input.position };
        patch.position = input.position;
    }
    if (input.translations !== undefined && stableStringify(input.translations) !== stableStringify(row.translations)) {
        changes.translations = { from: row.translations, to: input.translations };
        patch.translations = input.translations as Record<string, string>;
    }
    if (input.stationId !== undefined && input.stationId !== row.stationId) {
        if (input.stationId && !(await listStations(tx, actor.businessId)).some((station) => station.id === input.stationId)) {
            throw new DomainError('validation', 'Esa estación ya no existe.', { fieldErrors: { stationId: 'Elige otra estación.' } });
        }
        changes.stationId = { from: row.stationId, to: input.stationId };
        patch.stationId = input.stationId;
    }
    if (input.schedule !== undefined && stableStringify(input.schedule) !== stableStringify(row.schedule)) {
        changes.schedule = { from: row.schedule, to: input.schedule };
        patch.schedule = input.schedule;
    }
    if (Object.keys(changes).length === 0) return { value: toCategoryDto(row), events: [] };

    const nextVersion = row.version + 1;
    let updated: CategoryRow;
    try {
        [updated] = await tx.update(restoCategories)
            .set({ ...patch, version: nextVersion, updatedAt: new Date() })
            .where(eq(restoCategories.id, row.id))
            .returning();
    } catch (error) {
        if (isUniqueViolation(error)) throw new DomainError('conflict', 'Ya tienes una categoría con ese nombre.', { fieldErrors: { name: 'Ese nombre ya existe.' } });
        throw error;
    }
    const event = buildEvent(categoryUpdatedV1, { ...context, locationId: location.id }, {
        aggregateId: row.id,
        payload: { changes, version: nextVersion },
    });
    await writeOutbox(tx, [event]);
    return { value: toCategoryDto(updated), events: [event] };
}

export async function archiveCategoryCommand(
    tx: any,
    actor: RestoActor,
    context: CommandContext,
    location: RestoLocationRow,
    categoryId: string,
    input: VersionOnlyInput,
): Promise<CommandOutput<{ id: string }>> {
    requirePermission(actor, 'catalog:write');
    const row = await loadCategoryForUpdate(tx, actor, categoryId);
    assertCategoryVersion(row, input.expectedVersion);

    const [{ count }] = await tx.select({ count: sql<number>`count(*)::int` }).from(restoProducts)
        .where(and(eq(restoProducts.categoryId, row.id), ne(restoProducts.status, 'archived')));
    if (count > 0) {
        throw new DomainError('precondition_failed', 'Mueve o archiva los productos de esta categoría antes de eliminarla.', { products: count });
    }

    const nextVersion = row.version + 1;
    await tx.update(restoCategories)
        .set({ status: 'archived', version: nextVersion, updatedAt: new Date() })
        .where(eq(restoCategories.id, row.id));
    const event = buildEvent(categoryArchivedV1, { ...context, locationId: location.id }, {
        aggregateId: row.id,
        payload: { version: nextVersion },
    });
    await writeOutbox(tx, [event]);
    return { value: { id: row.id }, events: [event] };
}

// ── Commands: productos ───────────────────────────────────────────────────────

export async function createProductCommand(
    tx: any,
    actor: RestoActor,
    context: CommandContext,
    location: RestoLocationRow,
    input: CreateProductInput,
): Promise<CommandOutput<ProductDto>> {
    requirePermission(actor, 'catalog:write');
    await assertCategoryUsable(tx, actor, input.categoryId);
    assertOwnedImage(input.imageUrl);

    const [{ next }] = await tx.select({ next: sql<number>`coalesce(max(${restoProducts.position}) + 1, 0)::int` })
        .from(restoProducts)
        .where(eq(restoProducts.accountId, actor.businessId));

    const status = input.publish ? 'published' : 'draft';
    let row: ProductRow;
    try {
        [row] = await tx.insert(restoProducts).values({
            accountId: actor.businessId,
            categoryId: input.categoryId ?? null,
            name: input.name,
            description: input.description || null,
            imageUrl: input.imageUrl || null,
            allergens: input.allergens ?? null,
            diets: input.diets ?? [],
            translations: input.translations ?? {},
            status,
            position: next,
            createdByUserId: actor.userId,
        }).returning();
    } catch (error) {
        if (isUniqueViolation(error)) throw new DomainError('conflict', 'Ya tienes un producto con ese nombre.', { fieldErrors: { name: 'Ese nombre ya existe.' } });
        throw error;
    }

    // El precio siempre usa la moneda del local: el cliente no la elige.
    await tx.insert(restoOffers).values({
        accountId: actor.businessId,
        productId: row.id,
        locationId: location.id,
        amountMinor: input.amountMinor,
        currency: location.currency,
    });

    const eventContext = { ...context, locationId: location.id };
    const events = [
        buildEvent(productCreatedV1, eventContext, {
            aggregateId: row.id,
            payload: { name: row.name, categoryId: row.categoryId, status },
        }),
        buildEvent(offerChangedV1, eventContext, {
            aggregateId: row.id,
            payload: { from: null, to: input.amountMinor, currency: location.currency },
        }),
    ];
    await writeOutbox(tx, events);
    return {
        value: toProductDto(row, { amountMinor: input.amountMinor, currency: location.currency }, NO_STOCK_LIMIT, [], await activePriceRules(tx, location)),
        events,
    };
}

export async function updateProductCommand(
    tx: any,
    actor: RestoActor,
    context: CommandContext,
    location: RestoLocationRow,
    productId: string,
    input: UpdateProductInput,
): Promise<CommandOutput<ProductDto>> {
    requirePermission(actor, 'catalog:write');
    const row = await loadProductForUpdate(tx, actor, productId);
    await assertProductVersion(row, input.expectedVersion, () => productView(tx, row, location));

    const changes: Record<string, { from: unknown; to: unknown }> = {};
    const patch: Partial<ProductRow> = {};
    if (input.name !== undefined && input.name !== row.name) {
        changes.name = { from: row.name, to: input.name };
        patch.name = input.name;
    }
    if (input.description !== undefined) {
        const next = input.description || null;
        if (next !== row.description) {
            changes.description = { from: row.description, to: next };
            patch.description = next;
        }
    }
    if (input.categoryId !== undefined && input.categoryId !== row.categoryId) {
        await assertCategoryUsable(tx, actor, input.categoryId);
        changes.categoryId = { from: row.categoryId, to: input.categoryId };
        patch.categoryId = input.categoryId;
    }
    if (input.imageUrl !== undefined) {
        const next = input.imageUrl || null;
        if (next !== row.imageUrl) {
            assertOwnedImage(next);
            changes.imageUrl = { from: row.imageUrl, to: next };
            patch.imageUrl = next;
        }
    }
    for (const key of ['allergens', 'diets', 'translations'] as const) {
        if (input[key] === undefined || stableStringify(input[key]) === stableStringify(row[key])) continue;
        changes[key] = { from: row[key], to: input[key] };
        Object.assign(patch, { [key]: input[key] });
    }
    if (Object.keys(changes).length === 0) return { value: await productView(tx, row, location), events: [] };

    const nextVersion = row.version + 1;
    let updated: ProductRow;
    try {
        [updated] = await tx.update(restoProducts)
            .set({ ...patch, version: nextVersion, updatedAt: new Date() })
            .where(eq(restoProducts.id, row.id))
            .returning();
    } catch (error) {
        if (isUniqueViolation(error)) throw new DomainError('conflict', 'Ya tienes un producto con ese nombre.', { fieldErrors: { name: 'Ese nombre ya existe.' } });
        throw error;
    }
    const event = buildEvent(productUpdatedV1, { ...context, locationId: location.id }, {
        aggregateId: row.id,
        payload: { changes, version: nextVersion },
    });
    await writeOutbox(tx, [event]);
    return { value: await productView(tx, updated, location), events: [event] };
}

/** Cambia el estado del producto: publicar, ocultar o archivar. */
export async function changeProductStatusCommand(
    tx: any,
    actor: RestoActor,
    context: CommandContext,
    location: RestoLocationRow,
    productId: string,
    target: 'published' | 'draft' | 'archived',
    input: VersionOnlyInput,
): Promise<CommandOutput<ProductDto>> {
    requirePermission(actor, 'catalog:write');
    const row = await loadProductForUpdate(tx, actor, productId);
    await assertProductVersion(row, input.expectedVersion, () => productView(tx, row, location));
    if (row.status === target) return { value: await productView(tx, row, location), events: [] };

    if (target === 'published') {
        const [offer] = await tx.select({ id: restoOffers.id }).from(restoOffers)
            .where(and(eq(restoOffers.productId, row.id), eq(restoOffers.locationId, location.id)))
            .limit(1);
        if (!offer) throw new DomainError('precondition_failed', 'Ponle un precio en este local antes de publicarlo.');
    }

    const nextVersion = row.version + 1;
    const [updated] = await tx.update(restoProducts)
        .set({ status: target, version: nextVersion, updatedAt: new Date() })
        .where(eq(restoProducts.id, row.id))
        .returning();
    const definition = target === 'published' ? productPublishedV1 : target === 'archived' ? productArchivedV1 : productUnpublishedV1;
    const event = buildEvent(definition, { ...context, locationId: location.id }, {
        aggregateId: row.id,
        payload: { version: nextVersion },
    });
    await writeOutbox(tx, [event]);
    return { value: await productView(tx, updated, location), events: [event] };
}

/** Fija el precio del producto en este local (valor absoluto: repetirlo no cambia nada). */
export async function setOfferCommand(
    tx: any,
    actor: RestoActor,
    context: CommandContext,
    location: RestoLocationRow,
    productId: string,
    input: SetOfferInput,
): Promise<CommandOutput<ProductDto>> {
    requirePermission(actor, 'catalog:write');
    const row = await loadProductForUpdate(tx, actor, productId);
    const [current] = await tx.select().from(restoOffers)
        .where(and(eq(restoOffers.productId, row.id), eq(restoOffers.locationId, location.id)))
        .limit(1)
        .for('update');
    if (current && current.amountMinor === input.amountMinor) return { value: await productView(tx, row, location), events: [] };

    await tx.insert(restoOffers)
        .values({
            accountId: actor.businessId,
            productId: row.id,
            locationId: location.id,
            amountMinor: input.amountMinor,
            currency: location.currency,
        })
        .onConflictDoUpdate({
            target: [restoOffers.productId, restoOffers.locationId],
            set: { amountMinor: input.amountMinor, currency: location.currency, updatedAt: new Date() },
        });
    const event = buildEvent(offerChangedV1, { ...context, locationId: location.id }, {
        aggregateId: row.id,
        payload: { from: current?.amountMinor ?? null, to: input.amountMinor, currency: location.currency },
    });
    await writeOutbox(tx, [event]);
    return { value: await productView(tx, row, location), events: [event] };
}

/** Marca el producto como disponible o agotado en este local. */
export async function setAvailabilityCommand(
    tx: any,
    actor: RestoActor,
    context: CommandContext,
    location: RestoLocationRow,
    productId: string,
    input: SetAvailabilityInput,
): Promise<CommandOutput<ProductDto>> {
    requirePermission(actor, 'catalog:write');
    const row = await loadProductForUpdate(tx, actor, productId);
    const [current] = await tx.select().from(restoProductAvailability)
        .where(and(eq(restoProductAvailability.productId, row.id), eq(restoProductAvailability.locationId, location.id)))
        .limit(1)
        .for('update');
    if ((current?.available ?? true) === input.available && (current?.remaining ?? null) === input.remaining) return { value: await productView(tx, row, location), events: [] };

    await tx.insert(restoProductAvailability)
        .values({ productId: row.id, locationId: location.id, ...input, byStock: false })
        .onConflictDoUpdate({
            target: [restoProductAvailability.productId, restoProductAvailability.locationId],
            set: { ...input, byStock: false, updatedAt: new Date() },
        });
    const event = buildEvent(availabilityChangedV1, { ...context, locationId: location.id }, {
        aggregateId: row.id,
        payload: { available: input.available },
    });
    await writeOutbox(tx, [event]);
    return { value: await productView(tx, row, location), events: [event] };
}

/**
 * Reemplaza los grupos de modificadores del producto. Conserva los ids enviados
 * (para que un pedido en curso pueda seguir refiriéndolos) y elimina los omitidos.
 * Sube la versión del producto: la carta es un solo agregado para la concurrencia.
 */
export async function setModifiersCommand(
    tx: any,
    actor: RestoActor,
    context: CommandContext,
    location: RestoLocationRow,
    productId: string,
    input: SetModifiersInput,
): Promise<CommandOutput<ProductDto>> {
    requirePermission(actor, 'catalog:write');
    const row = await loadProductForUpdate(tx, actor, productId);
    await assertProductVersion(row, input.expectedVersion, () => productView(tx, row, location));

    const existingGroups: Array<{ id: string }> = await tx.select({ id: restoModifierGroups.id }).from(restoModifierGroups)
        .where(eq(restoModifierGroups.productId, row.id));
    const existingGroupIds = new Set(existingGroups.map((group) => group.id));
    const existingOptions: Array<{ id: string; groupId: string }> = existingGroups.length === 0 ? [] : await tx
        .select({ id: restoModifierOptions.id, groupId: restoModifierOptions.groupId })
        .from(restoModifierOptions)
        .where(inArray(restoModifierOptions.groupId, [...existingGroupIds]));
    const optionGroup = new Map(existingOptions.map((option) => [option.id, option.groupId]));

    const linked = [...new Set(input.groups.flatMap((group) => group.options.flatMap((option) => option.productId ?? [])))];
    const known: Array<{ id: string }> = linked.length === 0 ? [] : await tx.select({ id: restoProducts.id }).from(restoProducts)
        .where(and(inArray(restoProducts.id, linked), eq(restoProducts.accountId, actor.businessId), ne(restoProducts.status, 'archived')));
    if (known.length !== linked.length || linked.includes(row.id)) throw new DomainError('validation', 'Uno de los productos del combo no se puede usar. Elige otro.');

    const keptGroupIds = new Set<string>();
    const keptOptionIds = new Set<string>();
    let optionCount = 0;

    for (const [groupIndex, group] of input.groups.entries()) {
        if (group.id && !existingGroupIds.has(group.id)) {
            throw new DomainError('validation', 'Uno de los grupos ya no existe. Recarga la carta.', { fieldErrors: { [`groups.${groupIndex}`]: 'Grupo desconocido.' } });
        }
        let groupId = group.id;
        const values = { name: group.name, minSelect: group.minSelect, maxSelect: group.maxSelect, position: groupIndex };
        if (groupId) {
            await tx.update(restoModifierGroups).set(values).where(eq(restoModifierGroups.id, groupId));
        } else {
            [{ id: groupId }] = await tx.insert(restoModifierGroups)
                .values({ ...values, accountId: actor.businessId, productId: row.id })
                .returning({ id: restoModifierGroups.id });
        }
        keptGroupIds.add(groupId!);

        for (const [optionIndex, option] of group.options.entries()) {
            optionCount += 1;
            const optionValues = { name: option.name, priceDeltaMinor: option.priceDeltaMinor, position: optionIndex, groupId: groupId!, productId: option.productId ?? null };
            if (option.id) {
                if (optionGroup.get(option.id) === undefined) {
                    throw new DomainError('validation', 'Una de las opciones ya no existe. Recarga la carta.', {
                        fieldErrors: { [`groups.${groupIndex}.options.${optionIndex}`]: 'Opción desconocida.' },
                    });
                }
                await tx.update(restoModifierOptions).set(optionValues).where(eq(restoModifierOptions.id, option.id));
                keptOptionIds.add(option.id);
            } else {
                const [created] = await tx.insert(restoModifierOptions).values(optionValues).returning({ id: restoModifierOptions.id });
                keptOptionIds.add(created.id);
            }
        }
    }

    const removedOptions = existingOptions.filter((option) => !keptOptionIds.has(option.id)).map((option) => option.id);
    if (removedOptions.length > 0) await tx.delete(restoModifierOptions).where(inArray(restoModifierOptions.id, removedOptions));
    const removedGroups = [...existingGroupIds].filter((id) => !keptGroupIds.has(id));
    if (removedGroups.length > 0) await tx.delete(restoModifierGroups).where(inArray(restoModifierGroups.id, removedGroups));

    const nextVersion = row.version + 1;
    const [updated] = await tx.update(restoProducts)
        .set({ version: nextVersion, updatedAt: new Date() })
        .where(eq(restoProducts.id, row.id))
        .returning();
    const event = buildEvent(productModifiersChangedV1, { ...context, locationId: location.id }, {
        aggregateId: row.id,
        payload: { groups: input.groups.length, options: optionCount, version: nextVersion },
    });
    await writeOutbox(tx, [event]);
    return { value: await productView(tx, updated, location), events: [event] };
}
