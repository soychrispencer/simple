import { logger } from '@simple/logger';
import { randomUUID } from 'node:crypto';
import { and, asc, desc, eq, gte, inArray, lte, or, sql } from 'drizzle-orm';
import { db } from '../../db/index.js';
import {
    accounts,
    DEFAULT_TIENDA_SHIPPING_CONFIG,
    paymentOrders,
    subscriptionPlans,
    subscriptions,
    tiendaBoostLogs,
    tiendaCategories,
    tiendaCollections,
    tiendaCoupons,
    tiendaFavoriteAlerts,
    tiendaFavorites,
    tiendaOrderItems,
    tiendaOrderMessages,
    tiendaOrders,
    tiendaProductQuestions,
    tiendaProducts,
    tiendaProductVariants,
    tiendaReports,
    tiendaReviews,
    tiendaStores,
    users,
} from '../../db/schema/index.js';
import type {
    TiendaBankTransferDetails,
    TiendaCategoryView,
    TiendaCollectionView,
    TiendaCouponView,
    TiendaDeliveryMethod,
    TiendaFeaturedStoreCardView,
    TiendaOrderBillingDocument,
    TiendaOrderMessageView,
    TiendaOrderShippingAddress,
    TiendaOrderStatus,
    TiendaOrderView,
    TiendaPaymentMethod,
    TiendaPlanCatalogItem,
    TiendaPlanId,
    TiendaProductCardView,
    TiendaProductCondition,
    TiendaProductDetailView,
    TiendaProductStatus,
    TiendaPublicCouponPreview,
    TiendaReviewView,
    TiendaShippingConfig,
    TiendaStoreSummaryView,
} from '@simple/types';
import {
    createCheckoutPreference,
    getPaymentById,
    isMercadoPagoConfigured,
} from '../mercadopago/service.js';
import { resolveMercadoPagoPreferenceCheckoutUrl } from '../mercadopago/checkout-helpers.js';
import {
    applyMercadoPagoPayment,
    discardUnpayableOrder,
    getFreshStoreAccessToken,
    releaseOrderReservation,
} from './order-lifecycle.js';
import { geminiApiKey, generateGeminiText } from '../../lib/gemini.js';
import {
    sendTiendaFavoriteAlertEmail,
    sendTiendaOrderChatEmail,
    sendTiendaOrderCreatedEmails,
    sendTiendaOrderStatusEmailToBuyer,
    sendTiendaRefundRequiredEmails,
    sendTiendaTransferProofEmail,
} from '../../lib/tiendas-email.js';
import {
    buildChileanCourierTrackingUrl,
    buildDeterministicProductAiDraft,
    calculateTiendaCouponDiscount,
    calculateTiendaShippingCost,
    evaluateTiendaPlanEntitlement,
    evaluateTiendaSubscriptionPayment,
    generateTiendaOrderNumber,
    isTiendaMpConnected,
    maskTaxId,
    parseExternalCatalogProducts,
    resolveTiendasAppOrigin,
    resolveTiendasBillingWebhookUrl,
    slugifyTiendaText,
    TIENDA_PAYMENT_WINDOWS_MS,
    TIENDA_PLAN_CATALOG,
    TiendaDomainError,
} from './utils.js';

function normalizeShippingConfig(raw?: Partial<TiendaShippingConfig> | null): TiendaShippingConfig {
    return {
        ...DEFAULT_TIENDA_SHIPPING_CONFIG,
        ...(raw ?? {}),
        localRateClp: Math.max(0, Math.round(Number(raw?.localRateClp ?? DEFAULT_TIENDA_SHIPPING_CONFIG.localRateClp))),
        nationalRateClp: Math.max(0, Math.round(Number(raw?.nationalRateClp ?? DEFAULT_TIENDA_SHIPPING_CONFIG.nationalRateClp))),
        freeShippingOverClp:
            raw?.freeShippingOverClp === null
                ? null
                : raw?.freeShippingOverClp !== undefined
                    ? Math.max(0, Math.round(Number(raw.freeShippingOverClp)))
                    : DEFAULT_TIENDA_SHIPPING_CONFIG.freeShippingOverClp,
    };
}

export function mapStoreToSummaryView(
    row: typeof tiendaStores.$inferSelect,
    trust?: {
        responseRatePct: number | null;
        answeredQuestionsCount: number;
        activeCoupons: TiendaPublicCouponPreview[];
    },
): TiendaStoreSummaryView {
    return {
        id: row.id,
        slug: row.slug,
        displayName: row.displayName,
        bio: row.bio,
        logoUrl: row.logoUrl,
        bannerUrl: row.bannerUrl,
        whatsapp: row.whatsapp,
        communeId: row.communeId,
        communeName: row.communeName,
        regionId: row.regionId,
        regionName: row.regionName,
        isVerified: row.isVerified,
        verifiedTaxIdMasked: row.isVerified ? maskTaxId(row.taxId) : null,
        mpConnected: isTiendaMpConnected(row),
        acceptsBankTransfer: Boolean(row.isVerified && row.acceptsBankTransfer && row.bankTransferDetails?.accountNumber),
        acceptsCashOnPickup: Boolean(row.acceptsCashOnPickup),
        shippingConfig: normalizeShippingConfig(row.shippingConfig),
        ratingAvg: Number(row.ratingAvg || 0),
        ratingCount: row.ratingCount || 0,
        completedOrdersCount: row.completedOrdersCount || 0,
        responseRatePct: trust?.responseRatePct ?? null,
        answeredQuestionsCount: trust?.answeredQuestionsCount ?? 0,
        activeCoupons: trust?.activeCoupons ?? [],
        createdAt: row.createdAt.toISOString(),
    };
}

async function fetchStoreTrustEnrichments(storeIds: string[]) {
    const result = new Map<
        string,
        {
            responseRatePct: number | null;
            answeredQuestionsCount: number;
            activeCoupons: TiendaPublicCouponPreview[];
        }
    >();
    if (!storeIds.length) return result;

    const now = new Date();
    const [qaStats, couponRows] = await Promise.all([
        db
            .select({
                storeId: tiendaProductQuestions.storeId,
                total: sql<number>`count(*)::int`,
                answered: sql<number>`count(*) filter (where ${tiendaProductQuestions.answer} is not null and btrim(${tiendaProductQuestions.answer}) <> '')::int`,
            })
            .from(tiendaProductQuestions)
            .where(and(inArray(tiendaProductQuestions.storeId, storeIds), eq(tiendaProductQuestions.isHidden, false)))
            .groupBy(tiendaProductQuestions.storeId),
        db
            .select()
            .from(tiendaCoupons)
            .where(and(inArray(tiendaCoupons.storeId, storeIds), eq(tiendaCoupons.isActive, true)))
            .orderBy(desc(tiendaCoupons.discountValue)),
    ]);

    for (const id of storeIds) {
        result.set(id, { responseRatePct: null, answeredQuestionsCount: 0, activeCoupons: [] });
    }

    for (const row of qaStats) {
        const entry = result.get(row.storeId);
        if (!entry) continue;
        entry.answeredQuestionsCount = row.answered;
        entry.responseRatePct = row.total > 0 ? Math.round((row.answered / row.total) * 100) : null;
    }

    for (const c of couponRows) {
        if (c.startsAt && c.startsAt > now) continue;
        if (c.endsAt && c.endsAt < now) continue;
        if (c.maxUses != null && c.usedCount >= c.maxUses) continue;
        const entry = result.get(c.storeId);
        if (!entry || entry.activeCoupons.length >= 3) continue;
        entry.activeCoupons.push({
            code: c.code,
            discountType: (c.discountType as 'percent' | 'fixed') || 'percent',
            discountValue: c.discountValue,
            minOrderClp: c.minOrderClp || 0,
        });
    }

    return result;
}

function mapProductCard(
    product: typeof tiendaProducts.$inferSelect,
    store: typeof tiendaStores.$inferSelect,
    category?: typeof tiendaCategories.$inferSelect | null,
): TiendaProductCardView {
    const images = Array.isArray(product.images) ? product.images.filter(Boolean) : [];
    const shipping = normalizeShippingConfig(store.shippingConfig);
    const freeShippingEligible = Boolean(
        shipping.shippingEnabled
        && shipping.freeShippingOverClp != null
        && product.priceClp >= shipping.freeShippingOverClp,
    );
    const boostedUntilDate = product.boostedUntil ?? null;
    const isBoosted = Boolean(boostedUntilDate && boostedUntilDate.getTime() > Date.now());
    return {
        id: product.id,
        storeId: product.storeId,
        slug: product.slug,
        title: product.title,
        condition: (product.condition as TiendaProductCondition) || 'new',
        status: (product.status as TiendaProductStatus) || 'active',
        priceClp: product.priceClp,
        compareAtPriceClp: product.compareAtPriceClp,
        stock: product.stock,
        hasVariants: product.hasVariants,
        primaryImageUrl: images[0] ?? null,
        images,
        categorySlug: category?.slug ?? null,
        categoryName: category?.name ?? null,
        freeShippingEligible,
        pickupAvailable: shipping.pickupEnabled,
        salesCount: product.salesCount || 0,
        isBoosted,
        boostedUntil: isBoosted && boostedUntilDate ? boostedUntilDate.toISOString() : null,
        store: {
            id: store.id,
            slug: store.slug,
            displayName: store.displayName,
            logoUrl: store.logoUrl,
            communeName: store.communeName,
            regionId: store.regionId,
            regionName: store.regionName,
            isVerified: store.isVerified,
            mpConnected: isTiendaMpConnected(store),
            acceptsBankTransfer: Boolean(store.isVerified && store.acceptsBankTransfer && store.bankTransferDetails?.accountNumber),
            acceptsCashOnPickup: Boolean(store.acceptsCashOnPickup),
            freeShippingOverClp: shipping.shippingEnabled ? shipping.freeShippingOverClp : null,
            localRateClp: shipping.localRateClp,
            nationalRateClp: shipping.nationalRateClp,
            ratingAvg: Number(store.ratingAvg || 0),
            ratingCount: store.ratingCount || 0,
        },
    };
}

async function generateUniqueStoreSlug(baseName: string, excludeId?: string): Promise<string> {
    const base = slugifyTiendaText(baseName, 'mi-tienda');
    for (let attempt = 0; attempt < 25; attempt += 1) {
        const candidate = attempt === 0 ? base : `${base}-${attempt + 1}`;
        const existing = await db.query.tiendaStores.findFirst({
            where: eq(tiendaStores.slug, candidate),
        });
        if (!existing || existing.id === excludeId) return candidate;
    }
    return `${base}-${Date.now().toString(36)}`;
}

async function generateUniqueProductSlug(title: string, excludeId?: string): Promise<string> {
    const base = slugifyTiendaText(title, 'producto');
    const suffix = randomUUID().slice(0, 4);
    const first = `${base}-${suffix}`;
    const existing = await db.query.tiendaProducts.findFirst({
        where: eq(tiendaProducts.slug, first),
    });
    if (!existing || existing.id === excludeId) return first;
    return `${base}-${Date.now().toString(36)}`;
}

export async function ensureDefaultTiendaStore(accountId: string, userId?: string) {
    const existing = await db.query.tiendaStores.findFirst({
        where: and(eq(tiendaStores.accountId, accountId), eq(tiendaStores.isDefault, true)),
    });
    if (existing) return existing;

    const [account] = await db.select().from(accounts).where(eq(accounts.id, accountId)).limit(1);
    const [owner] = userId
        ? await db.select().from(users).where(eq(users.id, userId)).limit(1)
        : [];
    const baseName = account?.name?.trim() || owner?.name?.trim() || 'Mi Tienda Simple';
    const slug = await generateUniqueStoreSlug(baseName);

    const [inserted] = await db
        .insert(tiendaStores)
        .values({
            accountId,
            slug,
            displayName: baseName,
            contactEmail: owner?.email ?? null,
            contactPhone: owner?.phone ?? null,
            whatsapp: owner?.phone ?? null,
            isDefault: true,
            isPublished: true,
            shippingConfig: DEFAULT_TIENDA_SHIPPING_CONFIG,
        })
        .onConflictDoNothing()
        .returning();

    if (inserted) return inserted;
    const fallback = await db.query.tiendaStores.findFirst({
        where: and(eq(tiendaStores.accountId, accountId), eq(tiendaStores.isDefault, true)),
    });
    if (!fallback) {
        throw new TiendaDomainError('No pudimos inicializar la tienda del espacio.', 'STORE_INIT_FAILED', 500);
    }
    return fallback;
}

export async function resolveEffectiveTiendaPlanId(accountId?: string | null): Promise<TiendaPlanId> {
    if (!accountId) return 'free';
    const rows = await db
        .select({
            planCode: subscriptionPlans.planId,
            status: subscriptions.status,
            expiresAt: subscriptions.expiresAt,
        })
        .from(subscriptions)
        .innerJoin(subscriptionPlans, eq(subscriptions.planId, subscriptionPlans.id))
        .where(
            and(
                eq(subscriptions.accountId, accountId),
                eq(subscriptions.vertical, 'tiendas'),
                eq(subscriptions.status, 'active'),
            ),
        )
        .orderBy(desc(subscriptions.updatedAt))
        .limit(1);

    const row = rows[0];
    if (!row) return 'free';
    if (row.expiresAt && row.expiresAt.getTime() <= Date.now()) return 'free';
    if (row.planCode === 'enterprise' || row.planCode === 'pro') return row.planCode;
    return 'free';
}

export async function resolveEffectiveTiendaPlan(accountId?: string | null): Promise<TiendaPlanCatalogItem> {
    const planId = await resolveEffectiveTiendaPlanId(accountId);
    return TIENDA_PLAN_CATALOG[planId];
}

// ─────────────────────────────────────────────────────────────────────────────
// Public Marketplace Queries
// ─────────────────────────────────────────────────────────────────────────────

export async function listPublicCategories(): Promise<TiendaCategoryView[]> {
    const categories = await db
        .select()
        .from(tiendaCategories)
        .where(eq(tiendaCategories.isActive, true))
        .orderBy(asc(tiendaCategories.sortOrder), asc(tiendaCategories.name));

    const counts = await db
        .select({
            categoryId: tiendaProducts.categoryId,
            total: sql<number>`count(*)::int`,
        })
        .from(tiendaProducts)
        .innerJoin(tiendaStores, eq(tiendaProducts.storeId, tiendaStores.id))
        .where(
            and(
                eq(tiendaProducts.status, 'active'),
                eq(tiendaStores.isPublished, true),
                eq(tiendaStores.isSuspended, false),
            ),
        )
        .groupBy(tiendaProducts.categoryId);

    const countByCategory = new Map(counts.map((c) => [c.categoryId, c.total]));

    return categories.map((cat) => ({
        id: cat.id,
        slug: cat.slug,
        name: cat.name,
        description: cat.description,
        iconName: cat.iconName,
        sortOrder: cat.sortOrder,
        productCount: countByCategory.get(cat.id) ?? 0,
    }));
}

export async function listPublicFeaturedStores(limit = 16): Promise<TiendaFeaturedStoreCardView[]> {
    const stores = await db
        .select()
        .from(tiendaStores)
        .where(and(eq(tiendaStores.isPublished, true), eq(tiendaStores.isSuspended, false)))
        .orderBy(desc(tiendaStores.isVerified), desc(tiendaStores.completedOrdersCount), desc(tiendaStores.createdAt))
        .limit(limit);

    if (stores.length === 0) return [];
    const storeIds = stores.map((s) => s.id);
    const [activeProducts, trustByStore] = await Promise.all([
        db
            .select()
            .from(tiendaProducts)
            .where(
                and(
                    inArray(tiendaProducts.storeId, storeIds),
                    eq(tiendaProducts.status, 'active'),
                    sql`${tiendaProducts.stock} > 0`,
                ),
            )
            .orderBy(desc(tiendaProducts.salesCount), desc(tiendaProducts.createdAt)),
        fetchStoreTrustEnrichments(storeIds),
    ]);

    const byStore = new Map<string, Array<typeof tiendaProducts.$inferSelect>>();
    for (const p of activeProducts) {
        const list = byStore.get(p.storeId) ?? [];
        list.push(p);
        byStore.set(p.storeId, list);
    }

    return stores.map((store) => {
        const storeProds = byStore.get(store.id) ?? [];
        return {
            ...mapStoreToSummaryView(store, trustByStore.get(store.id)),
            productCount: storeProds.length,
            previewProducts: storeProds.slice(0, 3).map((p) => {
                const imgs = Array.isArray(p.images) ? p.images.filter(Boolean) : [];
                return {
                    id: p.id,
                    slug: p.slug,
                    title: p.title,
                    priceClp: p.priceClp,
                    compareAtPriceClp: p.compareAtPriceClp,
                    primaryImageUrl: imgs[0] ?? null,
                };
            }),
        };
    });
}

export async function getTiendasHomeSnapshot() {
    const [categories, latestRows, dealRows, bestSellerRows, under30kRows, featuredStores] = await Promise.all([
        listPublicCategories(),
        db
            .select({
                product: tiendaProducts,
                store: tiendaStores,
                category: tiendaCategories,
            })
            .from(tiendaProducts)
            .innerJoin(tiendaStores, eq(tiendaProducts.storeId, tiendaStores.id))
            .leftJoin(tiendaCategories, eq(tiendaProducts.categoryId, tiendaCategories.id))
            .where(
                and(
                    eq(tiendaProducts.status, 'active'),
                    sql`${tiendaProducts.stock} > 0`,
                    eq(tiendaStores.isPublished, true),
                    eq(tiendaStores.isSuspended, false),
                ),
            )
            .orderBy(
                desc(sql`CASE WHEN ${tiendaProducts.boostedUntil} > NOW() THEN 1 ELSE 0 END`),
                desc(tiendaProducts.createdAt),
            )
            .limit(16),
        db
            .select({
                product: tiendaProducts,
                store: tiendaStores,
                category: tiendaCategories,
            })
            .from(tiendaProducts)
            .innerJoin(tiendaStores, eq(tiendaProducts.storeId, tiendaStores.id))
            .leftJoin(tiendaCategories, eq(tiendaProducts.categoryId, tiendaCategories.id))
            .where(
                and(
                    eq(tiendaProducts.status, 'active'),
                    sql`${tiendaProducts.stock} > 0`,
                    sql`${tiendaProducts.compareAtPriceClp} IS NOT NULL AND ${tiendaProducts.compareAtPriceClp} > ${tiendaProducts.priceClp}`,
                    eq(tiendaStores.isPublished, true),
                    eq(tiendaStores.isSuspended, false),
                ),
            )
            .orderBy(
                desc(
                    sql`(${tiendaProducts.compareAtPriceClp} - ${tiendaProducts.priceClp})::float / NULLIF(${tiendaProducts.compareAtPriceClp}, 0)`,
                ),
                desc(tiendaProducts.salesCount),
            )
            .limit(10),
        db
            .select({
                product: tiendaProducts,
                store: tiendaStores,
                category: tiendaCategories,
            })
            .from(tiendaProducts)
            .innerJoin(tiendaStores, eq(tiendaProducts.storeId, tiendaStores.id))
            .leftJoin(tiendaCategories, eq(tiendaProducts.categoryId, tiendaCategories.id))
            .where(
                and(
                    eq(tiendaProducts.status, 'active'),
                    sql`${tiendaProducts.stock} > 0`,
                    eq(tiendaStores.isPublished, true),
                    eq(tiendaStores.isSuspended, false),
                ),
            )
            .orderBy(desc(tiendaProducts.salesCount), desc(tiendaProducts.viewsCount))
            .limit(10),
        db
            .select({
                product: tiendaProducts,
                store: tiendaStores,
                category: tiendaCategories,
            })
            .from(tiendaProducts)
            .innerJoin(tiendaStores, eq(tiendaProducts.storeId, tiendaStores.id))
            .leftJoin(tiendaCategories, eq(tiendaProducts.categoryId, tiendaCategories.id))
            .where(
                and(
                    eq(tiendaProducts.status, 'active'),
                    sql`${tiendaProducts.stock} > 0`,
                    lte(tiendaProducts.priceClp, 30000),
                    eq(tiendaStores.isPublished, true),
                    eq(tiendaStores.isSuspended, false),
                ),
            )
            .orderBy(desc(tiendaProducts.salesCount), asc(tiendaProducts.priceClp))
            .limit(10),
        listPublicFeaturedStores(8),
    ]);

    return {
        categories,
        latestProducts: latestRows.map((r) => mapProductCard(r.product, r.store, r.category)),
        dealsProducts: dealRows.map((r) => mapProductCard(r.product, r.store, r.category)),
        bestSellers: bestSellerRows.map((r) => mapProductCard(r.product, r.store, r.category)),
        under30kProducts: under30kRows.map((r) => mapProductCard(r.product, r.store, r.category)),
        featuredStores,
    };
}

export async function searchPublicTiendaProducts(filters: {
    q?: string;
    categorySlug?: string;
    storeSlug?: string;
    collectionId?: string;
    condition?: string;
    minPrice?: number;
    maxPrice?: number;
    verifiedOnly?: boolean;
    pickupOnly?: boolean;
    freeShippingOnly?: boolean;
    dealsOnly?: boolean;
    regionId?: string;
    sort?: 'newest' | 'price_asc' | 'price_desc' | 'popular' | 'discount';
    page?: number;
    pageSize?: number;
}) {
    const page = Math.max(1, filters.page ?? 1);
    const pageSize = Math.min(48, Math.max(1, filters.pageSize ?? 24));
    const conditions = [
        eq(tiendaProducts.status, 'active'),
        eq(tiendaStores.isPublished, true),
        eq(tiendaStores.isSuspended, false),
    ];

    if (filters.q?.trim()) {
        const rawQ = filters.q.trim();
        conditions.push(
            sql`(
                simple_immutable_unaccent(lower(${tiendaProducts.title})) LIKE '%' || simple_immutable_unaccent(lower(${rawQ})) || '%'
                OR simple_immutable_unaccent(lower(COALESCE(${tiendaProducts.description}, ''))) LIKE '%' || simple_immutable_unaccent(lower(${rawQ})) || '%'
                OR simple_immutable_unaccent(lower(${tiendaStores.displayName})) LIKE '%' || simple_immutable_unaccent(lower(${rawQ})) || '%'
                OR word_similarity(simple_immutable_unaccent(lower(${rawQ})), simple_immutable_unaccent(lower(${tiendaProducts.title}))) > 0.36
            )`,
        );
    }
    if (filters.categorySlug?.trim()) {
        conditions.push(eq(tiendaCategories.slug, filters.categorySlug.trim()));
    }
    if (filters.storeSlug?.trim()) {
        conditions.push(eq(tiendaStores.slug, filters.storeSlug.trim()));
    }
    if (filters.collectionId?.trim()) {
        conditions.push(eq(tiendaProducts.collectionId, filters.collectionId.trim()));
    }
    if (filters.condition === 'new' || filters.condition === 'used' || filters.condition === 'refurbished') {
        conditions.push(eq(tiendaProducts.condition, filters.condition));
    }
    if (typeof filters.minPrice === 'number' && Number.isFinite(filters.minPrice)) {
        conditions.push(gte(tiendaProducts.priceClp, Math.max(0, Math.round(filters.minPrice))));
    }
    if (typeof filters.maxPrice === 'number' && Number.isFinite(filters.maxPrice)) {
        conditions.push(lte(tiendaProducts.priceClp, Math.max(0, Math.round(filters.maxPrice))));
    }
    if (filters.verifiedOnly) {
        conditions.push(eq(tiendaStores.isVerified, true));
    }
    if (filters.regionId?.trim()) {
        conditions.push(eq(tiendaStores.regionId, filters.regionId.trim()));
    }
    if (filters.pickupOnly) {
        conditions.push(sql`COALESCE((${tiendaStores.shippingConfig}->>'pickupEnabled')::boolean, false) = true`);
    }
    if (filters.freeShippingOnly) {
        conditions.push(
            sql`COALESCE((${tiendaStores.shippingConfig}->>'shippingEnabled')::boolean, false) = true
                AND (${tiendaStores.shippingConfig}->>'freeShippingOverClp') IS NOT NULL
                AND ${tiendaProducts.priceClp} >= (${tiendaStores.shippingConfig}->>'freeShippingOverClp')::int`,
        );
    }
    if (filters.dealsOnly) {
        conditions.push(
            sql`${tiendaProducts.compareAtPriceClp} IS NOT NULL AND ${tiendaProducts.compareAtPriceClp} > ${tiendaProducts.priceClp}`,
        );
    }

    const boostPriorityExpr = desc(sql`CASE WHEN ${tiendaProducts.boostedUntil} > NOW() THEN 1 ELSE 0 END`);
    const orderByClause =
        filters.sort === 'price_asc'
            ? [asc(tiendaProducts.priceClp), desc(tiendaProducts.createdAt)]
            : filters.sort === 'price_desc'
                ? [desc(tiendaProducts.priceClp), desc(tiendaProducts.createdAt)]
                : filters.sort === 'popular'
                    ? [boostPriorityExpr, desc(tiendaProducts.salesCount), desc(tiendaProducts.viewsCount)]
                    : filters.sort === 'discount'
                        ? [
                            desc(
                                sql`COALESCE((${tiendaProducts.compareAtPriceClp} - ${tiendaProducts.priceClp})::float / NULLIF(${tiendaProducts.compareAtPriceClp}, 0), 0)`,
                            ),
                            desc(tiendaProducts.salesCount),
                        ]
                        : [boostPriorityExpr, desc(tiendaStores.isVerified), desc(tiendaProducts.createdAt)];

    const whereClause = and(...conditions);

    const [rows, countRows] = await Promise.all([
        db
            .select({
                product: tiendaProducts,
                store: tiendaStores,
                category: tiendaCategories,
            })
            .from(tiendaProducts)
            .innerJoin(tiendaStores, eq(tiendaProducts.storeId, tiendaStores.id))
            .leftJoin(tiendaCategories, eq(tiendaProducts.categoryId, tiendaCategories.id))
            .where(whereClause)
            .orderBy(...orderByClause)
            .limit(pageSize)
            .offset((page - 1) * pageSize),
        db
            .select({ total: sql<number>`count(*)::int` })
            .from(tiendaProducts)
            .innerJoin(tiendaStores, eq(tiendaProducts.storeId, tiendaStores.id))
            .leftJoin(tiendaCategories, eq(tiendaProducts.categoryId, tiendaCategories.id))
            .where(whereClause),
    ]);

    const total = countRows[0]?.total ?? 0;

    return {
        items: rows.map((r) => mapProductCard(r.product, r.store, r.category)),
        total,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
}

export async function getPublicTiendaProductBySlug(slug: string): Promise<TiendaProductDetailView | null> {
    const rows = await db
        .select({
            product: tiendaProducts,
            store: tiendaStores,
            category: tiendaCategories,
        })
        .from(tiendaProducts)
        .innerJoin(tiendaStores, eq(tiendaProducts.storeId, tiendaStores.id))
        .leftJoin(tiendaCategories, eq(tiendaProducts.categoryId, tiendaCategories.id))
        .where(
            and(
                eq(tiendaProducts.slug, slug),
                eq(tiendaProducts.status, 'active'),
                eq(tiendaStores.isPublished, true),
                eq(tiendaStores.isSuspended, false),
            ),
        )
        .limit(1);

    const row = rows[0];
    if (!row) return null;

    await db
        .update(tiendaProducts)
        .set({ viewsCount: sql`${tiendaProducts.viewsCount} + 1` })
        .where(eq(tiendaProducts.id, row.product.id));

    const [variants, questionRows, sameStoreRows, relatedCategoryRows, storeReviewRows] = await Promise.all([
        db
            .select()
            .from(tiendaProductVariants)
            .where(and(eq(tiendaProductVariants.productId, row.product.id), eq(tiendaProductVariants.isActive, true)))
            .orderBy(asc(tiendaProductVariants.sortOrder), asc(tiendaProductVariants.title)),
        db
            .select({
                question: tiendaProductQuestions,
                authorName: users.name,
            })
            .from(tiendaProductQuestions)
            .innerJoin(users, eq(tiendaProductQuestions.authorUserId, users.id))
            .where(and(eq(tiendaProductQuestions.productId, row.product.id), eq(tiendaProductQuestions.isHidden, false)))
            .orderBy(desc(tiendaProductQuestions.createdAt))
            .limit(30),
        db
            .select({
                product: tiendaProducts,
                store: tiendaStores,
                category: tiendaCategories,
            })
            .from(tiendaProducts)
            .innerJoin(tiendaStores, eq(tiendaProducts.storeId, tiendaStores.id))
            .leftJoin(tiendaCategories, eq(tiendaProducts.categoryId, tiendaCategories.id))
            .where(
                and(
                    eq(tiendaProducts.storeId, row.store.id),
                    sql`${tiendaProducts.id} <> ${row.product.id}`,
                    eq(tiendaProducts.status, 'active'),
                    sql`${tiendaProducts.stock} > 0`,
                ),
            )
            .orderBy(desc(tiendaProducts.salesCount), desc(tiendaProducts.createdAt))
            .limit(6),
        row.product.categoryId
            ? db
                .select({
                    product: tiendaProducts,
                    store: tiendaStores,
                    category: tiendaCategories,
                })
                .from(tiendaProducts)
                .innerJoin(tiendaStores, eq(tiendaProducts.storeId, tiendaStores.id))
                .leftJoin(tiendaCategories, eq(tiendaProducts.categoryId, tiendaCategories.id))
                .where(
                    and(
                        eq(tiendaProducts.categoryId, row.product.categoryId),
                        sql`${tiendaProducts.id} <> ${row.product.id}`,
                        eq(tiendaProducts.status, 'active'),
                        sql`${tiendaProducts.stock} > 0`,
                        eq(tiendaStores.isPublished, true),
                        eq(tiendaStores.isSuspended, false),
                    ),
                )
                .orderBy(desc(tiendaProducts.salesCount), desc(tiendaProducts.createdAt))
                .limit(6)
            : Promise.resolve([]),
        db
            .select({
                review: tiendaReviews,
                buyerName: users.name,
            })
            .from(tiendaReviews)
            .innerJoin(users, eq(tiendaReviews.buyerUserId, users.id))
            .where(eq(tiendaReviews.storeId, row.store.id))
            .orderBy(desc(tiendaReviews.createdAt))
            .limit(10),
    ]);

    const card = mapProductCard(row.product, row.store, row.category);
    return {
        ...card,
        description: row.product.description || '',
        sku: row.product.sku,
        videoUrl: row.product.videoUrl,
        collectionId: row.product.collectionId,
        attributes: row.product.attributes ?? {},
        variants: variants.map((v) => ({
            id: v.id,
            productId: v.productId,
            title: v.title,
            options: v.options ?? {},
            sku: v.sku,
            priceClp: v.priceClp,
            stock: v.stock,
            imageUrl: v.imageUrl,
            isActive: v.isActive,
        })),
        questions: questionRows.map((q) => ({
            id: q.question.id,
            productId: q.question.productId,
            authorName: q.authorName?.split(' ')[0] || 'Comprador verificado',
            question: q.question.question,
            answer: q.question.answer,
            answeredAt: q.question.answeredAt ? q.question.answeredAt.toISOString() : null,
            createdAt: q.question.createdAt.toISOString(),
        })),
        storeDetail: mapStoreToSummaryView(
            row.store,
            (await fetchStoreTrustEnrichments([row.store.id])).get(row.store.id),
        ),
        viewsCount: (row.product.viewsCount || 0) + 1,
        salesCount: row.product.salesCount || 0,
        storeProducts: sameStoreRows.map((r) => mapProductCard(r.product, r.store, r.category)),
        relatedProducts: relatedCategoryRows.map((r) => mapProductCard(r.product, r.store, r.category)),
        storeReviews: storeReviewRows.map((r): TiendaReviewView => ({
            id: r.review.id,
            orderId: r.review.orderId,
            storeId: r.review.storeId,
            buyerName: r.buyerName?.split(' ')[0] || 'Comprador',
            rating: r.review.rating,
            comment: r.review.comment,
            sellerReply: r.review.sellerReply,
            createdAt: r.review.createdAt.toISOString(),
        })),
    };
}

export async function getPublicTiendaStoreBySlug(slug: string) {
    const store = await db.query.tiendaStores.findFirst({
        where: and(eq(tiendaStores.slug, slug), eq(tiendaStores.isPublished, true), eq(tiendaStores.isSuspended, false)),
    });
    if (!store) return null;

    const [collections, reviewRows, productsResult, trustMap] = await Promise.all([
        db
            .select()
            .from(tiendaCollections)
            .where(eq(tiendaCollections.storeId, store.id))
            .orderBy(asc(tiendaCollections.sortOrder), asc(tiendaCollections.name)),
        db
            .select({
                review: tiendaReviews,
                buyerName: users.name,
            })
            .from(tiendaReviews)
            .innerJoin(users, eq(tiendaReviews.buyerUserId, users.id))
            .where(eq(tiendaReviews.storeId, store.id))
            .orderBy(desc(tiendaReviews.createdAt))
            .limit(20),
        searchPublicTiendaProducts({ storeSlug: slug, pageSize: 48 }),
        fetchStoreTrustEnrichments([store.id]),
    ]);

    return {
        store: mapStoreToSummaryView(store, trustMap.get(store.id)),
        collections: collections.map((c): TiendaCollectionView => ({
            id: c.id,
            storeId: c.storeId,
            slug: c.slug,
            name: c.name,
            description: c.description,
            sortOrder: c.sortOrder,
        })),
        reviews: reviewRows.map((r): TiendaReviewView => ({
            id: r.review.id,
            orderId: r.review.orderId,
            storeId: r.review.storeId,
            buyerName: r.buyerName?.split(' ')[0] || 'Comprador',
            rating: r.review.rating,
            comment: r.review.comment,
            sellerReply: r.review.sellerReply,
            createdAt: r.review.createdAt.toISOString(),
        })),
        products: productsResult.items,
    };
}

// ─────────────────────────────────────────────────────────────────────────────
// Authenticated Buyer Checkout, Orders & Trust (Mandatory Login!)
// ─────────────────────────────────────────────────────────────────────────────

export type CheckoutCartLineInput = {
    productId: string;
    variantId?: string | null;
    quantity: number;
};

export async function quoteTiendaCheckout(input: {
    storeId: string;
    items: CheckoutCartLineInput[];
    deliveryMethod: TiendaDeliveryMethod;
    buyerRegionId?: string | null;
    buyerRegionName?: string | null;
    couponCode?: string | null;
}) {
    if (!input.items.length) {
        throw new TiendaDomainError('El carrito de esta tienda está vacío.', 'EMPTY_CART', 400);
    }

    const store = await db.query.tiendaStores.findFirst({
        where: eq(tiendaStores.id, input.storeId),
    });
    if (!store || !store.isPublished || store.isSuspended) {
        throw new TiendaDomainError('Esta tienda no está disponible para recibir compras en este momento.', 'STORE_UNAVAILABLE', 409);
    }

    const productIds = [...new Set(input.items.map((i) => i.productId))];
    const products = await db
        .select()
        .from(tiendaProducts)
        .where(and(eq(tiendaProducts.storeId, store.id), inArray(tiendaProducts.id, productIds)));
    const productMap = new Map(products.map((p) => [p.id, p]));

    const variantIds = input.items.map((i) => i.variantId).filter((v): v is string => Boolean(v));
    const variants = variantIds.length
        ? await db.select().from(tiendaProductVariants).where(inArray(tiendaProductVariants.id, variantIds))
        : [];
    const variantMap = new Map(variants.map((v) => [v.id, v]));

    let subtotalClp = 0;
    const resolvedLines: Array<{
        productId: string;
        variantId: string | null;
        productSlug: string;
        title: string;
        variantTitle: string | null;
        imageUrl: string | null;
        unitPriceClp: number;
        quantity: number;
        lineTotalClp: number;
    }> = [];

    for (const item of input.items) {
        const qty = Math.max(1, Math.round(item.quantity));
        const product = productMap.get(item.productId);
        if (!product || product.status !== 'active') {
            throw new TiendaDomainError('Uno de los productos ya no está activo.', 'PRODUCT_INACTIVE', 409);
        }

        let unitPriceClp = product.priceClp;
        let availableStock = product.stock;
        let variantTitle: string | null = null;
        let imageUrl: string | null = (Array.isArray(product.images) ? product.images[0] : null) ?? null;

        if (product.hasVariants || item.variantId) {
            if (!item.variantId) {
                throw new TiendaDomainError(`Selecciona una opción para "${product.title}".`, 'VARIANT_REQUIRED', 400);
            }
            const variant = variantMap.get(item.variantId);
            if (!variant || variant.productId !== product.id || !variant.isActive) {
                throw new TiendaDomainError(`La opción seleccionada de "${product.title}" no está disponible.`, 'VARIANT_INACTIVE', 409);
            }
            unitPriceClp = variant.priceClp ?? product.priceClp;
            availableStock = variant.stock;
            variantTitle = variant.title;
            if (variant.imageUrl) imageUrl = variant.imageUrl;
        }

        if (availableStock < qty) {
            throw new TiendaDomainError(
                availableStock === 0
                    ? `"${product.title}" se quedó sin stock.`
                    : `Solo quedan ${availableStock} unidades disponibles de "${product.title}".`,
                'INSUFFICIENT_STOCK',
                409,
            );
        }

        const lineTotalClp = unitPriceClp * qty;
        subtotalClp += lineTotalClp;
        resolvedLines.push({
            productId: product.id,
            variantId: item.variantId ?? null,
            productSlug: product.slug,
            title: product.title,
            variantTitle,
            imageUrl,
            unitPriceClp,
            quantity: qty,
            lineTotalClp,
        });
    }

    let discountClp = 0;
    let appliedCoupon: typeof tiendaCoupons.$inferSelect | null = null;
    const rawCode = (input.couponCode ?? '').trim().toUpperCase();
    if (rawCode) {
        const coupon = await db.query.tiendaCoupons.findFirst({
            where: and(eq(tiendaCoupons.storeId, store.id), eq(tiendaCoupons.code, rawCode)),
        });
        if (!coupon) {
            throw new TiendaDomainError('El código de descuento no existe en esta tienda.', 'COUPON_NOT_FOUND', 404);
        }
        discountClp = calculateTiendaCouponDiscount({
            coupon: {
                isActive: coupon.isActive,
                discountType: coupon.discountType as 'percent' | 'fixed',
                discountValue: coupon.discountValue,
                minOrderClp: coupon.minOrderClp,
                maxUses: coupon.maxUses,
                usedCount: coupon.usedCount,
                startsAt: coupon.startsAt,
                endsAt: coupon.endsAt,
            },
            subtotalClp,
        });
        appliedCoupon = coupon;
    }

    const subtotalAfterDiscountClp = Math.max(0, subtotalClp - discountClp);
    const shippingConfig = normalizeShippingConfig(store.shippingConfig);
    const shippingCostClp = calculateTiendaShippingCost({
        shippingConfig,
        storeRegionId: store.regionId,
        storeRegionName: store.regionName,
        buyerRegionId: input.buyerRegionId,
        buyerRegionName: input.buyerRegionName,
        subtotalAfterDiscountClp,
        deliveryMethod: input.deliveryMethod,
    });

    const totalClp = subtotalAfterDiscountClp + shippingCostClp;

    return {
        store,
        shippingConfig,
        lines: resolvedLines,
        appliedCoupon,
        subtotalClp,
        discountClp,
        shippingCostClp,
        platformFeeClp: 0 as const,
        totalClp,
    };
}

function resolveTiendaWebhookUrl(orderNumber: string): string | undefined {
    const apiBase = (process.env.API_BASE_URL || '').trim();
    if (!apiBase) return undefined;
    try {
        const url = new URL('/api/public/tiendas/webhooks/mercadopago', apiBase.endsWith('/') ? apiBase : `${apiBase}/`);
        url.searchParams.set('order', orderNumber);
        if (process.env.NODE_ENV === 'production' && url.protocol !== 'https:') return undefined;
        return url.toString();
    } catch {
        return undefined;
    }
}

async function mapOrderRowToView(
    order: typeof tiendaOrders.$inferSelect,
    store: typeof tiendaStores.$inferSelect,
    items?: Array<typeof tiendaOrderItems.$inferSelect>,
    hasReview?: boolean,
): Promise<TiendaOrderView> {
    const resolvedItems =
        items
        ?? (await db
            .select()
            .from(tiendaOrderItems)
            .where(eq(tiendaOrderItems.orderId, order.id))
            .orderBy(asc(tiendaOrderItems.createdAt)));

    let reviewed = hasReview;
    if (reviewed === undefined) {
        const existingReview = await db.query.tiendaReviews.findFirst({
            where: eq(tiendaReviews.orderId, order.id),
        });
        reviewed = Boolean(existingReview);
    }

    return {
        id: order.id,
        orderNumber: order.orderNumber,
        storeId: store.id,
        storeSlug: store.slug,
        storeName: store.displayName,
        storeIsVerified: store.isVerified,
        buyerUserId: order.buyerUserId,
        buyerName: order.buyerName,
        buyerEmail: order.buyerEmail,
        buyerPhone: order.buyerPhone,
        buyerTaxId: order.buyerTaxId,
        billingDocument: order.billingDocument ?? null,
        status: order.status as TiendaOrderStatus,
        paymentMethod: order.paymentMethod as TiendaPaymentMethod,
        paymentStatus: order.paymentStatus,
        mpCheckoutUrl: order.mpCheckoutUrl,
        bankTransferDetails: order.bankTransferSnapshot ?? null,
        transferReference: order.transferReference,
        transferReceiptUrl: order.transferReceiptUrl,
        deliveryMethod: order.deliveryMethod as TiendaDeliveryMethod,
        shippingAddress: order.shippingAddress ?? null,
        pickupDetails: order.pickupSnapshot ?? null,
        courierName: order.courierName,
        trackingCode: order.trackingCode,
        trackingUrl: order.trackingUrl || buildChileanCourierTrackingUrl(order.courierName, order.trackingCode),
        subtotalClp: order.subtotalClp,
        discountClp: order.discountClp,
        shippingCostClp: order.shippingCostClp,
        platformFeeClp: 0,
        totalClp: order.totalClp,
        couponCode: order.couponCode,
        buyerNotes: order.buyerNotes,
        sellerNotes: order.sellerNotes,
        hasReview: Boolean(reviewed),
        items: resolvedItems.map((it) => ({
            id: it.id,
            productId: it.productId,
            variantId: it.variantId,
            productSlug: it.productSlug,
            titleSnapshot: it.titleSnapshot,
            variantSnapshot: it.variantSnapshot,
            imageSnapshot: it.imageSnapshot,
            unitPriceClp: it.unitPriceClp,
            quantity: it.quantity,
            lineTotalClp: it.lineTotalClp,
        })),
        createdAt: order.createdAt.toISOString(),
        updatedAt: order.updatedAt.toISOString(),
        paidAt: order.paidAt ? order.paidAt.toISOString() : null,
        shippedAt: order.shippedAt ? order.shippedAt.toISOString() : null,
        deliveredAt: order.deliveredAt ? order.deliveredAt.toISOString() : null,
    };
}

export async function createTiendaOrder(input: {
    buyer: { id: string; email?: string; name?: string };
    buyerAccountId?: string | null;
    storeId: string;
    items: CheckoutCartLineInput[];
    paymentMethod: TiendaPaymentMethod;
    deliveryMethod: TiendaDeliveryMethod;
    shippingAddress?: TiendaOrderShippingAddress | null;
    buyerPhone?: string | null;
    buyerTaxId?: string | null;
    billingDocument?: TiendaOrderBillingDocument | null;
    couponCode?: string | null;
    buyerNotes?: string | null;
}): Promise<TiendaOrderView> {
    if (!input.buyer?.id) {
        throw new TiendaDomainError('Debes iniciar sesión con una cuenta verificada para comprar.', 'AUTH_REQUIRED', 401);
    }

    const [buyerRow] = await db.select().from(users).where(eq(users.id, input.buyer.id)).limit(1);
    if (!buyerRow || buyerRow.status === 'suspended') {
        throw new TiendaDomainError('Tu cuenta no está habilitada para realizar compras.', 'BUYER_SUSPENDED', 403);
    }

    const quote = await quoteTiendaCheckout({
        storeId: input.storeId,
        items: input.items,
        deliveryMethod: input.deliveryMethod,
        buyerRegionId: input.shippingAddress?.regionId,
        buyerRegionName: input.shippingAddress?.regionName,
        couponCode: input.couponCode,
    });

    const { store, shippingConfig } = quote;

    // Anti-fraud: prevent self-purchases from own workspace to inflate ratings
    if (input.buyerAccountId && store.accountId === input.buyerAccountId) {
        throw new TiendaDomainError('No puedes realizar compras a tu propia tienda.', 'SELF_PURCHASE_FORBIDDEN', 400);
    }

    if (input.deliveryMethod === 'shipping' && !input.shippingAddress?.addressLine1?.trim()) {
        throw new TiendaDomainError('Ingresa una dirección de despacho válida.', 'SHIPPING_ADDRESS_REQUIRED', 400);
    }

    const mpAccessToken = input.paymentMethod === 'mercadopago' ? await getFreshStoreAccessToken(store) : null;
    if (input.paymentMethod === 'mercadopago' && !mpAccessToken) {
        throw new TiendaDomainError('Esta tienda no tiene Mercado Pago activo en este momento.', 'STORE_MP_DISABLED', 409);
    }
    if (input.paymentMethod === 'bank_transfer') {
        if (!store.isVerified) {
            throw new TiendaDomainError(
                'Por seguridad antifraude, la transferencia bancaria directa solo está habilitada en Vitrinas Verificadas con RUT.',
                'TRANSFER_REQUIRES_VERIFIED_STORE',
                403,
            );
        }
        if (!store.acceptsBankTransfer || !store.bankTransferDetails?.accountNumber) {
            throw new TiendaDomainError('Esta tienda no tiene transferencia bancaria habilitada.', 'STORE_TRANSFER_DISABLED', 409);
        }
    }
    if (input.paymentMethod === 'cash_on_pickup') {
        if (input.deliveryMethod !== 'pickup' || !store.acceptsCashOnPickup) {
            throw new TiendaDomainError('El pago al retirar solo está disponible con retiro en tienda.', 'CASH_PICKUP_DISABLED', 400);
        }
    }

    const orderNumber = generateTiendaOrderNumber();
    // Un cupón puede dejar el total en $0: no hay nada que cobrar y el pedido queda pagado.
    const nothingToCharge = input.paymentMethod === 'mercadopago' && quote.totalClp === 0;
    const initialStatus: TiendaOrderStatus =
        input.paymentMethod === 'cash_on_pickup'
            ? 'preparing'
            : nothingToCharge
                ? 'paid'
                : 'pending_payment';

    const { createdOrder, createdItems } = await db.transaction(async (tx) => {
        // Lock & decrement stock atomically
        for (const line of quote.lines) {
            const [lockedProduct] = await tx
                .select()
                .from(tiendaProducts)
                .where(eq(tiendaProducts.id, line.productId))
                .limit(1)
                .for('update');
            if (!lockedProduct || lockedProduct.status !== 'active') {
                throw new TiendaDomainError(`"${line.title}" ya no está disponible.`, 'PRODUCT_INACTIVE', 409);
            }

            if (line.variantId) {
                const [lockedVariant] = await tx
                    .select()
                    .from(tiendaProductVariants)
                    .where(eq(tiendaProductVariants.id, line.variantId))
                    .limit(1)
                    .for('update');
                if (!lockedVariant || lockedVariant.stock < line.quantity) {
                    throw new TiendaDomainError(`Stock insuficiente para "${line.title} (${line.variantTitle})".`, 'INSUFFICIENT_STOCK', 409);
                }
                await tx
                    .update(tiendaProductVariants)
                    .set({
                        stock: sql`${tiendaProductVariants.stock} - ${line.quantity}`,
                        updatedAt: new Date(),
                    })
                    .where(eq(tiendaProductVariants.id, line.variantId));
            } else {
                if (lockedProduct.stock < line.quantity) {
                    throw new TiendaDomainError(`Stock insuficiente para "${line.title}".`, 'INSUFFICIENT_STOCK', 409);
                }
            }

            await tx
                .update(tiendaProducts)
                .set({
                    stock: sql`GREATEST(0, ${tiendaProducts.stock} - ${line.quantity})`,
                    salesCount: sql`${tiendaProducts.salesCount} + ${line.quantity}`,
                    updatedAt: new Date(),
                })
                .where(eq(tiendaProducts.id, line.productId));
        }

        if (quote.appliedCoupon) {
            // El máximo se comprueba al descontarlo: dos compras a la vez no pueden pasarse.
            const [reserved] = await tx
                .update(tiendaCoupons)
                .set({
                    usedCount: sql`${tiendaCoupons.usedCount} + 1`,
                    updatedAt: new Date(),
                })
                .where(and(
                    eq(tiendaCoupons.id, quote.appliedCoupon.id),
                    sql`(${tiendaCoupons.maxUses} IS NULL OR ${tiendaCoupons.usedCount} < ${tiendaCoupons.maxUses})`,
                ))
                .returning({ id: tiendaCoupons.id });
            if (!reserved) {
                throw new TiendaDomainError('Este cupón ya alcanzó su máximo de usos.', 'COUPON_EXHAUSTED', 409);
            }
        }

        const [orderRow] = await tx
            .insert(tiendaOrders)
            .values({
                orderNumber,
                storeId: store.id,
                buyerUserId: buyerRow.id,
                buyerName: buyerRow.name,
                buyerEmail: buyerRow.email,
                buyerPhone: input.buyerPhone?.trim() || buyerRow.phone || null,
                buyerTaxId: input.buyerTaxId?.trim() || input.billingDocument?.taxId?.trim() || null,
                billingDocument: input.billingDocument ?? { type: 'boleta' },
                status: initialStatus,
                paymentMethod: input.paymentMethod,
                paymentStatus: input.paymentMethod === 'cash_on_pickup' ? 'pay_on_pickup' : nothingToCharge ? 'approved' : 'pending',
                paidAt: nothingToCharge ? new Date() : null,
                bankTransferSnapshot: input.paymentMethod === 'bank_transfer' ? store.bankTransferDetails : null,
                deliveryMethod: input.deliveryMethod,
                shippingAddress: input.deliveryMethod === 'shipping' ? (input.shippingAddress ?? null) : null,
                pickupSnapshot:
                    input.deliveryMethod === 'pickup'
                        ? {
                            addressLabel: shippingConfig.pickupAddressLabel,
                            communeName: shippingConfig.pickupCommuneName ?? store.communeName,
                            regionName: shippingConfig.pickupRegionName ?? store.regionName,
                            instructions: shippingConfig.pickupInstructions,
                        }
                        : null,
                subtotalClp: quote.subtotalClp,
                discountClp: quote.discountClp,
                shippingCostClp: quote.shippingCostClp,
                platformFeeClp: 0,
                totalClp: quote.totalClp,
                couponId: quote.appliedCoupon?.id ?? null,
                couponCode: quote.appliedCoupon?.code ?? null,
                buyerNotes: input.buyerNotes?.trim() || null,
            })
            .returning();

        const insertedItems = await tx
            .insert(tiendaOrderItems)
            .values(
                quote.lines.map((line) => ({
                    orderId: orderRow!.id,
                    productId: line.productId,
                    variantId: line.variantId,
                    productSlug: line.productSlug,
                    titleSnapshot: line.title,
                    variantSnapshot: line.variantTitle,
                    imageSnapshot: line.imageUrl,
                    unitPriceClp: line.unitPriceClp,
                    quantity: line.quantity,
                    lineTotalClp: line.lineTotalClp,
                })),
            )
            .returning();

        return { createdOrder: orderRow!, createdItems: insertedItems };
    });

    let finalOrder = createdOrder;

    // Direct-to-seller Mercado Pago Checkout Pro (0% Simple fee!)
    if (mpAccessToken && !nothingToCharge) {
        const appOrigin = resolveTiendasAppOrigin();
        const orderUrl = `${appOrigin}/panel/compras/${encodeURIComponent(createdOrder.id)}`;
        try {
            const preference = await createCheckoutPreference({
                externalReference: createdOrder.id,
                title: `Pedido ${createdOrder.orderNumber} · ${store.displayName}`,
                description: `${quote.lines.length} producto(s) en ${store.displayName}`,
                amount: quote.totalClp,
                currencyId: 'CLP',
                payerEmail: buyerRow.email,
                payerName: buyerRow.name,
                backUrls: {
                    success: `${orderUrl}?checkout=success`,
                    failure: `${orderUrl}?checkout=failure`,
                    pending: `${orderUrl}?checkout=pending`,
                },
                metadata: {
                    vertical: 'simpletiendas',
                    orderId: createdOrder.id,
                    orderNumber: createdOrder.orderNumber,
                    storeId: store.id,
                    platformFee: 0,
                },
                accessToken: mpAccessToken,
                expiresAt: new Date(createdOrder.createdAt.getTime() + TIENDA_PAYMENT_WINDOWS_MS.mercadopagoLink),
                signal: AbortSignal.timeout(15_000),
                notificationUrl: resolveTiendaWebhookUrl(createdOrder.orderNumber),
            });
            const checkoutUrl = resolveMercadoPagoPreferenceCheckoutUrl(preference);
            if (!checkoutUrl) throw new Error('Mercado Pago no devolvió un enlace de pago.');
            const [updated] = await db
                .update(tiendaOrders)
                .set({
                    mpPreferenceId: preference.id,
                    mpCheckoutUrl: checkoutUrl,
                    updatedAt: new Date(),
                })
                .where(eq(tiendaOrders.id, createdOrder.id))
                .returning();
            if (updated) finalOrder = updated;
        } catch (err) {
            logger.error('[simpletiendas] Failed to create Mercado Pago preference', err);
            await discardUnpayableOrder(createdOrder.id);
            throw new TiendaDomainError(
                'No pudimos iniciar el pago con Mercado Pago. No se hizo ningún cobro y tus productos siguen en la bolsa. Inténtalo de nuevo en unos minutos.',
                'MP_CHECKOUT_FAILED',
                502,
            );
        }
    }

    void sendTiendaOrderCreatedEmails({
        orderId: finalOrder.id,
        orderNumber: finalOrder.orderNumber,
        storeName: store.displayName,
        sellerEmail: store.contactEmail,
        buyerName: buyerRow.name,
        buyerEmail: buyerRow.email,
        totalClp: finalOrder.totalClp,
        paymentMethod: finalOrder.paymentMethod,
        deliveryMethod: finalOrder.deliveryMethod,
    });

    return mapOrderRowToView(finalOrder, store, createdItems, false);
}

export async function handleTiendaMercadoPagoWebhook(input: {
    orderNumber?: string | null;
    paymentId?: string | null;
}): Promise<{ ok: boolean; updated: boolean }> {
    const paymentId = (input.paymentId ?? '').trim();
    if (!paymentId) return { ok: true, updated: false };

    let order: typeof tiendaOrders.$inferSelect | undefined;
    if (input.orderNumber?.trim()) {
        order = await db.query.tiendaOrders.findFirst({
            where: eq(tiendaOrders.orderNumber, input.orderNumber.trim()),
        });
    }
    if (!order) {
        order = await db.query.tiendaOrders.findFirst({
            where: eq(tiendaOrders.mpPaymentId, paymentId),
        });
    }
    if (!order) return { ok: true, updated: false };

    const store = await db.query.tiendaStores.findFirst({
        where: eq(tiendaStores.id, order.storeId),
    });
    const accessToken = store ? await getFreshStoreAccessToken(store) : null;
    if (!store || !accessToken) return { ok: true, updated: false };

    const payment = await getPaymentById(paymentId, { accessToken });
    return applyMercadoPagoPayment(order.id, store, paymentId, payment);
}

export async function listBuyerOrders(buyerUserId: string): Promise<TiendaOrderView[]> {
    const rows = await db
        .select({
            order: tiendaOrders,
            store: tiendaStores,
        })
        .from(tiendaOrders)
        .innerJoin(tiendaStores, eq(tiendaOrders.storeId, tiendaStores.id))
        .where(eq(tiendaOrders.buyerUserId, buyerUserId))
        .orderBy(desc(tiendaOrders.createdAt))
        .limit(50);

    return Promise.all(rows.map((r) => mapOrderRowToView(r.order, r.store)));
}

export async function getBuyerOrderDetail(buyerUserId: string, orderId: string): Promise<TiendaOrderView | null> {
    const rows = await db
        .select({
            order: tiendaOrders,
            store: tiendaStores,
        })
        .from(tiendaOrders)
        .innerJoin(tiendaStores, eq(tiendaOrders.storeId, tiendaStores.id))
        .where(and(eq(tiendaOrders.id, orderId), eq(tiendaOrders.buyerUserId, buyerUserId)))
        .limit(1);

    const row = rows[0];
    if (!row) return null;
    return mapOrderRowToView(row.order, row.store);
}

export async function submitOrderTransferProof(input: {
    buyerUserId: string;
    orderId: string;
    transferReference: string;
    transferReceiptUrl?: string | null;
}): Promise<TiendaOrderView> {
    const order = await db.query.tiendaOrders.findFirst({
        where: and(eq(tiendaOrders.id, input.orderId), eq(tiendaOrders.buyerUserId, input.buyerUserId)),
    });
    if (!order) throw new TiendaDomainError('Pedido no encontrado.', 'ORDER_NOT_FOUND', 404);
    if (order.paymentMethod !== 'bank_transfer') {
        throw new TiendaDomainError('Este pedido no utiliza transferencia bancaria.', 'INVALID_PAYMENT_METHOD', 400);
    }
    const proofClosedError = () => new TiendaDomainError(
        'Este pedido ya no está esperando una transferencia. Si ya pagaste, escríbele a la tienda.',
        'ORDER_NOT_AWAITING_TRANSFER',
        409,
    );
    if (!['pending_payment', 'awaiting_transfer_review'].includes(order.status)) throw proofClosedError();

    const [updated] = await db
        .update(tiendaOrders)
        .set({
            transferReference: input.transferReference.trim(),
            transferReceiptUrl: input.transferReceiptUrl?.trim() || order.transferReceiptUrl,
            status: order.status === 'pending_payment' ? 'awaiting_transfer_review' : order.status,
            paymentStatus: 'in_review',
            updatedAt: new Date(),
        })
        .where(and(eq(tiendaOrders.id, order.id), eq(tiendaOrders.status, order.status)))
        .returning();
    if (!updated) throw proofClosedError();

    const store = await db.query.tiendaStores.findFirst({ where: eq(tiendaStores.id, order.storeId) });
    if (store) {
        void sendTiendaTransferProofEmail({
            orderNumber: order.orderNumber,
            storeName: store.displayName,
            sellerEmail: store.contactEmail,
            buyerName: order.buyerName,
            transferReference: input.transferReference.trim(),
            totalClp: order.totalClp,
        });
    }
    return mapOrderRowToView(updated!, store!);
}

export async function confirmBuyerOrderDelivery(buyerUserId: string, orderId: string): Promise<TiendaOrderView> {
    const order = await db.query.tiendaOrders.findFirst({
        where: and(eq(tiendaOrders.id, orderId), eq(tiendaOrders.buyerUserId, buyerUserId)),
    });
    if (!order) throw new TiendaDomainError('Pedido no encontrado.', 'ORDER_NOT_FOUND', 404);
    if (!['paid', 'preparing', 'shipped', 'ready_for_pickup'].includes(order.status)) {
        throw new TiendaDomainError('Este pedido no puede marcarse como recibido en su estado actual.', 'INVALID_ORDER_STATE', 409);
    }

    const now = new Date();
    const [updated] = await db.transaction(async (tx) => {
        const [row] = await tx
            .update(tiendaOrders)
            .set({
                status: 'delivered',
                deliveredAt: now,
                paymentStatus: order.paymentMethod === 'cash_on_pickup' ? 'approved' : order.paymentStatus,
                paidAt: order.paidAt ?? now,
                updatedAt: now,
            })
            .where(eq(tiendaOrders.id, order.id))
            .returning();

        await tx
            .update(tiendaStores)
            .set({
                completedOrdersCount: sql`${tiendaStores.completedOrdersCount} + 1`,
                updatedAt: now,
            })
            .where(eq(tiendaStores.id, order.storeId));

        return [row!];
    });

    const store = await db.query.tiendaStores.findFirst({ where: eq(tiendaStores.id, order.storeId) });
    if (store) {
        void sendTiendaOrderStatusEmailToBuyer({
            orderId: order.id,
            orderNumber: order.orderNumber,
            storeName: store.displayName,
            buyerName: order.buyerName,
            buyerEmail: order.buyerEmail,
            newStatus: 'delivered',
        });
    }
    return mapOrderRowToView(updated!, store!);
}

export async function createOrderVerifiedReview(input: {
    buyerUserId: string;
    orderId: string;
    rating: number;
    comment?: string | null;
}) {
    const order = await db.query.tiendaOrders.findFirst({
        where: and(eq(tiendaOrders.id, input.orderId), eq(tiendaOrders.buyerUserId, input.buyerUserId)),
    });
    if (!order) throw new TiendaDomainError('Pedido no encontrado.', 'ORDER_NOT_FOUND', 404);
    if (order.status !== 'delivered') {
        throw new TiendaDomainError('Solo puedes calificar pedidos que ya fueron entregados.', 'ORDER_NOT_DELIVERED', 409);
    }

    const existing = await db.query.tiendaReviews.findFirst({
        where: eq(tiendaReviews.orderId, order.id),
    });
    if (existing) {
        throw new TiendaDomainError('Ya dejaste una calificación verificada para este pedido.', 'REVIEW_EXISTS', 409);
    }

    const rating = Math.min(5, Math.max(1, Math.round(input.rating)));

    return db.transaction(async (tx) => {
        const [review] = await tx
            .insert(tiendaReviews)
            .values({
                orderId: order.id,
                storeId: order.storeId,
                buyerUserId: input.buyerUserId,
                rating,
                comment: input.comment?.trim() || null,
            })
            .returning();

        const [stats] = await tx
            .select({
                avg: sql<string>`ROUND(AVG(${tiendaReviews.rating})::numeric, 2)::text`,
                cnt: sql<number>`COUNT(*)::int`,
            })
            .from(tiendaReviews)
            .where(eq(tiendaReviews.storeId, order.storeId));

        await tx
            .update(tiendaStores)
            .set({
                ratingAvg: stats?.avg ?? '5.00',
                ratingCount: stats?.cnt ?? 1,
                updatedAt: new Date(),
            })
            .where(eq(tiendaStores.id, order.storeId));

        return review!;
    });
}

export async function askProductQuestion(userId: string, productId: string, question: string) {
    const product = await db.query.tiendaProducts.findFirst({
        where: and(eq(tiendaProducts.id, productId), eq(tiendaProducts.status, 'active')),
    });
    if (!product) throw new TiendaDomainError('Producto no disponible.', 'PRODUCT_NOT_FOUND', 404);

    const [created] = await db
        .insert(tiendaProductQuestions)
        .values({
            productId: product.id,
            storeId: product.storeId,
            authorUserId: userId,
            question: question.trim(),
        })
        .returning();
    return created!;
}

export async function toggleFavoriteProduct(userId: string, productId: string): Promise<{ saved: boolean }> {
    const existing = await db.query.tiendaFavorites.findFirst({
        where: and(eq(tiendaFavorites.userId, userId), eq(tiendaFavorites.productId, productId)),
    });
    if (existing) {
        await db.delete(tiendaFavorites).where(eq(tiendaFavorites.id, existing.id));
        return { saved: false };
    }
    const product = await db.query.tiendaProducts.findFirst({
        where: eq(tiendaProducts.id, productId),
    });
    await db
        .insert(tiendaFavorites)
        .values({
            userId,
            productId,
            savedPriceClp: product?.priceClp ?? null,
        })
        .onConflictDoNothing();
    return { saved: true };
}

export async function listBuyerFavorites(
    userId: string,
): Promise<Array<TiendaProductCardView & { savedPriceClp?: number | null }>> {
    const rows = await db
        .select({
            savedPriceClp: tiendaFavorites.savedPriceClp,
            product: tiendaProducts,
            store: tiendaStores,
            category: tiendaCategories,
        })
        .from(tiendaFavorites)
        .innerJoin(tiendaProducts, eq(tiendaFavorites.productId, tiendaProducts.id))
        .innerJoin(tiendaStores, eq(tiendaProducts.storeId, tiendaStores.id))
        .leftJoin(tiendaCategories, eq(tiendaProducts.categoryId, tiendaCategories.id))
        .where(and(eq(tiendaFavorites.userId, userId), eq(tiendaStores.isSuspended, false)))
        .orderBy(desc(tiendaFavorites.createdAt));

    return rows.map((r) => ({
        ...mapProductCard(r.product, r.store, r.category),
        savedPriceClp: r.savedPriceClp ?? null,
    }));
}

async function notifyFavoriteWatchersOnProductChange(input: {
    storeName: string;
    productId: string;
    productTitle: string;
    productSlug: string;
    oldPriceClp: number;
    newPriceClp: number;
    oldStock: number;
    newStock: number;
    newStatus: string;
}) {
    if (input.newStatus !== 'active') return;
    const isPriceDrop = input.newPriceClp > 0 && input.newPriceClp < input.oldPriceClp;
    const isBackInStock = input.oldStock <= 0 && input.newStock > 0;
    if (!isPriceDrop && !isBackInStock) return;

    const watchers = await db
        .select({
            userId: tiendaFavorites.userId,
            email: users.email,
        })
        .from(tiendaFavorites)
        .innerJoin(users, eq(tiendaFavorites.userId, users.id))
        .where(eq(tiendaFavorites.productId, input.productId))
        .limit(100);

    if (!watchers.length) return;
    const alertType: 'price_drop' | 'back_in_stock' = isPriceDrop ? 'price_drop' : 'back_in_stock';

    await db.insert(tiendaFavoriteAlerts).values(
        watchers.map((w) => ({
            userId: w.userId,
            productId: input.productId,
            alertType,
            oldPriceClp: input.oldPriceClp,
            newPriceClp: input.newPriceClp,
        })),
    );

    for (const w of watchers) {
        void sendTiendaFavoriteAlertEmail({
            recipientEmail: w.email,
            productTitle: input.productTitle,
            productSlug: input.productSlug,
            storeName: input.storeName,
            alertType,
            oldPriceClp: input.oldPriceClp,
            newPriceClp: input.newPriceClp,
        });
    }
}

export async function createAntiFraudReport(input: {
    reporterUserId: string;
    targetType: 'product' | 'store' | 'order';
    storeId?: string | null;
    productId?: string | null;
    orderId?: string | null;
    reason: string;
    details?: string | null;
}) {
    const [report] = await db
        .insert(tiendaReports)
        .values({
            reporterUserId: input.reporterUserId,
            targetType: input.targetType,
            storeId: input.storeId ?? null,
            productId: input.productId ?? null,
            orderId: input.orderId ?? null,
            reason: input.reason.trim(),
            details: input.details?.trim() || null,
            status: 'open',
        })
        .returning();
    return report!;
}

// ─────────────────────────────────────────────────────────────────────────────
// Seller Panel Operations
// ─────────────────────────────────────────────────────────────────────────────

export async function getSellerStoreWorkspace(accountId: string, userId: string) {
    const [store, plan] = await Promise.all([
        ensureDefaultTiendaStore(accountId, userId),
        resolveEffectiveTiendaPlan(accountId),
    ]);
    return {
        store: {
            ...mapStoreToSummaryView(store),
            contactEmail: store.contactEmail,
            contactPhone: store.contactPhone,
            whatsapp: store.whatsapp,
            legalName: store.legalName,
            taxId: store.taxId,
            isPublished: store.isPublished,
            isSuspended: store.isSuspended,
            verificationStatus: store.verificationStatus,
            bankTransferDetails: store.bankTransferDetails ?? null,
        },
        plan,
    };
}

export async function updateSellerStoreProfile(
    accountId: string,
    userId: string,
    input: {
        displayName: string;
        slug?: string;
        bio?: string | null;
        logoUrl?: string | null;
        bannerUrl?: string | null;
        contactEmail?: string | null;
        contactPhone?: string | null;
        whatsapp?: string | null;
        legalName?: string | null;
        taxId?: string | null;
        communeId?: string | null;
        communeName?: string | null;
        regionId?: string | null;
        regionName?: string | null;
        isPublished?: boolean;
        acceptsBankTransfer?: boolean;
        bankTransferDetails?: TiendaBankTransferDetails | null;
        acceptsCashOnPickup?: boolean;
        shippingConfig?: Partial<TiendaShippingConfig>;
        requestVerification?: boolean;
    },
) {
    const store = await ensureDefaultTiendaStore(accountId, userId);
    let nextSlug = store.slug;
    if (input.slug && slugifyTiendaText(input.slug) !== store.slug) {
        const candidate = slugifyTiendaText(input.slug);
        const collision = await db.query.tiendaStores.findFirst({
            where: eq(tiendaStores.slug, candidate),
        });
        if (collision && collision.id !== store.id) {
            throw new TiendaDomainError('Ese enlace de tienda ya está ocupado. Prueba con otro.', 'SLUG_TAKEN', 409);
        }
        nextSlug = candidate;
    }

    let nextVerificationStatus = store.verificationStatus;
    if (input.requestVerification) {
        const taxId = (input.taxId ?? store.taxId ?? '').trim();
        const legalName = (input.legalName ?? store.legalName ?? '').trim();
        if (!taxId || !legalName) {
            throw new TiendaDomainError('Ingresa RUT y razón social / nombre legal para solicitar verificación.', 'VERIFICATION_DATA_MISSING', 400);
        }
        if (store.verificationStatus !== 'verified') {
            nextVerificationStatus = 'pending';
        }
    }

    if (input.acceptsBankTransfer === true && !store.isVerified) {
        throw new TiendaDomainError(
            'Por seguridad antifraude, la transferencia bancaria directa solo se habilita en Vitrinas Verificadas con RUT. Solicita tu verificación o cobra con Mercado Pago.',
            'TRANSFER_REQUIRES_VERIFICATION',
            403,
        );
    }

    const [updated] = await db
        .update(tiendaStores)
        .set({
            displayName: input.displayName.trim(),
            slug: nextSlug,
            bio: input.bio !== undefined ? (input.bio?.trim() || null) : store.bio,
            logoUrl: input.logoUrl !== undefined ? (input.logoUrl?.trim() || null) : store.logoUrl,
            bannerUrl: input.bannerUrl !== undefined ? (input.bannerUrl?.trim() || null) : store.bannerUrl,
            contactEmail: input.contactEmail !== undefined ? (input.contactEmail?.trim() || null) : store.contactEmail,
            contactPhone: input.contactPhone !== undefined ? (input.contactPhone?.trim() || null) : store.contactPhone,
            whatsapp: input.whatsapp !== undefined ? (input.whatsapp?.trim() || null) : store.whatsapp,
            legalName: input.legalName !== undefined ? (input.legalName?.trim() || null) : store.legalName,
            taxId: input.taxId !== undefined ? (input.taxId?.trim() || null) : store.taxId,
            communeId: input.communeId !== undefined ? input.communeId : store.communeId,
            communeName: input.communeName !== undefined ? input.communeName : store.communeName,
            regionId: input.regionId !== undefined ? input.regionId : store.regionId,
            regionName: input.regionName !== undefined ? input.regionName : store.regionName,
            isPublished: input.isPublished ?? store.isPublished,
            acceptsBankTransfer: store.isVerified ? (input.acceptsBankTransfer ?? store.acceptsBankTransfer) : false,
            bankTransferDetails:
                input.bankTransferDetails !== undefined ? input.bankTransferDetails : store.bankTransferDetails,
            acceptsCashOnPickup: input.acceptsCashOnPickup ?? store.acceptsCashOnPickup,
            shippingConfig: input.shippingConfig
                ? normalizeShippingConfig({ ...store.shippingConfig, ...input.shippingConfig })
                : normalizeShippingConfig(store.shippingConfig),
            verificationStatus: nextVerificationStatus,
            updatedAt: new Date(),
        })
        .where(eq(tiendaStores.id, store.id))
        .returning();

    return updated!;
}

export type UpsertSellerProductInput = {
    title: string;
    description?: string;
    categoryId?: string | null;
    collectionId?: string | null;
    condition?: TiendaProductCondition;
    status?: TiendaProductStatus;
    priceClp: number;
    compareAtPriceClp?: number | null;
    stock: number;
    sku?: string | null;
    images?: string[];
    videoUrl?: string | null;
    attributes?: Record<string, string>;
    variants?: Array<{
        id?: string;
        title: string;
        options?: Record<string, string>;
        sku?: string | null;
        priceClp?: number | null;
        stock: number;
        imageUrl?: string | null;
        isActive?: boolean;
    }>;
};

export async function listSellerProducts(accountId: string, userId: string) {
    const store = await ensureDefaultTiendaStore(accountId, userId);
    const rows = await db
        .select({
            product: tiendaProducts,
            category: tiendaCategories,
        })
        .from(tiendaProducts)
        .leftJoin(tiendaCategories, eq(tiendaProducts.categoryId, tiendaCategories.id))
        .where(eq(tiendaProducts.storeId, store.id))
        .orderBy(desc(tiendaProducts.updatedAt));

    return rows.map((r) => ({
        ...mapProductCard(r.product, store, r.category),
        sku: r.product.sku,
        viewsCount: r.product.viewsCount,
        salesCount: r.product.salesCount,
        updatedAt: r.product.updatedAt.toISOString(),
    }));
}

export async function createSellerProduct(accountId: string, userId: string, input: UpsertSellerProductInput) {
    const [store, plan] = await Promise.all([
        ensureDefaultTiendaStore(accountId, userId),
        resolveEffectiveTiendaPlan(accountId),
    ]);

    const [{ activeCount }] = await db
        .select({ activeCount: sql<number>`count(*)::int` })
        .from(tiendaProducts)
        .where(and(eq(tiendaProducts.storeId, store.id), eq(tiendaProducts.status, 'active')));

    const images = (input.images ?? []).map((u) => u.trim()).filter(Boolean);
    const variants = input.variants ?? [];
    const hasVariants = variants.length > 0;
    const targetStatus = input.status ?? 'active';

    const entitlement = evaluateTiendaPlanEntitlement({
        plan,
        currentActiveProducts: activeCount,
        isActivatingNewProduct: targetStatus === 'active',
        imagesCount: images.length,
        hasVariants,
    });
    if (!entitlement.ok) {
        throw new TiendaDomainError(entitlement.message, entitlement.code, 403);
    }

    const slug = await generateUniqueProductSlug(input.title);
    const computedStock = hasVariants
        ? variants.reduce((sum, v) => sum + Math.max(0, Math.round(v.stock)), 0)
        : Math.max(0, Math.round(input.stock));

    return db.transaction(async (tx) => {
        const [product] = await tx
            .insert(tiendaProducts)
            .values({
                storeId: store.id,
                accountId,
                categoryId: input.categoryId || null,
                collectionId: input.collectionId || null,
                createdByUserId: userId,
                slug,
                title: input.title.trim(),
                description: (input.description ?? '').trim(),
                condition: input.condition ?? 'new',
                status: targetStatus,
                priceClp: Math.max(0, Math.round(input.priceClp)),
                compareAtPriceClp: input.compareAtPriceClp ? Math.max(0, Math.round(input.compareAtPriceClp)) : null,
                stock: computedStock,
                sku: input.sku?.trim() || null,
                hasVariants,
                images,
                videoUrl: input.videoUrl?.trim() || null,
                attributes: input.attributes ?? {},
            })
            .returning();

        if (hasVariants) {
            await tx.insert(tiendaProductVariants).values(
                variants.map((v, idx) => ({
                    productId: product!.id,
                    title: v.title.trim(),
                    options: v.options ?? {},
                    sku: v.sku?.trim() || null,
                    priceClp: v.priceClp != null ? Math.max(0, Math.round(v.priceClp)) : null,
                    stock: Math.max(0, Math.round(v.stock)),
                    imageUrl: v.imageUrl?.trim() || null,
                    isActive: v.isActive ?? true,
                    sortOrder: idx,
                })),
            );
        }

        return product!;
    });
}

export async function updateSellerProduct(
    accountId: string,
    userId: string,
    productId: string,
    input: UpsertSellerProductInput,
) {
    const [store, plan] = await Promise.all([
        ensureDefaultTiendaStore(accountId, userId),
        resolveEffectiveTiendaPlan(accountId),
    ]);

    const existing = await db.query.tiendaProducts.findFirst({
        where: and(eq(tiendaProducts.id, productId), eq(tiendaProducts.storeId, store.id)),
    });
    if (!existing) throw new TiendaDomainError('Producto no encontrado.', 'PRODUCT_NOT_FOUND', 404);

    const [{ activeCount }] = await db
        .select({ activeCount: sql<number>`count(*)::int` })
        .from(tiendaProducts)
        .where(and(eq(tiendaProducts.storeId, store.id), eq(tiendaProducts.status, 'active')));

    const images = (input.images ?? existing.images ?? []).map((u: string) => u.trim()).filter(Boolean);
    const variants = input.variants ?? [];
    const hasVariants = variants.length > 0;
    const targetStatus = input.status ?? (existing.status as TiendaProductStatus);

    const entitlement = evaluateTiendaPlanEntitlement({
        plan,
        currentActiveProducts: activeCount,
        isActivatingNewProduct: existing.status !== 'active' && targetStatus === 'active',
        imagesCount: images.length,
        hasVariants,
    });
    if (!entitlement.ok) {
        throw new TiendaDomainError(entitlement.message, entitlement.code, 403);
    }

    const computedStock = hasVariants
        ? variants.reduce((sum, v) => sum + Math.max(0, Math.round(v.stock)), 0)
        : Math.max(0, Math.round(input.stock));

    const updatedProduct = await db.transaction(async (tx) => {
        const [updated] = await tx
            .update(tiendaProducts)
            .set({
                categoryId: input.categoryId !== undefined ? (input.categoryId || null) : existing.categoryId,
                collectionId: input.collectionId !== undefined ? (input.collectionId || null) : existing.collectionId,
                title: input.title.trim(),
                description: (input.description ?? existing.description).trim(),
                condition: input.condition ?? (existing.condition as TiendaProductCondition),
                status: targetStatus,
                priceClp: Math.max(0, Math.round(input.priceClp)),
                compareAtPriceClp:
                    input.compareAtPriceClp !== undefined
                        ? (input.compareAtPriceClp ? Math.max(0, Math.round(input.compareAtPriceClp)) : null)
                        : existing.compareAtPriceClp,
                stock: computedStock,
                sku: input.sku !== undefined ? (input.sku?.trim() || null) : existing.sku,
                hasVariants,
                images,
                videoUrl: input.videoUrl !== undefined ? (input.videoUrl?.trim() || null) : existing.videoUrl,
                attributes: input.attributes ?? existing.attributes,
                updatedAt: new Date(),
            })
            .where(eq(tiendaProducts.id, existing.id))
            .returning();

        if (input.variants !== undefined) {
            await tx.delete(tiendaProductVariants).where(eq(tiendaProductVariants.productId, existing.id));
            if (hasVariants) {
                await tx.insert(tiendaProductVariants).values(
                    variants.map((v, idx) => ({
                        productId: existing.id,
                        title: v.title.trim(),
                        options: v.options ?? {},
                        sku: v.sku?.trim() || null,
                        priceClp: v.priceClp != null ? Math.max(0, Math.round(v.priceClp)) : null,
                        stock: Math.max(0, Math.round(v.stock)),
                        imageUrl: v.imageUrl?.trim() || null,
                        isActive: v.isActive ?? true,
                        sortOrder: idx,
                    })),
                );
            }
        }

        return updated!;
    });

    void notifyFavoriteWatchersOnProductChange({
        storeName: store.displayName,
        productId: existing.id,
        productTitle: updatedProduct.title,
        productSlug: updatedProduct.slug,
        oldPriceClp: existing.priceClp,
        newPriceClp: updatedProduct.priceClp,
        oldStock: existing.stock,
        newStock: updatedProduct.stock,
        newStatus: updatedProduct.status,
    });

    return updatedProduct;
}

export async function quickUpdateSellerProduct(
    accountId: string,
    userId: string,
    productId: string,
    patch: { priceClp?: number; stock?: number; status?: TiendaProductStatus },
) {
    const [store, plan] = await Promise.all([
        ensureDefaultTiendaStore(accountId, userId),
        resolveEffectiveTiendaPlan(accountId),
    ]);
    const existing = await db.query.tiendaProducts.findFirst({
        where: and(eq(tiendaProducts.id, productId), eq(tiendaProducts.storeId, store.id)),
    });
    if (!existing) throw new TiendaDomainError('Producto no encontrado.', 'PRODUCT_NOT_FOUND', 404);

    if (patch.status === 'active' && existing.status !== 'active') {
        const [{ activeCount }] = await db
            .select({ activeCount: sql<number>`count(*)::int` })
            .from(tiendaProducts)
            .where(and(eq(tiendaProducts.storeId, store.id), eq(tiendaProducts.status, 'active')));
        const checkResult = evaluateTiendaPlanEntitlement({
            plan,
            currentActiveProducts: activeCount,
            isActivatingNewProduct: true,
            imagesCount: Array.isArray(existing.images) ? existing.images.length : 0,
            hasVariants: existing.hasVariants,
        });
        if (!checkResult.ok) {
            throw new TiendaDomainError(checkResult.message, checkResult.code, 403);
        }
    }

    const [updated] = await db
        .update(tiendaProducts)
        .set({
            ...(patch.priceClp !== undefined ? { priceClp: Math.max(0, Math.round(patch.priceClp)) } : {}),
            ...(patch.stock !== undefined ? { stock: Math.max(0, Math.round(patch.stock)) } : {}),
            ...(patch.status !== undefined ? { status: patch.status } : {}),
            updatedAt: new Date(),
        })
        .where(eq(tiendaProducts.id, existing.id))
        .returning();

    void notifyFavoriteWatchersOnProductChange({
        storeName: store.displayName,
        productId: existing.id,
        productTitle: updated!.title,
        productSlug: updated!.slug,
        oldPriceClp: existing.priceClp,
        newPriceClp: updated!.priceClp,
        oldStock: existing.stock,
        newStock: updated!.stock,
        newStatus: updated!.status,
    });

    return updated!;
}

export async function importSellerProductsCsv(
    accountId: string,
    userId: string,
    csvText: string,
    options?: { priceAdjustmentPct?: number; dryRun?: boolean },
) {
    const plan = await resolveEffectiveTiendaPlan(accountId);
    if (!plan.csvImportEnabled && !options?.dryRun) {
        throw new TiendaDomainError('La importación masiva de catálogo está disponible desde el Plan Pro.', 'CSV_REQUIRES_PRO', 403);
    }

    const parsed = parseExternalCatalogProducts(csvText, options?.priceAdjustmentPct ?? 0);
    if (!parsed.items.length && !options?.dryRun) {
        throw new TiendaDomainError(
            parsed.errors[0] || 'El archivo no contiene productos válidos (soporta Shopify, Mercado Libre y CSV Simple).',
            'EMPTY_CSV',
            400,
        );
    }

    if (options?.dryRun) {
        return {
            detectedFormat: parsed.detectedFormat,
            imported: 0,
            totalDetected: parsed.items.length,
            previewItems: parsed.items.slice(0, 30),
            errors: parsed.errors,
            requiresProUpgrade: !plan.csvImportEnabled,
        };
    }

    let imported = 0;
    const importErrors: string[] = [...parsed.errors];
    for (let idx = 0; idx < Math.min(parsed.items.length, 200); idx += 1) {
        const item = parsed.items[idx]!;
        try {
            await createSellerProduct(accountId, userId, {
                title: item.title,
                priceClp: item.adjustedPriceClp,
                compareAtPriceClp: item.compareAtPriceClp,
                stock: item.stock,
                description: item.description,
                sku: item.sku,
                condition: item.condition,
                images: item.images.slice(0, plan.maxImagesPerProduct),
                variants: plan.variantsEnabled ? item.variants : [],
            });
            imported += 1;
        } catch (err) {
            importErrors.push(`Producto "${item.title}": ${err instanceof Error ? err.message : 'Error al importar'}`);
        }
    }

    return {
        detectedFormat: parsed.detectedFormat,
        imported,
        totalDetected: parsed.items.length,
        errors: importErrors,
    };
}

export async function listSellerOrders(accountId: string, userId: string, statusFilter?: string): Promise<TiendaOrderView[]> {
    const store = await ensureDefaultTiendaStore(accountId, userId);
    const conditions = [eq(tiendaOrders.storeId, store.id)];
    if (statusFilter && statusFilter !== 'all') {
        conditions.push(eq(tiendaOrders.status, statusFilter));
    }

    const rows = await db
        .select()
        .from(tiendaOrders)
        .where(and(...conditions))
        .orderBy(desc(tiendaOrders.createdAt))
        .limit(100);

    return Promise.all(rows.map((order) => mapOrderRowToView(order, store)));
}

export async function updateSellerOrderStatus(
    accountId: string,
    userId: string,
    orderId: string,
    input: {
        action: 'approve_transfer' | 'mark_preparing' | 'mark_shipped' | 'mark_ready_pickup' | 'mark_delivered' | 'cancel';
        courierName?: string | null;
        trackingCode?: string | null;
        trackingUrl?: string | null;
        sellerNotes?: string | null;
    },
): Promise<TiendaOrderView> {
    const store = await ensureDefaultTiendaStore(accountId, userId);
    const order = await db.query.tiendaOrders.findFirst({
        where: and(eq(tiendaOrders.id, orderId), eq(tiendaOrders.storeId, store.id)),
    });
    if (!order) throw new TiendaDomainError('Pedido no encontrado en tu tienda.', 'ORDER_NOT_FOUND', 404);

    const now = new Date();

    if (input.action === 'cancel') {
        const { updated, mustRefund } = await db.transaction(async (tx) => {
            const [locked] = await tx.select().from(tiendaOrders).where(eq(tiendaOrders.id, order.id)).for('update');
            if (!locked || ['cancelled', 'refunded', 'delivered'].includes(locked.status)) {
                throw new TiendaDomainError('Este pedido ya no puede cancelarse.', 'CANNOT_CANCEL_ORDER', 409);
            }
            const mustRefund = Boolean(locked.mpPaymentId) && locked.paymentStatus === 'approved';
            await releaseOrderReservation(tx, locked);
            const [row] = await tx
                .update(tiendaOrders)
                .set({
                    status: 'cancelled',
                    ...(mustRefund ? { paymentStatus: 'refund_required' } : {}),
                    cancelledAt: now,
                    sellerNotes: input.sellerNotes?.trim() || locked.sellerNotes,
                    updatedAt: now,
                })
                .where(eq(tiendaOrders.id, locked.id))
                .returning();
            return { updated: row!, mustRefund };
        });
        if (mustRefund) {
            void sendTiendaRefundRequiredEmails({
                orderId: order.id,
                orderNumber: order.orderNumber,
                storeName: store.displayName,
                sellerEmail: store.contactEmail,
                buyerName: order.buyerName,
                buyerEmail: order.buyerEmail,
                totalClp: order.totalClp,
            });
            return mapOrderRowToView(updated, store);
        }
        void sendTiendaOrderStatusEmailToBuyer({
            orderId: order.id,
            orderNumber: order.orderNumber,
            storeName: store.displayName,
            buyerName: order.buyerName,
            buyerEmail: order.buyerEmail,
            newStatus: 'cancelled',
        });
        return mapOrderRowToView(updated, store);
    }

    // Un pedido cerrado ya devolvió su stock: no puede volver a avanzar.
    const orderClosedError = () => new TiendaDomainError(
        'Este pedido cambió de estado o está cancelado. Actualiza la página para ver su situación.',
        'ORDER_CLOSED',
        409,
    );
    if (['cancelled', 'refunded'].includes(order.status)) throw orderClosedError();

    const patch: Partial<typeof tiendaOrders.$inferInsert> = {
        updatedAt: now,
        ...(input.sellerNotes !== undefined ? { sellerNotes: input.sellerNotes?.trim() || null } : {}),
    };

    if (input.action === 'approve_transfer') {
        patch.status = 'paid';
        patch.paymentStatus = 'approved';
        patch.paidAt = order.paidAt ?? now;
    } else if (input.action === 'mark_preparing') {
        patch.status = 'preparing';
    } else if (input.action === 'mark_shipped') {
        const nextCourier = input.courierName?.trim() || order.courierName;
        const nextCode = input.trackingCode?.trim() || order.trackingCode;
        patch.status = 'shipped';
        patch.courierName = nextCourier;
        patch.trackingCode = nextCode;
        patch.trackingUrl =
            input.trackingUrl?.trim()
            || buildChileanCourierTrackingUrl(nextCourier, nextCode)
            || order.trackingUrl;
        patch.shippedAt = now;
    } else if (input.action === 'mark_ready_pickup') {
        patch.status = 'ready_for_pickup';
    } else if (input.action === 'mark_delivered') {
        patch.status = 'delivered';
        patch.deliveredAt = now;
        if (order.paymentMethod === 'cash_on_pickup') {
            patch.paymentStatus = 'approved';
            patch.paidAt = order.paidAt ?? now;
        }
        await db
            .update(tiendaStores)
            .set({ completedOrdersCount: sql`${tiendaStores.completedOrdersCount} + 1` })
            .where(eq(tiendaStores.id, store.id));
    }

    const [updated] = await db
        .update(tiendaOrders)
        .set(patch)
        .where(and(eq(tiendaOrders.id, order.id), eq(tiendaOrders.status, order.status)))
        .returning();
    if (!updated) throw orderClosedError();

    if (updated && patch.status) {
        const shipCfg = normalizeShippingConfig(store.shippingConfig);
        void sendTiendaOrderStatusEmailToBuyer({
            orderId: updated.id,
            orderNumber: updated.orderNumber,
            storeName: store.displayName,
            buyerName: updated.buyerName,
            buyerEmail: updated.buyerEmail,
            newStatus: patch.status,
            courierName: updated.courierName,
            trackingCode: updated.trackingCode,
            pickupAddress: shipCfg.pickupAddressLabel || shipCfg.pickupCommuneName || store.communeName,
        });
    }

    return mapOrderRowToView(updated!, store);
}

export async function listSellerCoupons(accountId: string, userId: string): Promise<TiendaCouponView[]> {
    const store = await ensureDefaultTiendaStore(accountId, userId);
    const rows = await db
        .select()
        .from(tiendaCoupons)
        .where(eq(tiendaCoupons.storeId, store.id))
        .orderBy(desc(tiendaCoupons.createdAt));

    return rows.map((c) => ({
        id: c.id,
        storeId: c.storeId,
        code: c.code,
        discountType: (c.discountType as 'percent' | 'fixed') || 'percent',
        discountValue: c.discountValue,
        minOrderClp: c.minOrderClp,
        maxUses: c.maxUses,
        usedCount: c.usedCount,
        startsAt: c.startsAt ? c.startsAt.toISOString() : null,
        endsAt: c.endsAt ? c.endsAt.toISOString() : null,
        isActive: c.isActive,
    }));
}

export async function createSellerCoupon(
    accountId: string,
    userId: string,
    input: {
        code: string;
        discountType: 'percent' | 'fixed';
        discountValue: number;
        minOrderClp?: number;
        maxUses?: number | null;
    },
) {
    const [store, plan] = await Promise.all([
        ensureDefaultTiendaStore(accountId, userId),
        resolveEffectiveTiendaPlan(accountId),
    ]);
    if (!plan.couponsEnabled) {
        throw new TiendaDomainError('Los cupones de descuento están disponibles desde el Plan Pro.', 'COUPONS_REQUIRES_PRO', 403);
    }

    const cleanCode = input.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (cleanCode.length < 3) {
        throw new TiendaDomainError('El código debe tener al menos 3 caracteres alfanuméricos.', 'INVALID_COUPON_CODE', 400);
    }

    const [created] = await db
        .insert(tiendaCoupons)
        .values({
            storeId: store.id,
            code: cleanCode,
            discountType: input.discountType,
            discountValue: Math.max(1, Math.round(input.discountValue)),
            minOrderClp: Math.max(0, Math.round(input.minOrderClp ?? 0)),
            maxUses: input.maxUses ? Math.max(1, Math.round(input.maxUses)) : null,
            isActive: true,
        })
        .returning();

    return created!;
}

export async function deleteSellerCoupon(accountId: string, userId: string, couponId: string) {
    const store = await ensureDefaultTiendaStore(accountId, userId);
    await db.delete(tiendaCoupons).where(and(eq(tiendaCoupons.id, couponId), eq(tiendaCoupons.storeId, store.id)));
}

export async function listSellerQuestions(accountId: string, userId: string) {
    const store = await ensureDefaultTiendaStore(accountId, userId);
    const rows = await db
        .select({
            question: tiendaProductQuestions,
            productTitle: tiendaProducts.title,
            productSlug: tiendaProducts.slug,
            authorName: users.name,
        })
        .from(tiendaProductQuestions)
        .innerJoin(tiendaProducts, eq(tiendaProductQuestions.productId, tiendaProducts.id))
        .innerJoin(users, eq(tiendaProductQuestions.authorUserId, users.id))
        .where(eq(tiendaProductQuestions.storeId, store.id))
        .orderBy(asc(sql`${tiendaProductQuestions.answer} IS NOT NULL`), desc(tiendaProductQuestions.createdAt))
        .limit(60);

    return rows.map((r) => ({
        id: r.question.id,
        productId: r.question.productId,
        productTitle: r.productTitle,
        productSlug: r.productSlug,
        authorName: r.authorName,
        question: r.question.question,
        answer: r.question.answer,
        answeredAt: r.question.answeredAt ? r.question.answeredAt.toISOString() : null,
        createdAt: r.question.createdAt.toISOString(),
    }));
}

export async function answerSellerQuestion(accountId: string, userId: string, questionId: string, answer: string) {
    const store = await ensureDefaultTiendaStore(accountId, userId);
    const [updated] = await db
        .update(tiendaProductQuestions)
        .set({
            answer: answer.trim(),
            answeredAt: new Date(),
        })
        .where(and(eq(tiendaProductQuestions.id, questionId), eq(tiendaProductQuestions.storeId, store.id)))
        .returning();

    if (!updated) throw new TiendaDomainError('Pregunta no encontrada.', 'QUESTION_NOT_FOUND', 404);
    return updated;
}

export async function getSellerAnalytics(accountId: string, userId: string) {
    const [store, plan] = await Promise.all([
        ensureDefaultTiendaStore(accountId, userId),
        resolveEffectiveTiendaPlan(accountId),
    ]);

    const [productStats, orderStats, lowStockProducts, unansweredQuestions, topProducts, paymentBreakdown] = await Promise.all([
        db
            .select({
                activeCount: sql<number>`COUNT(*) FILTER (WHERE ${tiendaProducts.status} = 'active')::int`,
                totalViews: sql<number>`COALESCE(SUM(${tiendaProducts.viewsCount}), 0)::int`,
                totalUnitsSold: sql<number>`COALESCE(SUM(${tiendaProducts.salesCount}), 0)::int`,
            })
            .from(tiendaProducts)
            .where(eq(tiendaProducts.storeId, store.id)),
        db
            .select({
                revenueClp: sql<number>`COALESCE(SUM(${tiendaOrders.totalClp}) FILTER (WHERE ${tiendaOrders.status} IN ('paid','preparing','shipped','ready_for_pickup','delivered')), 0)::int`,
                paidOrdersCount: sql<number>`COUNT(*) FILTER (WHERE ${tiendaOrders.status} IN ('paid','preparing','shipped','ready_for_pickup','delivered'))::int`,
                deliveredOrdersCount: sql<number>`COUNT(*) FILTER (WHERE ${tiendaOrders.status} = 'delivered')::int`,
                pendingActionCount: sql<number>`COUNT(*) FILTER (WHERE ${tiendaOrders.status} IN ('awaiting_transfer_review','paid','preparing'))::int`,
            })
            .from(tiendaOrders)
            .where(eq(tiendaOrders.storeId, store.id)),
        db
            .select({
                id: tiendaProducts.id,
                title: tiendaProducts.title,
                stock: tiendaProducts.stock,
                slug: tiendaProducts.slug,
            })
            .from(tiendaProducts)
            .where(and(eq(tiendaProducts.storeId, store.id), eq(tiendaProducts.status, 'active'), lte(tiendaProducts.stock, 3)))
            .orderBy(asc(tiendaProducts.stock))
            .limit(6),
        db
            .select({ count: sql<number>`COUNT(*)::int` })
            .from(tiendaProductQuestions)
            .where(and(eq(tiendaProductQuestions.storeId, store.id), sql`${tiendaProductQuestions.answer} IS NULL`)),
        db
            .select({
                id: tiendaProducts.id,
                slug: tiendaProducts.slug,
                title: tiendaProducts.title,
                priceClp: tiendaProducts.priceClp,
                stock: tiendaProducts.stock,
                viewsCount: tiendaProducts.viewsCount,
                salesCount: tiendaProducts.salesCount,
            })
            .from(tiendaProducts)
            .where(eq(tiendaProducts.storeId, store.id))
            .orderBy(desc(tiendaProducts.salesCount), desc(tiendaProducts.viewsCount))
            .limit(8),
        db
            .select({
                paymentMethod: tiendaOrders.paymentMethod,
                ordersCount: sql<number>`COUNT(*)::int`,
                revenueClp: sql<number>`COALESCE(SUM(${tiendaOrders.totalClp}), 0)::int`,
            })
            .from(tiendaOrders)
            .where(
                and(
                    eq(tiendaOrders.storeId, store.id),
                    sql`${tiendaOrders.status} IN ('paid','preparing','shipped','ready_for_pickup','delivered')`,
                ),
            )
            .groupBy(tiendaOrders.paymentMethod),
    ]);

    const revenueClp = orderStats[0]?.revenueClp ?? 0;
    const paidOrdersCount = orderStats[0]?.paidOrdersCount ?? 0;

    return {
        store: mapStoreToSummaryView(store),
        plan,
        metrics: {
            activeProducts: productStats[0]?.activeCount ?? 0,
            maxActiveProducts: plan.maxActiveProducts,
            totalViews: productStats[0]?.totalViews ?? 0,
            totalUnitsSold: productStats[0]?.totalUnitsSold ?? 0,
            revenueClp,
            paidOrdersCount,
            deliveredOrdersCount: orderStats[0]?.deliveredOrdersCount ?? 0,
            averageTicketClp: paidOrdersCount > 0 ? Math.round(revenueClp / paidOrdersCount) : 0,
            pendingActionCount: orderStats[0]?.pendingActionCount ?? 0,
            unansweredQuestionsCount: unansweredQuestions[0]?.count ?? 0,
            platformCommissionSavedClp: Math.round((revenueClp * 16) / 100), // vs 16% promedio marketplace tradicional
        },
        lowStockProducts,
        topProducts,
        paymentBreakdown,
    };
}

// ─────────────────────────────────────────────────────────────────────────────
// Subscription Billing for SimpleTiendas (0% Commission Model)
// ─────────────────────────────────────────────────────────────────────────────

async function ensureSubscriptionPlanRow(planId: TiendaPlanId) {
    const catalog = TIENDA_PLAN_CATALOG[planId];
    const existing = await db.query.subscriptionPlans.findFirst({
        where: and(eq(subscriptionPlans.vertical, 'tiendas'), eq(subscriptionPlans.planId, planId)),
    });
    if (existing) return existing;

    const [inserted] = await db
        .insert(subscriptionPlans)
        .values({
            vertical: 'tiendas',
            planId,
            name: catalog.name,
            description: catalog.description,
            priceMonthly: `${catalog.priceMonthlyClp}.00`,
            priceYearly: `${catalog.priceMonthlyClp * 10}.00`,
            currency: 'CLP',
            maxListings: catalog.maxActiveProducts ?? -1,
            maxImagesPerListing: catalog.maxImagesPerProduct,
            analyticsEnabled: catalog.analyticsEnabled,
            prioritySupport: planId === 'enterprise',
            customBranding: planId !== 'free',
            apiAccess: planId === 'enterprise',
            isActive: true,
            isDefault: planId === 'free',
            features: catalog.features,
        })
        .onConflictDoNothing()
        .returning();

    if (inserted) return inserted;
    const refetched = await db.query.subscriptionPlans.findFirst({
        where: and(eq(subscriptionPlans.vertical, 'tiendas'), eq(subscriptionPlans.planId, planId)),
    });
    return refetched!;
}

export async function createTiendaSubscriptionCheckout(input: {
    user: { id: string; email?: string; name?: string };
    accountId: string;
    planId: Exclude<TiendaPlanId, 'free'>;
}) {
    const planCatalog = TIENDA_PLAN_CATALOG[input.planId];
    if (!planCatalog) {
        throw new TiendaDomainError('Plan inválido.', 'INVALID_PLAN', 400);
    }

    const planRow = await ensureSubscriptionPlanRow(input.planId);
    const appOrigin = resolveTiendasAppOrigin();
    const returnUrl = `${appOrigin}/panel/planes`;

    if (!isMercadoPagoConfigured()) {
        // En entorno de desarrollo sin credenciales globales de Simple Core, activamos modo sandbox local controlado
        if (process.env.NODE_ENV !== 'production') {
            await activateTiendaSubscriptionDirect({
                accountId: input.accountId,
                userId: input.user.id,
                planRowId: planRow.id,
                provider: 'sandbox_dev',
            });
            return {
                activatedImmediately: true,
                checkoutUrl: `${returnUrl}?billing=activated`,
            };
        }
        throw new TiendaDomainError('La pasarela de suscripciones de Simple no está configurada.', 'BILLING_UNAVAILABLE', 503);
    }

    const [order] = await db
        .insert(paymentOrders)
        .values({
            accountId: input.accountId,
            userId: input.user.id,
            vertical: 'tiendas',
            kind: 'subscription',
            title: `Suscripción SimpleTiendas Plan ${planCatalog.name}`,
            amount: `${planCatalog.priceMonthlyClp}.00`,
            currency: 'CLP',
            status: 'pending',
            provider: 'mercadopago',
            metadata: { planId: input.planId, planRowId: planRow.id },
            returnUrl,
        })
        .returning();

    const preference = await createCheckoutPreference({
        externalReference: order!.id,
        title: `SimpleTiendas · Plan ${planCatalog.name} (Mensual)`,
        description: planCatalog.description,
        amount: planCatalog.priceMonthlyClp,
        currencyId: 'CLP',
        payerEmail: input.user.email || 'cliente@simpletiendas.app',
        payerName: input.user.name,
        notificationUrl: resolveTiendasBillingWebhookUrl(),
        backUrls: {
            success: `${returnUrl}?billing=success&orderId=${order!.id}`,
            failure: `${returnUrl}?billing=failure&orderId=${order!.id}`,
            pending: `${returnUrl}?billing=pending&orderId=${order!.id}`,
        },
        metadata: {
            vertical: 'tiendas',
            kind: 'subscription',
            paymentOrderId: order!.id,
            planId: input.planId,
        },
    });

    const checkoutUrl = resolveMercadoPagoPreferenceCheckoutUrl(preference);
    if (!checkoutUrl) {
        throw new TiendaDomainError('No pudimos iniciar el checkout de suscripción.', 'MP_PREFERENCE_FAILED', 502);
    }

    await db
        .update(paymentOrders)
        .set({ providerOrderId: preference.id, updatedAt: new Date() })
        .where(eq(paymentOrders.id, order!.id));

    return {
        activatedImmediately: false,
        checkoutUrl,
        orderId: order!.id,
    };
}

async function settleTiendaSubscriptionPayment(input: {
    orderId?: string | null;
    paymentId?: string | null;
    expectedAccountId?: string | null;
}): Promise<{ ok: boolean; activated: boolean; status: string; orderId?: string }> {
    const cleanPaymentId = (input.paymentId ?? '').trim();
    const cleanOrderId = (input.orderId ?? '').trim();

    if (!cleanPaymentId && !cleanOrderId) {
        return { ok: true, activated: false, status: 'ignored' };
    }

    let mpPayment: Record<string, unknown> | null = null;
    if (cleanPaymentId) {
        if (!isMercadoPagoConfigured()) {
            return { ok: false, activated: false, status: 'billing_unconfigured' };
        }
        try {
            mpPayment = await getPaymentById(cleanPaymentId);
        } catch (err) {
            logger.error(`[simpletiendas][billing] Error fetching MP payment ${cleanPaymentId}`, err);
            return { ok: false, activated: false, status: 'mp_lookup_failed' };
        }
    }

    const resolvedOrderId = cleanOrderId || String(mpPayment?.external_reference ?? '').trim();
    if (!resolvedOrderId) {
        return { ok: true, activated: false, status: 'missing_order_ref' };
    }

    const order = await db.query.paymentOrders.findFirst({
        where: and(
            eq(paymentOrders.id, resolvedOrderId),
            eq(paymentOrders.vertical, 'tiendas'),
            eq(paymentOrders.kind, 'subscription'),
        ),
    });
    if (!order) {
        return { ok: true, activated: false, status: 'order_not_found' };
    }
    if (input.expectedAccountId && order.accountId !== input.expectedAccountId) {
        throw new TiendaDomainError('Esta orden de suscripción no pertenece a tu espacio.', 'BILLING_FORBIDDEN', 403);
    }

    if (order.status === 'paid' || order.status === 'approved') {
        return { ok: true, activated: true, status: 'already_active', orderId: order.id };
    }

    if (!mpPayment) {
        return { ok: true, activated: false, status: order.status, orderId: order.id };
    }

    const expectedAmount = Math.round(Number(order.amount));
    const check = evaluateTiendaSubscriptionPayment({
        expectedOrderId: order.id,
        expectedAmountClp: expectedAmount,
        paymentStatus: String(mpPayment.status ?? ''),
        paymentExternalRef: String(mpPayment.external_reference ?? ''),
        paymentTransactionAmount: Number(mpPayment.transaction_amount ?? 0),
        paymentCurrency: String(mpPayment.currency_id ?? 'CLP'),
    });

    if (!check.ok) {
        if (check.reason === 'NOT_APPROVED') {
            return { ok: true, activated: false, status: String(mpPayment.status ?? 'pending'), orderId: order.id };
        }
        logger.warn(`[simpletiendas][billing] Payment rejected by invariant check: ${check.reason}`, { orderId: order.id, paymentId: cleanPaymentId });
        return { ok: false, activated: false, status: check.reason.toLowerCase(), orderId: order.id };
    }

    const meta = (order.metadata ?? {}) as { planId?: Exclude<TiendaPlanId, 'free'>; planRowId?: string };
    const planId = meta.planId === 'enterprise' ? 'enterprise' : 'pro';
    const planRowId = meta.planRowId || (await ensureSubscriptionPlanRow(planId)).id;

    const settled = await db.transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${order.id}))`);
        const [locked] = await tx
            .select({ id: paymentOrders.id, status: paymentOrders.status })
            .from(paymentOrders)
            .where(eq(paymentOrders.id, order.id))
            .limit(1)
            .for('update');
        if (!locked || locked.status === 'paid' || locked.status === 'approved') {
            return false;
        }
        await tx
            .update(paymentOrders)
            .set({
                status: 'approved',
                providerOrderId: cleanPaymentId,
                providerStatus: String(mpPayment!.status ?? 'approved'),
                paidAt: new Date(),
                updatedAt: new Date(),
                metadata: {
                    ...((order.metadata ?? {}) as Record<string, unknown>),
                    mpPaymentId: cleanPaymentId,
                    mpStatus: String(mpPayment!.status ?? 'approved'),
                },
            })
            .where(eq(paymentOrders.id, order.id));
        return true;
    });

    if (settled && order.accountId) {
        await activateTiendaSubscriptionDirect({
            accountId: order.accountId,
            userId: order.userId,
            planRowId,
            provider: 'mercadopago',
            providerSubId: cleanPaymentId,
        });
    }

    return { ok: true, activated: true, status: 'approved', orderId: order.id };
}

export async function handleTiendaSubscriptionWebhook(input: {
    externalReference?: string | null;
    paymentId?: string | null;
}) {
    return settleTiendaSubscriptionPayment({
        orderId: input.externalReference,
        paymentId: input.paymentId,
    });
}

export async function confirmTiendaSubscriptionOrder(input: {
    accountId: string;
    orderId: string;
    paymentId?: string | null;
}) {
    const result = await settleTiendaSubscriptionPayment({
        orderId: input.orderId,
        paymentId: input.paymentId,
        expectedAccountId: input.accountId,
    });
    const currentPlan = await resolveEffectiveTiendaPlan(input.accountId);
    return { ...result, currentPlan };
}

async function activateTiendaSubscriptionDirect(input: {
    accountId: string;
    userId: string;
    planRowId: string;
    provider: string;
    providerSubId?: string;
}) {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    const existing = await db.query.subscriptions.findFirst({
        where: and(eq(subscriptions.accountId, input.accountId), eq(subscriptions.vertical, 'tiendas')),
    });
    if (existing) {
        await db
            .update(subscriptions)
            .set({
                planId: input.planRowId,
                status: 'active',
                provider: input.provider,
                providerSubscriptionId: input.providerSubId ?? existing.providerSubscriptionId,
                startedAt: now,
                expiresAt,
                cancelledAt: null,
                updatedAt: now,
            })
            .where(eq(subscriptions.id, existing.id));
    } else {
        await db.insert(subscriptions).values({
            accountId: input.accountId,
            userId: input.userId,
            planId: input.planRowId,
            vertical: 'tiendas',
            status: 'active',
            provider: input.provider,
            providerSubscriptionId: input.providerSubId ?? null,
            startedAt: now,
            expiresAt,
        });
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// SimpleAdmin Anti-Fraud & Store Verification Operations
// ─────────────────────────────────────────────────────────────────────────────

export async function listAdminTiendasOverview() {
    const [stores, openReports] = await Promise.all([
        db.select().from(tiendaStores).orderBy(desc(tiendaStores.createdAt)).limit(100),
        db
            .select({
                report: tiendaReports,
                reporterEmail: users.email,
                storeName: tiendaStores.displayName,
            })
            .from(tiendaReports)
            .innerJoin(users, eq(tiendaReports.reporterUserId, users.id))
            .leftJoin(tiendaStores, eq(tiendaReports.storeId, tiendaStores.id))
            .orderBy(asc(sql`${tiendaReports.status} = 'resolved'`), desc(tiendaReports.createdAt))
            .limit(100),
    ]);

    return {
        stores: stores.map((s) => ({
            id: s.id,
            slug: s.slug,
            displayName: s.displayName,
            legalName: s.legalName,
            taxId: s.taxId,
            isVerified: s.isVerified,
            verificationStatus: s.verificationStatus,
            isSuspended: s.isSuspended,
            suspendedReason: s.suspendedReason,
            mpConnected: isTiendaMpConnected(s),
            completedOrdersCount: s.completedOrdersCount,
            ratingAvg: Number(s.ratingAvg || 0),
            createdAt: s.createdAt.toISOString(),
        })),
        reports: openReports.map((r) => ({
            id: r.report.id,
            targetType: r.report.targetType,
            storeId: r.report.storeId,
            storeName: r.storeName,
            productId: r.report.productId,
            orderId: r.report.orderId,
            reporterEmail: r.reporterEmail,
            reason: r.report.reason,
            details: r.report.details,
            status: r.report.status,
            resolutionNotes: r.report.resolutionNotes,
            createdAt: r.report.createdAt.toISOString(),
        })),
    };
}

export async function moderateAdminTiendaStore(
    storeId: string,
    patch: {
        isVerified?: boolean;
        verificationStatus?: 'none' | 'pending' | 'verified' | 'rejected';
        isSuspended?: boolean;
        suspendedReason?: string | null;
    },
) {
    const [updated] = await db
        .update(tiendaStores)
        .set({
            ...(patch.isVerified !== undefined ? { isVerified: patch.isVerified } : {}),
            ...(patch.verificationStatus !== undefined ? { verificationStatus: patch.verificationStatus } : {}),
            ...(patch.isSuspended !== undefined ? { isSuspended: patch.isSuspended } : {}),
            ...(patch.suspendedReason !== undefined ? { suspendedReason: patch.suspendedReason } : {}),
            updatedAt: new Date(),
        })
        .where(eq(tiendaStores.id, storeId))
        .returning();
    return updated ?? null;
}

export async function resolveAdminTiendaReport(
    reportId: string,
    adminUserId: string,
    input: { status: 'resolved' | 'dismissed'; resolutionNotes?: string | null },
) {
    const [updated] = await db
        .update(tiendaReports)
        .set({
            status: input.status,
            resolutionNotes: input.resolutionNotes?.trim() || null,
            resolvedByUserId: adminUserId,
            resolvedAt: new Date(),
        })
        .where(eq(tiendaReports.id, reportId))
        .returning();
    return updated ?? null;
}

export async function suggestPublicTiendas(rawQuery: string) {
    const clean = rawQuery.trim();
    if (clean.length < 2) {
        return { stores: [], categories: [], products: [] };
    }

    const [storeRows, categoryRows, productSearch] = await Promise.all([
        db
            .select()
            .from(tiendaStores)
            .where(
                and(
                    eq(tiendaStores.isPublished, true),
                    eq(tiendaStores.isSuspended, false),
                    sql`(
                        simple_immutable_unaccent(lower(${tiendaStores.displayName})) LIKE '%' || simple_immutable_unaccent(lower(${clean})) || '%'
                        OR simple_immutable_unaccent(lower(COALESCE(${tiendaStores.bio}, ''))) LIKE '%' || simple_immutable_unaccent(lower(${clean})) || '%'
                        OR simple_immutable_unaccent(lower(COALESCE(${tiendaStores.communeName}, ''))) LIKE '%' || simple_immutable_unaccent(lower(${clean})) || '%'
                        OR word_similarity(simple_immutable_unaccent(lower(${clean})), simple_immutable_unaccent(lower(${tiendaStores.displayName}))) > 0.35
                    )`,
                ),
            )
            .orderBy(desc(tiendaStores.isVerified), desc(tiendaStores.completedOrdersCount))
            .limit(3),
        db
            .select()
            .from(tiendaCategories)
            .where(
                and(
                    eq(tiendaCategories.isActive, true),
                    sql`(
                        simple_immutable_unaccent(lower(${tiendaCategories.name})) LIKE '%' || simple_immutable_unaccent(lower(${clean})) || '%'
                        OR word_similarity(simple_immutable_unaccent(lower(${clean})), simple_immutable_unaccent(lower(${tiendaCategories.name}))) > 0.35
                    )`,
                ),
            )
            .orderBy(asc(tiendaCategories.sortOrder))
            .limit(3),
        searchPublicTiendaProducts({ q: clean, pageSize: 5, sort: 'popular' }),
    ]);

    return {
        stores: storeRows.map((s) => mapStoreToSummaryView(s)),
        categories: categoryRows.map((c) => ({
            id: c.id,
            slug: c.slug,
            name: c.name,
            sortOrder: c.sortOrder,
        })),
        products: productSearch.items,
    };
}

export async function getSellerProductForEdit(accountId: string, userId: string, productId: string) {
    const store = await ensureDefaultTiendaStore(accountId, userId);
    const product = await db.query.tiendaProducts.findFirst({
        where: and(eq(tiendaProducts.id, productId), eq(tiendaProducts.storeId, store.id)),
    });
    if (!product) throw new TiendaDomainError('Producto no encontrado en tu tienda.', 'PRODUCT_NOT_FOUND', 404);

    const variants = await db
        .select()
        .from(tiendaProductVariants)
        .where(eq(tiendaProductVariants.productId, product.id))
        .orderBy(asc(tiendaProductVariants.sortOrder), asc(tiendaProductVariants.title));

    return {
        id: product.id,
        slug: product.slug,
        title: product.title,
        description: product.description || '',
        categoryId: product.categoryId,
        collectionId: product.collectionId,
        condition: (product.condition as TiendaProductCondition) || 'new',
        status: (product.status as TiendaProductStatus) || 'active',
        priceClp: product.priceClp,
        compareAtPriceClp: product.compareAtPriceClp,
        stock: product.stock,
        sku: product.sku,
        images: Array.isArray(product.images) ? product.images : [],
        videoUrl: product.videoUrl,
        attributes: product.attributes ?? {},
        variants: variants.map((v) => ({
            id: v.id,
            title: v.title,
            options: v.options ?? {},
            stock: v.stock,
            priceClp: v.priceClp,
            sku: v.sku,
            imageUrl: v.imageUrl ?? null,
            isActive: v.isActive,
        })),
    };
}

export async function listTiendaUserNotifications(userId: string, accountId?: string | null) {
    const notifications: Array<{
        id: string;
        type: 'message_thread' | 'activity';
        title: string;
        time: string;
        href: string;
        createdAt: number;
        categoryLabel: string;
    }> = [];

    const [buyerOrders, buyerAnsweredQs, buyerFavAlerts] = await Promise.all([
        db
            .select({
                id: tiendaOrders.id,
                orderNumber: tiendaOrders.orderNumber,
                status: tiendaOrders.status,
                updatedAt: tiendaOrders.updatedAt,
                storeName: tiendaStores.displayName,
            })
            .from(tiendaOrders)
            .innerJoin(tiendaStores, eq(tiendaOrders.storeId, tiendaStores.id))
            .where(eq(tiendaOrders.buyerUserId, userId))
            .orderBy(desc(tiendaOrders.updatedAt))
            .limit(4),
        db
            .select({
                id: tiendaProductQuestions.id,
                answeredAt: tiendaProductQuestions.answeredAt,
                productTitle: tiendaProducts.title,
                productSlug: tiendaProducts.slug,
            })
            .from(tiendaProductQuestions)
            .innerJoin(tiendaProducts, eq(tiendaProductQuestions.productId, tiendaProducts.id))
            .where(
                and(
                    eq(tiendaProductQuestions.authorUserId, userId),
                    sql`${tiendaProductQuestions.answer} IS NOT NULL`,
                ),
            )
            .orderBy(desc(tiendaProductQuestions.answeredAt))
            .limit(3),
        db
            .select({
                id: tiendaFavoriteAlerts.id,
                alertType: tiendaFavoriteAlerts.alertType,
                oldPriceClp: tiendaFavoriteAlerts.oldPriceClp,
                newPriceClp: tiendaFavoriteAlerts.newPriceClp,
                createdAt: tiendaFavoriteAlerts.createdAt,
                productTitle: tiendaProducts.title,
                productSlug: tiendaProducts.slug,
            })
            .from(tiendaFavoriteAlerts)
            .innerJoin(tiendaProducts, eq(tiendaFavoriteAlerts.productId, tiendaProducts.id))
            .where(eq(tiendaFavoriteAlerts.userId, userId))
            .orderBy(desc(tiendaFavoriteAlerts.createdAt))
            .limit(5),
    ]);

    for (const alert of buyerFavAlerts) {
        const isDrop = alert.alertType === 'price_drop';
        notifications.push({
            id: `buyer-fav-alert-${alert.id}`,
            type: 'activity',
            categoryLabel: isDrop ? 'Bajó de precio' : 'Volvió el stock',
            title: isDrop
                ? `¡Bajó de precio! "${alert.productTitle}" ahora está a $${(alert.newPriceClp || 0).toLocaleString('es-CL')}.`
                : `¡Volvió el stock! "${alert.productTitle}" ya tiene unidades disponibles.`,
            time: alert.createdAt.toLocaleDateString('es-CL'),
            href: `/producto/${alert.productSlug}`,
            createdAt: alert.createdAt.getTime(),
        });
    }

    for (const ord of buyerOrders) {
        const statusText =
            ord.status === 'shipped'
                ? 'va en camino'
                : ord.status === 'ready_for_pickup'
                    ? 'está listo para retiro'
                    : ord.status === 'delivered'
                        ? 'fue entregado'
                        : ord.status === 'awaiting_transfer_review'
                            ? 'tiene comprobante en revisión'
                            : ord.status === 'cancelled'
                                ? 'fue cancelado'
                                : ord.status === 'refunded'
                                    ? 'fue reembolsado'
                                    : 'está registrado';
        notifications.push({
            id: `buyer-order-${ord.id}-${ord.status}`,
            type: 'activity',
            categoryLabel: 'Mis compras',
            title: `Tu pedido ${ord.orderNumber} en ${ord.storeName} ${statusText}.`,
            time: ord.updatedAt.toLocaleDateString('es-CL'),
            href: `/panel/compras/${ord.id}`,
            createdAt: ord.updatedAt.getTime(),
        });
    }

    for (const q of buyerAnsweredQs) {
        if (!q.answeredAt) continue;
        notifications.push({
            id: `buyer-qa-${q.id}`,
            type: 'message_thread',
            categoryLabel: 'Respuesta de vitrina',
            title: `Respondieron tu consulta en "${q.productTitle}".`,
            time: q.answeredAt.toLocaleDateString('es-CL'),
            href: `/producto/${q.productSlug}`,
            createdAt: q.answeredAt.getTime(),
        });
    }

    if (accountId) {
        const store = await db.query.tiendaStores.findFirst({
            where: and(eq(tiendaStores.accountId, accountId), eq(tiendaStores.isDefault, true)),
        });
        if (store) {
            const [pendingOrders, pendingQs] = await Promise.all([
                db
                    .select({
                        id: tiendaOrders.id,
                        orderNumber: tiendaOrders.orderNumber,
                        status: tiendaOrders.status,
                        paymentStatus: tiendaOrders.paymentStatus,
                        buyerName: tiendaOrders.buyerName,
                        updatedAt: tiendaOrders.updatedAt,
                    })
                    .from(tiendaOrders)
                    .where(
                        and(
                            eq(tiendaOrders.storeId, store.id),
                            or(
                                inArray(tiendaOrders.status, ['awaiting_transfer_review', 'paid', 'preparing']),
                                eq(tiendaOrders.paymentStatus, 'refund_required'),
                            ),
                        ),
                    )
                    .orderBy(desc(tiendaOrders.updatedAt))
                    .limit(4),
                db
                    .select({
                        id: tiendaProductQuestions.id,
                        createdAt: tiendaProductQuestions.createdAt,
                        productTitle: tiendaProducts.title,
                    })
                    .from(tiendaProductQuestions)
                    .innerJoin(tiendaProducts, eq(tiendaProductQuestions.productId, tiendaProducts.id))
                    .where(
                        and(
                            eq(tiendaProductQuestions.storeId, store.id),
                            sql`${tiendaProductQuestions.answer} IS NULL`,
                        ),
                    )
                    .orderBy(desc(tiendaProductQuestions.createdAt))
                    .limit(4),
            ]);

            for (const po of pendingOrders) {
                notifications.push({
                    id: `seller-order-${po.id}-${po.status}`,
                    type: 'activity',
                    categoryLabel: 'Tu vitrina',
                    title: po.paymentStatus === 'refund_required'
                        ? `Debes devolver el pago del pedido ${po.orderNumber} a ${po.buyerName}.`
                        : po.status === 'awaiting_transfer_review'
                            ? `${po.buyerName} informó transferencia en pedido ${po.orderNumber}.`
                            : `Pedido ${po.orderNumber} de ${po.buyerName} listo para despachar.`,
                    time: po.updatedAt.toLocaleDateString('es-CL'),
                    href: '/panel/pedidos',
                    createdAt: po.updatedAt.getTime(),
                });
            }

            for (const pq of pendingQs) {
                notifications.push({
                    id: `seller-qa-${pq.id}`,
                    type: 'message_thread',
                    categoryLabel: 'Pregunta pendiente',
                    title: `Nueva pregunta sin responder en "${pq.productTitle}".`,
                    time: pq.createdAt.toLocaleDateString('es-CL'),
                    href: '/panel/preguntas',
                    createdAt: pq.createdAt.getTime(),
                });
            }
        }
    }

    notifications.sort((a, b) => b.createdAt - a.createdAt);
    return notifications.slice(0, 12);
}

// ─────────────────────────────────────────────────────────────────────────────
// Fase 2 Operativa: Chat privado del pedido, Colecciones, Reseñas e Impulsos
// ─────────────────────────────────────────────────────────────────────────────

async function resolveOrderChatAccess(userId: string, accountId: string | null | undefined, orderId: string) {
    const order = await db.query.tiendaOrders.findFirst({
        where: eq(tiendaOrders.id, orderId),
    });
    if (!order) throw new TiendaDomainError('Pedido no encontrado.', 'ORDER_NOT_FOUND', 404);

    const store = await db.query.tiendaStores.findFirst({
        where: eq(tiendaStores.id, order.storeId),
    });
    if (!store) throw new TiendaDomainError('Tienda no encontrada.', 'STORE_NOT_FOUND', 404);

    const isBuyer = order.buyerUserId === userId;
    const isSeller = Boolean(accountId && store.accountId === accountId);

    if (!isBuyer && !isSeller) {
        throw new TiendaDomainError('No tienes acceso a los mensajes de este pedido.', 'ORDER_CHAT_FORBIDDEN', 403);
    }

    const senderRole: 'buyer' | 'seller' = isSeller && !isBuyer ? 'seller' : 'buyer';
    return { order, store, senderRole };
}

export async function listTiendaOrderMessages(
    userId: string,
    accountId: string | null | undefined,
    orderId: string,
): Promise<TiendaOrderMessageView[]> {
    await resolveOrderChatAccess(userId, accountId, orderId);

    const rows = await db
        .select({
            msg: tiendaOrderMessages,
            senderName: users.name,
        })
        .from(tiendaOrderMessages)
        .innerJoin(users, eq(tiendaOrderMessages.senderUserId, users.id))
        .where(eq(tiendaOrderMessages.orderId, orderId))
        .orderBy(asc(tiendaOrderMessages.createdAt))
        .limit(100);

    return rows.map((r) => ({
        id: r.msg.id,
        orderId: r.msg.orderId,
        senderUserId: r.msg.senderUserId,
        senderName: r.senderName || (r.msg.senderRole === 'seller' ? 'Tienda' : 'Comprador'),
        senderRole: (r.msg.senderRole as 'buyer' | 'seller') || 'buyer',
        body: r.msg.body,
        createdAt: r.msg.createdAt.toISOString(),
    }));
}

export async function sendTiendaOrderMessage(
    userId: string,
    accountId: string | null | undefined,
    orderId: string,
    bodyRaw: string,
): Promise<TiendaOrderMessageView> {
    const cleanBody = bodyRaw.trim();
    if (!cleanBody || cleanBody.length > 1500) {
        throw new TiendaDomainError('Escribe un mensaje válido (máximo 1500 caracteres).', 'INVALID_MESSAGE', 400);
    }

    const { order, store, senderRole } = await resolveOrderChatAccess(userId, accountId, orderId);
    const [sender] = await db.select().from(users).where(eq(users.id, userId)).limit(1);

    const [created] = await db
        .insert(tiendaOrderMessages)
        .values({
            orderId: order.id,
            storeId: store.id,
            senderUserId: userId,
            senderRole,
            body: cleanBody,
        })
        .returning();

    const senderName =
        senderRole === 'seller'
            ? store.displayName
            : (sender?.name || order.buyerName || 'Comprador');

    void sendTiendaOrderChatEmail({
        recipientEmail: senderRole === 'seller' ? order.buyerEmail : store.contactEmail,
        orderId: order.id,
        orderNumber: order.orderNumber,
        senderName,
        senderRole,
        messageBody: cleanBody,
    });

    return {
        id: created!.id,
        orderId: created!.orderId,
        senderUserId: created!.senderUserId,
        senderName,
        senderRole,
        body: created!.body,
        createdAt: created!.createdAt.toISOString(),
    };
}

export async function listSellerCollections(accountId: string, userId: string): Promise<TiendaCollectionView[]> {
    const store = await ensureDefaultTiendaStore(accountId, userId);
    const [collections, counts] = await Promise.all([
        db
            .select()
            .from(tiendaCollections)
            .where(eq(tiendaCollections.storeId, store.id))
            .orderBy(asc(tiendaCollections.sortOrder), asc(tiendaCollections.name)),
        db
            .select({
                collectionId: tiendaProducts.collectionId,
                total: sql<number>`count(*)::int`,
            })
            .from(tiendaProducts)
            .where(eq(tiendaProducts.storeId, store.id))
            .groupBy(tiendaProducts.collectionId),
    ]);

    const countMap = new Map(counts.map((c) => [c.collectionId, c.total]));
    return collections.map((c) => ({
        id: c.id,
        storeId: c.storeId,
        slug: c.slug,
        name: c.name,
        description: c.description,
        sortOrder: c.sortOrder,
        productCount: countMap.get(c.id) ?? 0,
    }));
}

export async function createSellerCollection(
    accountId: string,
    userId: string,
    input: { name: string; description?: string | null },
): Promise<TiendaCollectionView> {
    const store = await ensureDefaultTiendaStore(accountId, userId);
    const cleanName = input.name.trim();
    if (cleanName.length < 2) {
        throw new TiendaDomainError('Ingresa un nombre válido para la colección.', 'INVALID_COLLECTION_NAME', 400);
    }
    const baseSlug = slugifyTiendaText(cleanName, 'coleccion');
    const existing = await db.query.tiendaCollections.findFirst({
        where: and(eq(tiendaCollections.storeId, store.id), eq(tiendaCollections.slug, baseSlug)),
    });
    const finalSlug = existing ? `${baseSlug}-${Date.now().toString(36).slice(-4)}` : baseSlug;

    const [created] = await db
        .insert(tiendaCollections)
        .values({
            storeId: store.id,
            slug: finalSlug,
            name: cleanName,
            description: input.description?.trim() || null,
        })
        .returning();

    return {
        id: created!.id,
        storeId: created!.storeId,
        slug: created!.slug,
        name: created!.name,
        description: created!.description,
        sortOrder: created!.sortOrder,
        productCount: 0,
    };
}

export async function deleteSellerCollection(accountId: string, userId: string, collectionId: string) {
    const store = await ensureDefaultTiendaStore(accountId, userId);
    await db
        .delete(tiendaCollections)
        .where(and(eq(tiendaCollections.id, collectionId), eq(tiendaCollections.storeId, store.id)));
}

export async function listSellerReviews(accountId: string, userId: string): Promise<TiendaReviewView[]> {
    const store = await ensureDefaultTiendaStore(accountId, userId);
    const rows = await db
        .select({
            review: tiendaReviews,
            buyerName: users.name,
            orderNumber: tiendaOrders.orderNumber,
        })
        .from(tiendaReviews)
        .innerJoin(users, eq(tiendaReviews.buyerUserId, users.id))
        .innerJoin(tiendaOrders, eq(tiendaReviews.orderId, tiendaOrders.id))
        .where(eq(tiendaReviews.storeId, store.id))
        .orderBy(desc(tiendaReviews.createdAt))
        .limit(60);

    return rows.map((r) => ({
        id: r.review.id,
        orderId: r.review.orderId,
        orderNumber: r.orderNumber,
        storeId: r.review.storeId,
        buyerName: r.buyerName?.split(' ')[0] || 'Comprador',
        rating: r.review.rating,
        comment: r.review.comment,
        sellerReply: r.review.sellerReply,
        repliedAt: r.review.repliedAt ? r.review.repliedAt.toISOString() : null,
        createdAt: r.review.createdAt.toISOString(),
    }));
}

export async function replySellerReview(
    accountId: string,
    userId: string,
    reviewId: string,
    replyRaw: string,
) {
    const store = await ensureDefaultTiendaStore(accountId, userId);
    const clean = replyRaw.trim();
    if (!clean) throw new TiendaDomainError('Escribe una respuesta válida.', 'INVALID_REPLY', 400);

    const [updated] = await db
        .update(tiendaReviews)
        .set({
            sellerReply: clean,
            repliedAt: new Date(),
        })
        .where(and(eq(tiendaReviews.id, reviewId), eq(tiendaReviews.storeId, store.id)))
        .returning();

    if (!updated) throw new TiendaDomainError('Reseña no encontrada.', 'REVIEW_NOT_FOUND', 404);
    return updated;
}

export async function getSellerBoostQuota(accountId: string, userId: string) {
    const [store, plan] = await Promise.all([
        ensureDefaultTiendaStore(accountId, userId),
        resolveEffectiveTiendaPlan(accountId),
    ]);
    const monthlyAllowance = plan.freeBoostsPerMonth ?? 0;
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const [{ usedLast30d }] = await db
        .select({ usedLast30d: sql<number>`count(*)::int` })
        .from(tiendaBoostLogs)
        .where(and(eq(tiendaBoostLogs.storeId, store.id), gte(tiendaBoostLogs.createdAt, thirtyDaysAgo)));

    return {
        planId: plan.id,
        planName: plan.name,
        monthlyAllowance,
        usedLast30d,
        remaining: Math.max(0, monthlyAllowance - usedLast30d),
    };
}

export async function boostSellerProduct(accountId: string, userId: string, productId: string) {
    const [store, quota] = await Promise.all([
        ensureDefaultTiendaStore(accountId, userId),
        getSellerBoostQuota(accountId, userId),
    ]);

    if (quota.monthlyAllowance <= 0) {
        throw new TiendaDomainError(
            'Los impulsos destacados de 7 días están incluidos desde el Plan Pro (2/mes) y Plan Negocios (10/mes).',
            'BOOST_REQUIRES_PRO',
            403,
        );
    }
    if (quota.remaining <= 0) {
        throw new TiendaDomainError(
            `Ya utilizaste tus ${quota.monthlyAllowance} impulsos mensuales incluidos en el Plan ${quota.planName}.`,
            'BOOST_QUOTA_EXCEEDED',
            403,
        );
    }

    const product = await db.query.tiendaProducts.findFirst({
        where: and(eq(tiendaProducts.id, productId), eq(tiendaProducts.storeId, store.id)),
    });
    if (!product) throw new TiendaDomainError('Producto no encontrado.', 'PRODUCT_NOT_FOUND', 404);
    if (product.status !== 'active') {
        throw new TiendaDomainError('Solo puedes impulsar productos activos.', 'PRODUCT_NOT_ACTIVE', 409);
    }

    const baseTime =
        product.boostedUntil && product.boostedUntil.getTime() > Date.now()
            ? product.boostedUntil.getTime()
            : Date.now();
    const expiresAt = new Date(baseTime + 7 * 24 * 60 * 60 * 1000);

    await db.transaction(async (tx) => {
        await tx
            .update(tiendaProducts)
            .set({ boostedUntil: expiresAt, updatedAt: new Date() })
            .where(eq(tiendaProducts.id, product.id));

        await tx.insert(tiendaBoostLogs).values({
            storeId: store.id,
            productId: product.id,
            activatedByUserId: userId,
            days: 7,
            expiresAt,
        });
    });

    return {
        boostedUntil: expiresAt.toISOString(),
        quota: await getSellerBoostQuota(accountId, userId),
    };
}

export async function generateSellerProductAiDraft(input: {
    title: string;
    condition?: string;
    notes?: string | null;
}) {
    const cleanTitle = input.title.trim();
    if (cleanTitle.length < 3) {
        throw new TiendaDomainError('Escribe al menos una idea o nombre breve del producto.', 'INVALID_AI_PROMPT', 400);
    }

    const categories = await db
        .select({ id: tiendaCategories.id, slug: tiendaCategories.slug, name: tiendaCategories.name })
        .from(tiendaCategories)
        .where(eq(tiendaCategories.isActive, true))
        .orderBy(asc(tiendaCategories.sortOrder));

    const fallback = buildDeterministicProductAiDraft({
        title: cleanTitle,
        condition: input.condition,
        categories,
    });

    const apiKey = geminiApiKey();
    if (!apiKey) {
        return { ...fallback, source: 'smart_template' as const };
    }

    try {
        const catOptions = categories.map((c) => `${c.slug} (${c.name})`).join(', ');
        const prompt = [
            'Eres un asistente experto en e-commerce chileno para SimpleTiendas (comercio directo 0% comisión).',
            `Producto ingresado: "${cleanTitle}"`,
            `Condición: ${input.condition || 'new'}`,
            input.notes?.trim() ? `Notas adicionales: "${input.notes.trim()}"` : '',
            `Categorías disponibles (elige el slug exacto más adecuado): ${catOptions}`,
            'Redacta en español de Chile claro, directo, honesto y sin exageraciones publicitarias:',
            '1. suggestedTitle: título comercial claro y específico (máx 110 caracteres).',
            '2. categorySlug: uno de los slugs exactos de la lista.',
            '3. suggestedDescription: descripción útil en 3 a 4 líneas o viñetas breves (usos, características clave, despacho/garantía).',
            '4. attributes: arreglo de 3 a 4 especificaciones técnicas clave ({ key, value }).',
        ]
            .filter(Boolean)
            .join('\n');

        const rawJson = await generateGeminiText(prompt, apiKey, {
            timeoutMs: 12_000,
            responseSchema: {
                type: 'OBJECT',
                properties: {
                    suggestedTitle: { type: 'STRING' },
                    categorySlug: { type: 'STRING' },
                    suggestedDescription: { type: 'STRING' },
                    attributes: {
                        type: 'ARRAY',
                        items: {
                            type: 'OBJECT',
                            properties: {
                                key: { type: 'STRING' },
                                value: { type: 'STRING' },
                            },
                            required: ['key', 'value'],
                        },
                    },
                },
                required: ['suggestedTitle', 'categorySlug', 'suggestedDescription', 'attributes'],
            },
        });

        const parsed = JSON.parse(rawJson) as {
            suggestedTitle?: string;
            categorySlug?: string;
            suggestedDescription?: string;
            attributes?: Array<{ key: string; value: string }>;
        };

        const matchedCat = categories.find((c) => c.slug === parsed.categorySlug);
        const suggestedAttributes: Record<string, string> = {};
        for (const item of parsed.attributes ?? []) {
            if (item?.key?.trim() && item?.value?.trim()) {
                suggestedAttributes[item.key.trim().slice(0, 40)] = item.value.trim().slice(0, 100);
            }
        }

        return {
            suggestedTitle: parsed.suggestedTitle?.trim() || fallback.suggestedTitle,
            suggestedCategoryId: matchedCat?.id ?? fallback.suggestedCategoryId,
            suggestedDescription: parsed.suggestedDescription?.trim() || fallback.suggestedDescription,
            suggestedAttributes:
                Object.keys(suggestedAttributes).length > 0
                    ? suggestedAttributes
                    : fallback.suggestedAttributes,
            source: 'gemini' as const,
        };
    } catch (err) {
        logger.warn('[simpletiendas-ai] Fallback a plantilla inteligente:', { error: err instanceof Error ? err.message : String(err) });
        return { ...fallback, source: 'smart_template' as const };
    }
}

export async function updateSellerOrderBillingDocument(
    accountId: string,
    userId: string,
    orderId: string,
    input: { folio?: string | null; documentUrl?: string | null },
): Promise<TiendaOrderView> {
    const store = await ensureDefaultTiendaStore(accountId, userId);
    const order = await db.query.tiendaOrders.findFirst({
        where: and(eq(tiendaOrders.id, orderId), eq(tiendaOrders.storeId, store.id)),
    });
    if (!order) throw new TiendaDomainError('Pedido no encontrado en tu tienda.', 'ORDER_NOT_FOUND', 404);

    const prev: TiendaOrderBillingDocument = order.billingDocument ?? { type: 'boleta' };
    const nextBilling: TiendaOrderBillingDocument = {
        ...prev,
        folio: input.folio?.trim() || null,
        documentUrl: input.documentUrl?.trim() || null,
    };

    const [updated] = await db
        .update(tiendaOrders)
        .set({
            billingDocument: nextBilling,
            updatedAt: new Date(),
        })
        .where(eq(tiendaOrders.id, order.id))
        .returning();

    return mapOrderRowToView(updated!, store);
}
