import { sql } from 'drizzle-orm';
import {
    boolean,
    check,
    index,
    integer,
    jsonb,
    numeric,
    pgTable,
    text,
    timestamp,
    uniqueIndex,
    uuid,
    varchar,
} from 'drizzle-orm/pg-core';
import type {
    TiendaBankTransferDetails,
    TiendaOrderBillingDocument,
    TiendaOrderShippingAddress,
    TiendaShippingConfig,
} from '@simple/types';
import { accounts, users } from './users.js';

export const DEFAULT_TIENDA_SHIPPING_CONFIG: TiendaShippingConfig = {
    pickupEnabled: true,
    pickupAddressLabel: null,
    pickupCommuneName: null,
    pickupRegionName: null,
    pickupInstructions: 'Coordinar horario por mensajes tras la compra.',
    shippingEnabled: true,
    localRateClp: 3990,
    nationalRateClp: 5990,
    freeShippingOverClp: 49990,
    estimatedDaysLabel: '2 a 4 días hábiles',
};

export const tiendaPlanLimits = pgTable('tienda_plan_limits', {
    planId: varchar('plan_id', { length: 40 }).primaryKey(),
    displayName: varchar('display_name', { length: 120 }).notNull(),
    description: text('description').notNull(),
    priceMonthlyClp: integer('price_monthly_clp').notNull().default(0),
    maxActiveProducts: integer('max_active_products'),
    maxImagesPerProduct: integer('max_images_per_product').notNull().default(5),
    variantsEnabled: boolean('variants_enabled').notNull().default(false),
    couponsEnabled: boolean('coupons_enabled').notNull().default(false),
    csvImportEnabled: boolean('csv_import_enabled').notNull().default(false),
    analyticsEnabled: boolean('analytics_enabled').notNull().default(false),
    verifiedBadgeEligible: boolean('verified_badge_eligible').notNull().default(false),
    freeBoostsPerMonth: integer('free_boosts_per_month').default(0),
    features: jsonb('features').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const tiendaCategories = pgTable('tienda_categories', {
    id: uuid('id').primaryKey().defaultRandom(),
    slug: varchar('slug', { length: 100 }).notNull(),
    name: varchar('name', { length: 140 }).notNull(),
    description: text('description'),
    iconName: varchar('icon_name', { length: 80 }),
    sortOrder: integer('sort_order').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
    slugUniqueIdx: uniqueIndex('tienda_categories_slug_unique_idx').on(table.slug),
}));

/**
 * Perfil comercial de tienda dentro de un espacio (`accounts`).
 * Credenciales OAuth de Mercado Pago viven aisladas aquí para cobro directo 0% comisión.
 */
export const tiendaStores = pgTable('tienda_stores', {
    id: uuid('id').primaryKey().defaultRandom(),
    accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
    slug: varchar('slug', { length: 100 }).notNull(),
    displayName: varchar('display_name', { length: 160 }).notNull(),
    bio: text('bio'),
    logoUrl: varchar('logo_url', { length: 500 }),
    bannerUrl: varchar('banner_url', { length: 500 }),
    contactEmail: varchar('contact_email', { length: 255 }),
    contactPhone: varchar('contact_phone', { length: 40 }),
    whatsapp: varchar('whatsapp', { length: 40 }),
    legalName: varchar('legal_name', { length: 200 }),
    taxId: varchar('tax_id', { length: 24 }),
    communeId: varchar('commune_id', { length: 60 }),
    communeName: varchar('commune_name', { length: 120 }),
    regionId: varchar('region_id', { length: 60 }),
    regionName: varchar('region_name', { length: 120 }),
    isDefault: boolean('is_default').notNull().default(true),
    isPublished: boolean('is_published').notNull().default(true),
    isVerified: boolean('is_verified').notNull().default(false),
    verificationStatus: varchar('verification_status', { length: 30 }).notNull().default('none'), // 'none' | 'pending' | 'verified' | 'rejected'
    isSuspended: boolean('is_suspended').notNull().default(false),
    suspendedReason: text('suspended_reason'),
    mpAccessToken: text('mp_access_token'),
    mpPublicKey: varchar('mp_public_key', { length: 255 }),
    mpUserId: varchar('mp_user_id', { length: 100 }),
    mpRefreshToken: text('mp_refresh_token'),
    mpTokenExpiresAt: timestamp('mp_token_expires_at', { withTimezone: true }),
    mpConnectedAt: timestamp('mp_connected_at', { withTimezone: true }),
    acceptsBankTransfer: boolean('accepts_bank_transfer').notNull().default(false),
    bankTransferDetails: jsonb('bank_transfer_details').$type<TiendaBankTransferDetails | null>(),
    acceptsCashOnPickup: boolean('accepts_cash_on_pickup').notNull().default(false),
    shippingConfig: jsonb('shipping_config').$type<TiendaShippingConfig>().notNull().default(sql`'{"pickupEnabled":true,"shippingEnabled":true,"localRateClp":3990,"nationalRateClp":5990,"freeShippingOverClp":49990}'::jsonb`),
    ratingAvg: numeric('rating_avg', { precision: 3, scale: 2 }).notNull().default('0.00'),
    ratingCount: integer('rating_count').notNull().default(0),
    completedOrdersCount: integer('completed_orders_count').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
    slugUniqueIdx: uniqueIndex('tienda_stores_slug_unique_idx').on(table.slug),
    accountIdx: index('tienda_stores_account_idx').on(table.accountId),
    defaultPerAccountUniqueIdx: uniqueIndex('tienda_stores_default_account_idx')
        .on(table.accountId)
        .where(sql`${table.isDefault}`),
}));

export const tiendaCollections = pgTable('tienda_collections', {
    id: uuid('id').primaryKey().defaultRandom(),
    storeId: uuid('store_id').references(() => tiendaStores.id, { onDelete: 'cascade' }).notNull(),
    slug: varchar('slug', { length: 100 }).notNull(),
    name: varchar('name', { length: 140 }).notNull(),
    description: text('description'),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
    storeSlugUniqueIdx: uniqueIndex('tienda_collections_store_slug_idx').on(table.storeId, table.slug),
}));

export const tiendaProducts = pgTable('tienda_products', {
    id: uuid('id').primaryKey().defaultRandom(),
    storeId: uuid('store_id').references(() => tiendaStores.id, { onDelete: 'cascade' }).notNull(),
    accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
    categoryId: uuid('category_id').references(() => tiendaCategories.id, { onDelete: 'set null' }),
    collectionId: uuid('collection_id').references(() => tiendaCollections.id, { onDelete: 'set null' }),
    createdByUserId: uuid('created_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    slug: varchar('slug', { length: 180 }).notNull(),
    title: varchar('title', { length: 200 }).notNull(),
    description: text('description').notNull().default(''),
    condition: varchar('condition', { length: 20 }).notNull().default('new'), // 'new' | 'used' | 'refurbished'
    status: varchar('status', { length: 20 }).notNull().default('active'), // 'draft' | 'active' | 'paused' | 'archived'
    priceClp: integer('price_clp').notNull(),
    compareAtPriceClp: integer('compare_at_price_clp'),
    stock: integer('stock').notNull().default(1),
    sku: varchar('sku', { length: 80 }),
    hasVariants: boolean('has_variants').notNull().default(false),
    images: jsonb('images').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    videoUrl: varchar('video_url', { length: 500 }),
    attributes: jsonb('attributes').$type<Record<string, string>>().notNull().default(sql`'{}'::jsonb`),
    viewsCount: integer('views_count').notNull().default(0),
    salesCount: integer('sales_count').notNull().default(0),
    boostedUntil: timestamp('boosted_until', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
    slugUniqueIdx: uniqueIndex('tienda_products_slug_unique_idx').on(table.slug),
    storeStatusIdx: index('tienda_products_store_status_idx').on(table.storeId, table.status),
    categoryStatusIdx: index('tienda_products_category_status_idx').on(table.categoryId, table.status),
    priceCheck: check('tienda_products_price_non_negative', sql`${table.priceClp} >= 0`),
    stockCheck: check('tienda_products_stock_non_negative', sql`${table.stock} >= 0`),
  accountFkIdx: index('tienda_products_account_fk_idx').on(table.accountId),
  collectionFkIdx: index('tienda_products_collection_fk_idx').on(table.collectionId).where(sql`${table.collectionId} IS NOT NULL`),
  createdByUserFkIdx: index('tienda_products_created_by_user_fk_idx').on(table.createdByUserId).where(sql`${table.createdByUserId} IS NOT NULL`),
}));

export const tiendaProductVariants = pgTable('tienda_product_variants', {
    id: uuid('id').primaryKey().defaultRandom(),
    productId: uuid('product_id').references(() => tiendaProducts.id, { onDelete: 'cascade' }).notNull(),
    title: varchar('title', { length: 140 }).notNull(),
    options: jsonb('options').$type<Record<string, string>>().notNull().default(sql`'{}'::jsonb`),
    sku: varchar('sku', { length: 80 }),
    priceClp: integer('price_clp'),
    stock: integer('stock').notNull().default(0),
    imageUrl: varchar('image_url', { length: 500 }),
    isActive: boolean('is_active').notNull().default(true),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
    productIdx: index('tienda_product_variants_product_idx').on(table.productId),
    stockCheck: check('tienda_product_variants_stock_non_negative', sql`${table.stock} >= 0`),
}));

export const tiendaCoupons = pgTable('tienda_coupons', {
    id: uuid('id').primaryKey().defaultRandom(),
    storeId: uuid('store_id').references(() => tiendaStores.id, { onDelete: 'cascade' }).notNull(),
    code: varchar('code', { length: 40 }).notNull(),
    discountType: varchar('discount_type', { length: 20 }).notNull().default('percent'), // 'percent' | 'fixed'
    discountValue: integer('discount_value').notNull(),
    minOrderClp: integer('min_order_clp').notNull().default(0),
    maxUses: integer('max_uses'),
    usedCount: integer('used_count').notNull().default(0),
    startsAt: timestamp('starts_at', { withTimezone: true }),
    endsAt: timestamp('ends_at', { withTimezone: true }),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
    storeCodeUniqueIdx: uniqueIndex('tienda_coupons_store_code_idx').on(table.storeId, table.code),
}));

/**
 * Orden de compra en una tienda específica.
 * Login obligatorio: `buyerUserId` es NOT NULL para trazabilidad antifraude.
 * Comisión Simple: `platformFeeClp` forzada a 0 en base de datos.
 */
export const tiendaOrders = pgTable('tienda_orders', {
    id: uuid('id').primaryKey().defaultRandom(),
    orderNumber: varchar('order_number', { length: 40 }).notNull(),
    storeId: uuid('store_id').references(() => tiendaStores.id, { onDelete: 'restrict' }).notNull(),
    buyerUserId: uuid('buyer_user_id').references(() => users.id, { onDelete: 'restrict' }).notNull(),
    buyerName: varchar('buyer_name', { length: 160 }).notNull(),
    buyerEmail: varchar('buyer_email', { length: 255 }).notNull(),
    buyerPhone: varchar('buyer_phone', { length: 40 }),
    buyerTaxId: varchar('buyer_tax_id', { length: 24 }),
    billingDocument: jsonb('billing_document').$type<TiendaOrderBillingDocument | null>(),
    status: varchar('status', { length: 32 }).notNull().default('pending_payment'),
    paymentMethod: varchar('payment_method', { length: 24 }).notNull(), // 'mercadopago' | 'bank_transfer' | 'cash_on_pickup'
    paymentStatus: varchar('payment_status', { length: 24 }).notNull().default('pending'),
    mpPreferenceId: varchar('mp_preference_id', { length: 140 }),
    mpPaymentId: varchar('mp_payment_id', { length: 140 }),
    mpCheckoutUrl: text('mp_checkout_url'),
    bankTransferSnapshot: jsonb('bank_transfer_snapshot').$type<TiendaBankTransferDetails | null>(),
    transferReference: varchar('transfer_reference', { length: 140 }),
    transferReceiptUrl: text('transfer_receipt_url'),
    deliveryMethod: varchar('delivery_method', { length: 20 }).notNull(), // 'shipping' | 'pickup'
    shippingAddress: jsonb('shipping_address').$type<TiendaOrderShippingAddress | null>(),
    pickupSnapshot: jsonb('pickup_snapshot').$type<{
        addressLabel?: string | null;
        communeName?: string | null;
        regionName?: string | null;
        instructions?: string | null;
    } | null>(),
    courierName: varchar('courier_name', { length: 80 }),
    trackingCode: varchar('tracking_code', { length: 120 }),
    trackingUrl: varchar('tracking_url', { length: 500 }),
    subtotalClp: integer('subtotal_clp').notNull(),
    discountClp: integer('discount_clp').notNull().default(0),
    shippingCostClp: integer('shipping_cost_clp').notNull().default(0),
    platformFeeClp: integer('platform_fee_clp').notNull().default(0),
    totalClp: integer('total_clp').notNull(),
    couponId: uuid('coupon_id').references(() => tiendaCoupons.id, { onDelete: 'set null' }),
    couponCode: varchar('coupon_code', { length: 40 }),
    buyerNotes: text('buyer_notes'),
    sellerNotes: text('seller_notes'),
    paidAt: timestamp('paid_at', { withTimezone: true }),
    shippedAt: timestamp('shipped_at', { withTimezone: true }),
    deliveredAt: timestamp('delivered_at', { withTimezone: true }),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
    orderNumberUniqueIdx: uniqueIndex('tienda_orders_order_number_idx').on(table.orderNumber),
    storeStatusIdx: index('tienda_orders_store_status_idx').on(table.storeId, table.status),
    buyerIdx: index('tienda_orders_buyer_idx').on(table.buyerUserId),
    zeroPlatformFeeCheck: check('tienda_orders_zero_platform_fee', sql`${table.platformFeeClp} = 0`),
    totalNonNegativeCheck: check('tienda_orders_total_non_negative', sql`${table.totalClp} >= 0`),
  couponFkIdx: index('tienda_orders_coupon_fk_idx').on(table.couponId).where(sql`${table.couponId} IS NOT NULL`),
}));

export const tiendaOrderItems = pgTable('tienda_order_items', {
    id: uuid('id').primaryKey().defaultRandom(),
    orderId: uuid('order_id').references(() => tiendaOrders.id, { onDelete: 'cascade' }).notNull(),
    productId: uuid('product_id').references(() => tiendaProducts.id, { onDelete: 'set null' }),
    variantId: uuid('variant_id').references(() => tiendaProductVariants.id, { onDelete: 'set null' }),
    productSlug: varchar('product_slug', { length: 180 }),
    titleSnapshot: varchar('title_snapshot', { length: 200 }).notNull(),
    variantSnapshot: varchar('variant_snapshot', { length: 140 }),
    imageSnapshot: varchar('image_snapshot', { length: 500 }),
    unitPriceClp: integer('unit_price_clp').notNull(),
    quantity: integer('quantity').notNull(),
    lineTotalClp: integer('line_total_clp').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
    orderIdx: index('tienda_order_items_order_idx').on(table.orderId),
    quantityPositiveCheck: check('tienda_order_items_qty_positive', sql`${table.quantity} > 0`),
  productFkIdx: index('tienda_order_items_product_fk_idx').on(table.productId).where(sql`${table.productId} IS NOT NULL`),
  variantFkIdx: index('tienda_order_items_variant_fk_idx').on(table.variantId).where(sql`${table.variantId} IS NOT NULL`),
}));

export const tiendaProductQuestions = pgTable('tienda_product_questions', {
    id: uuid('id').primaryKey().defaultRandom(),
    productId: uuid('product_id').references(() => tiendaProducts.id, { onDelete: 'cascade' }).notNull(),
    storeId: uuid('store_id').references(() => tiendaStores.id, { onDelete: 'cascade' }).notNull(),
    authorUserId: uuid('author_user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
    question: text('question').notNull(),
    answer: text('answer'),
    answeredAt: timestamp('answered_at', { withTimezone: true }),
    isHidden: boolean('is_hidden').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
    productIdx: index('tienda_product_questions_product_idx').on(table.productId),
    storeIdx: index('tienda_product_questions_store_idx').on(table.storeId),
  authorUserFkIdx: index('tienda_product_questions_author_user_fk_idx').on(table.authorUserId),
}));

export const tiendaReviews = pgTable('tienda_reviews', {
    id: uuid('id').primaryKey().defaultRandom(),
    orderId: uuid('order_id').references(() => tiendaOrders.id, { onDelete: 'cascade' }).notNull(),
    storeId: uuid('store_id').references(() => tiendaStores.id, { onDelete: 'cascade' }).notNull(),
    buyerUserId: uuid('buyer_user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
    rating: integer('rating').notNull(),
    comment: text('comment'),
    sellerReply: text('seller_reply'),
    repliedAt: timestamp('replied_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
    orderUniqueIdx: uniqueIndex('tienda_reviews_order_unique_idx').on(table.orderId),
    storeIdx: index('tienda_reviews_store_idx').on(table.storeId),
    ratingRangeCheck: check('tienda_reviews_rating_range', sql`${table.rating} >= 1 AND ${table.rating} <= 5`),
  buyerUserFkIdx: index('tienda_reviews_buyer_user_fk_idx').on(table.buyerUserId),
}));

export const tiendaFavorites = pgTable('tienda_favorites', {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
    productId: uuid('product_id').references(() => tiendaProducts.id, { onDelete: 'cascade' }).notNull(),
    savedPriceClp: integer('saved_price_clp'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
    userProductUniqueIdx: uniqueIndex('tienda_favorites_user_product_idx').on(table.userId, table.productId),
  productFkIdx: index('tienda_favorites_product_fk_idx').on(table.productId),
}));

export const tiendaFavoriteAlerts = pgTable('tienda_favorite_alerts', {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
    productId: uuid('product_id').references(() => tiendaProducts.id, { onDelete: 'cascade' }).notNull(),
    alertType: varchar('alert_type', { length: 24 }).notNull(), // 'price_drop' | 'back_in_stock'
    oldPriceClp: integer('old_price_clp'),
    newPriceClp: integer('new_price_clp'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
    userCreatedIdx: index('tienda_favorite_alerts_user_created_idx').on(table.userId, table.createdAt),
  productFkIdx: index('tienda_favorite_alerts_product_fk_idx').on(table.productId),
}));

export const tiendaReports = pgTable('tienda_reports', {
    id: uuid('id').primaryKey().defaultRandom(),
    reporterUserId: uuid('reporter_user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
    targetType: varchar('target_type', { length: 20 }).notNull(), // 'product' | 'store' | 'order'
    storeId: uuid('store_id').references(() => tiendaStores.id, { onDelete: 'set null' }),
    productId: uuid('product_id').references(() => tiendaProducts.id, { onDelete: 'set null' }),
    orderId: uuid('order_id').references(() => tiendaOrders.id, { onDelete: 'set null' }),
    reason: varchar('reason', { length: 80 }).notNull(),
    details: text('details'),
    status: varchar('status', { length: 20 }).notNull().default('open'), // 'open' | 'reviewing' | 'resolved' | 'dismissed'
    resolutionNotes: text('resolution_notes'),
    resolvedByUserId: uuid('resolved_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
    statusIdx: index('tienda_reports_status_idx').on(table.status),
    storeIdx: index('tienda_reports_store_idx').on(table.storeId),
  orderFkIdx: index('tienda_reports_order_fk_idx').on(table.orderId).where(sql`${table.orderId} IS NOT NULL`),
  productFkIdx: index('tienda_reports_product_fk_idx').on(table.productId).where(sql`${table.productId} IS NOT NULL`),
  reporterUserFkIdx: index('tienda_reports_reporter_user_fk_idx').on(table.reporterUserId),
  resolvedByUserFkIdx: index('tienda_reports_resolved_by_user_fk_idx').on(table.resolvedByUserId).where(sql`${table.resolvedByUserId} IS NOT NULL`),
}));

export const tiendaOrderMessages = pgTable('tienda_order_messages', {
    id: uuid('id').primaryKey().defaultRandom(),
    orderId: uuid('order_id').references(() => tiendaOrders.id, { onDelete: 'cascade' }).notNull(),
    storeId: uuid('store_id').references(() => tiendaStores.id, { onDelete: 'cascade' }).notNull(),
    senderUserId: uuid('sender_user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
    senderRole: varchar('sender_role', { length: 20 }).notNull(), // 'buyer' | 'seller'
    body: text('body').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
    orderCreatedIdx: index('tienda_order_messages_order_idx').on(table.orderId, table.createdAt),
  senderUserFkIdx: index('tienda_order_messages_sender_user_fk_idx').on(table.senderUserId),
  storeFkIdx: index('tienda_order_messages_store_fk_idx').on(table.storeId),
}));

export const tiendaBoostLogs = pgTable('tienda_boost_logs', {
    id: uuid('id').primaryKey().defaultRandom(),
    storeId: uuid('store_id').references(() => tiendaStores.id, { onDelete: 'cascade' }).notNull(),
    productId: uuid('product_id').references(() => tiendaProducts.id, { onDelete: 'cascade' }).notNull(),
    activatedByUserId: uuid('activated_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    days: integer('days').notNull().default(7),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
    storeCreatedIdx: index('tienda_boost_logs_store_created_idx').on(table.storeId, table.createdAt),
  activatedByUserFkIdx: index('tienda_boost_logs_activated_by_user_fk_idx').on(table.activatedByUserId).where(sql`${table.activatedByUserId} IS NOT NULL`),
  productFkIdx: index('tienda_boost_logs_product_fk_idx').on(table.productId),
}));
