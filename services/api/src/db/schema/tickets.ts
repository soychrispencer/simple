import { sql } from 'drizzle-orm';
import {
  bigserial,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import type { TicketEventSettings, TicketPricePhase } from '@simple/types';
import { accounts, users } from './users.js';

export type TicketLegalOrganizerSnapshot = {
  displayName: string;
  legalName?: string | null;
  taxId?: string | null;
  contactEmail?: string | null;
  supportEmail?: string | null;
  contactPhone?: string | null;
  whatsapp?: string | null;
};

export type TicketPlanLimitsConfig = {
  maxActiveEvents: number | null;
  maxTicketsPerEvent: number | null;
  maxAccessPointsPerEvent: number | null;
  maxOrganizersPerAccount: number | null;
  couponsEnabled: boolean;
  promotersEnabled: boolean;
  teamEnabled: boolean;
  csvExportEnabled: boolean;
  customBrandingEnabled: boolean;
  prioritySupport: boolean;
};

/**
 * Perfil comercial del organizador dentro de un espacio (`accounts`).
 * Un espacio puede tener un perfil predeterminado (y múltiples marcas en plan Productora).
 * Las credenciales OAuth de Mercado Pago viven aquí, aisladas de Simple Core.
 */
export const ticketOrganizers = pgTable('ticket_organizers', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  slug: varchar('slug', { length: 100 }).notNull(),
  displayName: varchar('display_name', { length: 160 }).notNull(),
  bio: text('bio'),
  logoUrl: varchar('logo_url', { length: 500 }),
  contactEmail: varchar('contact_email', { length: 255 }),
  supportEmail: varchar('support_email', { length: 255 }),
  contactPhone: varchar('contact_phone', { length: 40 }),
  whatsapp: varchar('whatsapp', { length: 40 }),
  legalName: varchar('legal_name', { length: 200 }),
  taxId: varchar('tax_id', { length: 20 }),
  timezone: varchar('timezone', { length: 50 }).notNull().default('America/Santiago'),
  isDefault: boolean('is_default').notNull().default(true),
  isPublished: boolean('is_published').notNull().default(true),
  mpAccessToken: text('mp_access_token'),
  mpPublicKey: varchar('mp_public_key', { length: 255 }),
  mpUserId: varchar('mp_user_id', { length: 100 }),
  mpRefreshToken: text('mp_refresh_token'),
  mpTokenExpiresAt: timestamp('mp_token_expires_at', { withTimezone: true }),
  mpConnectedAt: timestamp('mp_connected_at', { withTimezone: true }),
  acceptsBankTransfer: boolean('accepts_bank_transfer').notNull().default(false),
  bankTransferInstructions: text('bank_transfer_instructions'),
  metaPixelId: varchar('meta_pixel_id', { length: 40 }),
  gaMeasurementId: varchar('ga_measurement_id', { length: 40 }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  slugUniqueIdx: uniqueIndex('ticket_organizers_slug_unique_idx').on(table.slug),
  accountIdx: index('ticket_organizers_account_idx').on(table.accountId),
  defaultPerAccountUniqueIdx: uniqueIndex('ticket_organizers_default_account_idx')
    .on(table.accountId)
    .where(sql`${table.isDefault}`),
}));

export const ticketVenues = pgTable('ticket_venues', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  name: varchar('name', { length: 180 }).notNull(),
  addressLine: varchar('address_line', { length: 255 }).notNull(),
  communeId: varchar('commune_id', { length: 60 }),
  communeName: varchar('commune_name', { length: 120 }),
  regionId: varchar('region_id', { length: 60 }),
  regionName: varchar('region_name', { length: 120 }),
  countryCode: varchar('country_code', { length: 3 }).notNull().default('CL'),
  latitude: numeric('latitude', { precision: 10, scale: 7 }),
  longitude: numeric('longitude', { precision: 10, scale: 7 }),
  capacity: integer('capacity'),
  accessNotes: text('access_notes'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  accountIdx: index('ticket_venues_account_idx').on(table.accountId),
}));

export const ticketEvents = pgTable('ticket_events', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  organizerId: uuid('organizer_id').references(() => ticketOrganizers.id, { onDelete: 'restrict' }).notNull(),
  venueId: uuid('venue_id').references(() => ticketVenues.id, { onDelete: 'set null' }),
  createdByUserId: uuid('created_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  slug: varchar('slug', { length: 160 }).notNull(),
  title: varchar('title', { length: 200 }).notNull(),
  description: text('description'),
  attendeeInfo: text('attendee_info'),
  refundPolicyText: text('refund_policy_text'),
  coverImageUrl: varchar('cover_image_url', { length: 500 }),
  secondaryImageUrl: varchar('secondary_image_url', { length: 500 }),
  galleryImageUrls: jsonb('gallery_image_urls').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  category: varchar('category', { length: 60 }).notNull().default('music'),
  categories: jsonb('categories').$type<string[]>().notNull().default(sql`'["music"]'::jsonb`),
  modality: varchar('modality', { length: 20 }).notNull().default('in_person'),
  onlineAccessMode: varchar('online_access_mode', { length: 30 }),
  onlineAccessUrl: varchar('online_access_url', { length: 500 }),
  startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
  endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
  timezone: varchar('timezone', { length: 50 }).notNull().default('America/Santiago'),
  salesStartAt: timestamp('sales_start_at', { withTimezone: true }),
  salesEndAt: timestamp('sales_end_at', { withTimezone: true }),
  venueName: varchar('venue_name', { length: 180 }).notNull(),
  venueAddress: varchar('venue_address', { length: 255 }).notNull(),
  venueCommune: varchar('venue_commune', { length: 120 }),
  venueRegion: varchar('venue_region', { length: 120 }),
  totalCapacity: integer('total_capacity'),
  maxTicketsPerOrder: integer('max_tickets_per_order').notNull().default(10),
  minAge: integer('min_age'),
  visibility: varchar('visibility', { length: 20 }).notNull().default('public'),
  inviteCodeHash: varchar('invite_code_hash', { length: 128 }),
  currency: varchar('currency', { length: 10 }).notNull().default('CLP'),
  legalOrganizerSnapshot: jsonb('legal_organizer_snapshot').$type<TicketLegalOrganizerSnapshot | null>(),
  status: varchar('status', { length: 25 }).notNull().default('draft'),
  publishedAt: timestamp('published_at', { withTimezone: true }),
  cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
  cancellationReason: text('cancellation_reason'),
  settings: jsonb('settings').$type<Partial<TicketEventSettings>>().notNull().default(sql`'{}'::jsonb`),
  seriesId: uuid('series_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  slugUniqueIdx: uniqueIndex('ticket_events_slug_unique_idx').on(table.slug),
  accountStatusIdx: index('ticket_events_account_status_idx').on(table.accountId, table.status, table.startsAt),
  publicDiscoveryIdx: index('ticket_events_public_discovery_idx').on(table.status, table.visibility, table.startsAt),
  validStatusCheck: check(
    'ticket_events_status_check',
    sql`${table.status} IN ('draft', 'scheduled', 'published', 'sales_paused', 'sold_out', 'completed', 'cancelled')`,
  ),
  validVisibilityCheck: check(
    'ticket_events_visibility_check',
    sql`${table.visibility} IN ('public', 'private', 'invite_only')`,
  ),
  validModalityCheck: check(
    'ticket_events_modality_check',
    sql`${table.modality} IN ('in_person', 'online', 'hybrid')`,
  ),
  createdByUserFkIdx: index('ticket_events_created_by_user_fk_idx').on(table.createdByUserId).where(sql`${table.createdByUserId} IS NOT NULL`),
  organizerFkIdx: index('ticket_events_organizer_fk_idx').on(table.organizerId),
  venueFkIdx: index('ticket_events_venue_fk_idx').on(table.venueId).where(sql`${table.venueId} IS NOT NULL`),
}));

export const ticketTypes = pgTable('ticket_types', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  eventId: uuid('event_id').references(() => ticketEvents.id, { onDelete: 'cascade' }).notNull(),
  name: varchar('name', { length: 120 }).notNull(),
  description: text('description').notNull().default(''),
  kind: varchar('kind', { length: 20 }).notNull().default('paid'),
  priceAmount: integer('price_amount').notNull().default(0),
  currency: varchar('currency', { length: 10 }).notNull().default('CLP'),
  quota: integer('quota').notNull(),
  soldCount: integer('sold_count').notNull().default(0),
  reservedCount: integer('reserved_count').notNull().default(0),
  minPerOrder: integer('min_per_order').notNull().default(1),
  maxPerOrder: integer('max_per_order').notNull().default(10),
  salesStartAt: timestamp('sales_start_at', { withTimezone: true }),
  salesEndAt: timestamp('sales_end_at', { withTimezone: true }),
  visibility: varchar('visibility', { length: 20 }).notNull().default('public'),
  sortOrder: integer('sort_order').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  pricePhases: jsonb('price_phases').$type<TicketPricePhase[]>().notNull().default(sql`'[]'::jsonb`),
  admitsPerUnit: integer('admits_per_unit').notNull().default(1),
  flexiblePrice: boolean('flexible_price').notNull().default(false),
  requiresApproval: boolean('requires_approval').notNull().default(false),
  passEventIds: jsonb('pass_event_ids').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  eventSortIdx: index('ticket_types_event_sort_idx').on(table.eventId, table.sortOrder),
  accountIdx: index('ticket_types_account_idx').on(table.accountId),
  nonNegativePriceCheck: check('ticket_types_price_nonneg_check', sql`${table.priceAmount} >= 0`),
  inventoryInvariantCheck: check(
    'ticket_types_inventory_invariant_check',
    sql`${table.quota} >= 0 AND ${table.soldCount} >= 0 AND ${table.reservedCount} >= 0 AND (${table.soldCount} + ${table.reservedCount}) <= ${table.quota}`,
  ),
  validKindCheck: check(
    'ticket_types_kind_check',
    sql`${table.kind} IN ('paid', 'free', 'invitation', 'courtesy')`,
  ),
}));

export const ticketCoupons = pgTable('ticket_coupons', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  eventId: uuid('event_id').references(() => ticketEvents.id, { onDelete: 'cascade' }),
  code: varchar('code', { length: 64 }).notNull(),
  description: text('description'),
  discountType: varchar('discount_type', { length: 20 }).notNull().default('percent'),
  discountValue: integer('discount_value').notNull(),
  maxUses: integer('max_uses'),
  usedCount: integer('used_count').notNull().default(0),
  minOrderAmount: integer('min_order_amount').notNull().default(0),
  applicableTicketTypeIds: jsonb('applicable_ticket_type_ids').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  startsAt: timestamp('starts_at', { withTimezone: true }),
  endsAt: timestamp('ends_at', { withTimezone: true }),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  accountCodeUniqueIdx: uniqueIndex('ticket_coupons_account_code_unique_idx').on(table.accountId, sql`lower(${table.code})`),
  eventIdx: index('ticket_coupons_event_idx').on(table.eventId),
}));

export const ticketPromotions = pgTable('ticket_promotions', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  eventId: uuid('event_id').references(() => ticketEvents.id, { onDelete: 'cascade' }).notNull(),
  name: varchar('name', { length: 140 }).notNull(),
  kind: varchar('kind', { length: 30 }).notNull().default('discount'),
  config: jsonb('config').$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
  startsAt: timestamp('starts_at', { withTimezone: true }),
  endsAt: timestamp('ends_at', { withTimezone: true }),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  accountFkIdx: index('ticket_promotions_account_fk_idx').on(table.accountId),
  eventFkIdx: index('ticket_promotions_event_fk_idx').on(table.eventId),
}));

export const ticketPromoters = pgTable('ticket_promoters', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  eventId: uuid('event_id').references(() => ticketEvents.id, { onDelete: 'cascade' }).notNull(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
  name: varchar('name', { length: 140 }).notNull(),
  email: varchar('email', { length: 255 }),
  code: varchar('code', { length: 64 }).notNull(),
  notes: text('notes'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  eventCodeUniqueIdx: uniqueIndex('ticket_promoters_event_code_unique_idx').on(table.eventId, sql`lower(${table.code})`),
  accountFkIdx: index('ticket_promoters_account_fk_idx').on(table.accountId),
  userFkIdx: index('ticket_promoters_user_fk_idx').on(table.userId).where(sql`${table.userId} IS NOT NULL`),
}));

export const ticketOrders = pgTable('ticket_orders', {
  id: uuid('id').primaryKey().defaultRandom(),
  publicId: varchar('public_id', { length: 32 }).notNull(),
  accessTokenHash: varchar('access_token_hash', { length: 64 }).notNull(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  eventId: uuid('event_id').references(() => ticketEvents.id, { onDelete: 'restrict' }).notNull(),
  buyerUserId: uuid('buyer_user_id').references(() => users.id, { onDelete: 'set null' }),
  buyerFirstName: varchar('buyer_first_name', { length: 120 }).notNull(),
  buyerLastName: varchar('buyer_last_name', { length: 120 }).notNull(),
  buyerEmail: varchar('buyer_email', { length: 255 }).notNull(),
  buyerPhone: varchar('buyer_phone', { length: 40 }),
  buyerExtraData: jsonb('buyer_extra_data').$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
  marketingOptIn: boolean('marketing_opt_in').notNull().default(false),
  privacyAcceptedAt: timestamp('privacy_accepted_at', { withTimezone: true }).notNull().defaultNow(),
  couponId: uuid('coupon_id').references(() => ticketCoupons.id, { onDelete: 'set null' }),
  promoterId: uuid('promoter_id').references(() => ticketPromoters.id, { onDelete: 'set null' }),
  subtotalAmount: integer('subtotal_amount').notNull(),
  discountAmount: integer('discount_amount').notNull().default(0),
  platformFeeAmount: integer('platform_fee_amount').notNull().default(0),
  totalAmount: integer('total_amount').notNull(),
  currency: varchar('currency', { length: 10 }).notNull().default('CLP'),
  paymentMethod: varchar('payment_method', { length: 30 }).notNull().default('mercadopago'),
  transferReference: varchar('transfer_reference', { length: 160 }),
  status: varchar('status', { length: 30 }).notNull().default('pending'),
  idempotencyKey: varchar('idempotency_key', { length: 120 }).notNull(),
  refundedAmount: integer('refunded_amount').notNull().default(0),
  channel: varchar('channel', { length: 20 }).notNull().default('online'),
  trafficSource: varchar('traffic_source', { length: 60 }),
  addonsAmount: integer('addons_amount').notNull().default(0),
  donationAmount: integer('donation_amount').notNull().default(0),
  giftCardId: uuid('gift_card_id'),
  giftCardAmount: integer('gift_card_amount').notNull().default(0),
  referralCode: varchar('referral_code', { length: 16 }),
  referredByOrderId: uuid('referred_by_order_id'),
  recoverySentAt: timestamp('recovery_sent_at', { withTimezone: true }),
  expiresAt: timestamp('expires_at', { withTimezone: true }),
  paidAt: timestamp('paid_at', { withTimezone: true }),
  refundedAt: timestamp('refunded_at', { withTimezone: true }),
  cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  publicIdUniqueIdx: uniqueIndex('ticket_orders_public_id_unique_idx').on(table.publicId),
  eventIdempotencyUniqueIdx: uniqueIndex('ticket_orders_event_idempotency_unique_idx').on(table.eventId, table.idempotencyKey),
  accountCreatedIdx: index('ticket_orders_account_created_idx').on(table.accountId, table.createdAt),
  eventStatusIdx: index('ticket_orders_event_status_idx').on(table.eventId, table.status),
  buyerEmailIdx: index('ticket_orders_buyer_email_idx').on(table.buyerEmail),
  zeroPlatformFeeCheck: check('ticket_orders_zero_platform_fee_check', sql`${table.platformFeeAmount} = 0`),
  validStatusCheck: check(
    'ticket_orders_status_check',
    sql`${table.status} IN ('pending', 'awaiting_payment', 'paid', 'payment_pending', 'payment_review', 'refund_pending', 'failed', 'expired', 'partially_refunded', 'refunded', 'cancelled')`,
  ),
  buyerUserFkIdx: index('ticket_orders_buyer_user_fk_idx').on(table.buyerUserId).where(sql`${table.buyerUserId} IS NOT NULL`),
  couponFkIdx: index('ticket_orders_coupon_fk_idx').on(table.couponId).where(sql`${table.couponId} IS NOT NULL`),
  promoterFkIdx: index('ticket_orders_promoter_fk_idx').on(table.promoterId).where(sql`${table.promoterId} IS NOT NULL`),
}));

export const ticketOrderItems = pgTable('ticket_order_items', {
  id: uuid('id').primaryKey().defaultRandom(),
  orderId: uuid('order_id').references(() => ticketOrders.id, { onDelete: 'cascade' }).notNull(),
  ticketTypeId: uuid('ticket_type_id').references(() => ticketTypes.id, { onDelete: 'restrict' }).notNull(),
  ticketTypeNameSnapshot: varchar('ticket_type_name_snapshot', { length: 120 }).notNull(),
  quantity: integer('quantity').notNull(),
  unitPrice: integer('unit_price').notNull(),
  discountAmount: integer('discount_amount').notNull().default(0),
  subtotalAmount: integer('subtotal_amount').notNull(),
}, (table) => ({
  orderIdx: index('ticket_order_items_order_idx').on(table.orderId),
  qtyPositiveCheck: check('ticket_order_items_qty_check', sql`${table.quantity} > 0`),
  ticketTypeFkIdx: index('ticket_order_items_ticket_type_fk_idx').on(table.ticketTypeId),
}));

export const ticketInventoryReservations = pgTable('ticket_inventory_reservations', {
  id: uuid('id').primaryKey().defaultRandom(),
  orderId: uuid('order_id').references(() => ticketOrders.id, { onDelete: 'cascade' }).notNull(),
  ticketTypeId: uuid('ticket_type_id').references(() => ticketTypes.id, { onDelete: 'cascade' }).notNull(),
  quantity: integer('quantity').notNull(),
  status: varchar('status', { length: 20 }).notNull().default('active'),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  releasedAt: timestamp('released_at', { withTimezone: true }),
}, (table) => ({
  orderIdx: index('ticket_inventory_reservations_order_idx').on(table.orderId),
  activeExpiryIdx: index('ticket_inventory_reservations_active_expiry_idx')
    .on(table.status, table.expiresAt)
    .where(sql`${table.status} = 'active'`),
  ticketTypeFkIdx: index('ticket_inventory_reservations_ticket_type_fk_idx').on(table.ticketTypeId),
}));

export const ticketPayments = pgTable('ticket_payments', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  orderId: uuid('order_id').references(() => ticketOrders.id, { onDelete: 'cascade' }).notNull(),
  provider: varchar('provider', { length: 30 }).notNull(),
  providerPreferenceId: varchar('provider_preference_id', { length: 255 }),
  providerPaymentId: varchar('provider_payment_id', { length: 255 }),
  providerMerchantOrderId: varchar('provider_merchant_order_id', { length: 255 }),
  checkoutUrl: text('checkout_url'),
  amount: integer('amount').notNull(),
  providerFeeAmount: integer('provider_fee_amount'),
  netReceivedAmount: integer('net_received_amount'),
  currency: varchar('currency', { length: 10 }).notNull().default('CLP'),
  status: varchar('status', { length: 30 }).notNull().default('created'),
  providerStatusDetail: varchar('provider_status_detail', { length: 120 }),
  confirmedVia: varchar('confirmed_via', { length: 30 }),
  rawResponse: jsonb('raw_response').$type<Record<string, unknown> | null>(),
  confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  orderIdx: index('ticket_payments_order_idx').on(table.orderId),
  providerPaymentUniqueIdx: uniqueIndex('ticket_payments_provider_payment_unique_idx')
    .on(table.provider, table.providerPaymentId)
    .where(sql`${table.providerPaymentId} IS NOT NULL`),
  validStatusCheck: check(
    'ticket_payments_status_check',
    sql`${table.status} IN ('created', 'pending', 'approved', 'rejected', 'voided', 'refunded', 'in_dispute')`,
  ),
  accountFkIdx: index('ticket_payments_account_fk_idx').on(table.accountId),
}));

export const ticketPaymentWebhookEvents = pgTable('ticket_payment_webhook_events', {
  id: uuid('id').primaryKey().defaultRandom(),
  provider: varchar('provider', { length: 30 }).notNull(),
  externalEventId: varchar('external_event_id', { length: 255 }),
  topic: varchar('topic', { length: 80 }),
  signatureValid: boolean('signature_valid').notNull().default(false),
  orderId: uuid('order_id').references(() => ticketOrders.id, { onDelete: 'set null' }),
  payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
  processingStatus: varchar('processing_status', { length: 25 }).notNull().default('received'),
  errorMessage: text('error_message'),
  receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
  processedAt: timestamp('processed_at', { withTimezone: true }),
}, (table) => ({
  providerEventUniqueIdx: uniqueIndex('ticket_payment_webhook_events_provider_event_idx')
    .on(table.provider, table.externalEventId)
    .where(sql`${table.externalEventId} IS NOT NULL`),
  orderIdx: index('ticket_payment_webhook_events_order_idx').on(table.orderId),
}));

export const ticketAttendees = pgTable('ticket_attendees', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  eventId: uuid('event_id').references(() => ticketEvents.id, { onDelete: 'cascade' }).notNull(),
  orderId: uuid('order_id').references(() => ticketOrders.id, { onDelete: 'cascade' }).notNull(),
  firstName: varchar('first_name', { length: 120 }).notNull(),
  lastName: varchar('last_name', { length: 120 }).notNull(),
  email: varchar('email', { length: 255 }).notNull(),
  phone: varchar('phone', { length: 40 }),
  extraFields: jsonb('extra_fields').$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
  marketingOptIn: boolean('marketing_opt_in').notNull().default(false),
  privacyAcceptedAt: timestamp('privacy_accepted_at', { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  eventEmailIdx: index('ticket_attendees_event_email_idx').on(table.eventId, table.email),
  orderIdx: index('ticket_attendees_order_idx').on(table.orderId),
  accountFkIdx: index('ticket_attendees_account_fk_idx').on(table.accountId),
}));

export const tickets = pgTable('tickets', {
  id: uuid('id').primaryKey().defaultRandom(),
  publicCode: varchar('public_code', { length: 32 }).notNull(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  eventId: uuid('event_id').references(() => ticketEvents.id, { onDelete: 'cascade' }).notNull(),
  orderId: uuid('order_id').references(() => ticketOrders.id, { onDelete: 'cascade' }).notNull(),
  orderItemId: uuid('order_item_id').references(() => ticketOrderItems.id, { onDelete: 'cascade' }).notNull(),
  ticketTypeId: uuid('ticket_type_id').references(() => ticketTypes.id, { onDelete: 'restrict' }).notNull(),
  attendeeId: uuid('attendee_id').references(() => ticketAttendees.id, { onDelete: 'cascade' }).notNull(),
  seatId: uuid('seat_id'),
  seatLabel: varchar('seat_label', { length: 80 }),
  status: varchar('status', { length: 20 }).notNull().default('valid'),
  issuedAt: timestamp('issued_at', { withTimezone: true }).notNull().defaultNow(),
  checkedInAt: timestamp('checked_in_at', { withTimezone: true }),
  voidedAt: timestamp('voided_at', { withTimezone: true }),
  voidReason: text('void_reason'),
  isInside: boolean('is_inside').notNull().default(false),
  lastMovementAt: timestamp('last_movement_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  publicCodeUniqueIdx: uniqueIndex('tickets_public_code_unique_idx').on(table.publicCode),
  eventStatusIdx: index('tickets_event_status_idx').on(table.eventId, table.status),
  orderIdx: index('tickets_order_idx').on(table.orderId),
  validStatusCheck: check(
    'tickets_status_check',
    sql`${table.status} IN ('valid', 'used', 'voided', 'refunded', 'transferred')`,
  ),
  accountFkIdx: index('tickets_account_fk_idx').on(table.accountId),
  attendeeFkIdx: index('tickets_attendee_fk_idx').on(table.attendeeId),
  orderItemFkIdx: index('tickets_order_item_fk_idx').on(table.orderItemId),
  seatFkIdx: index('tickets_seat_fk_idx').on(table.seatId).where(sql`${table.seatId} IS NOT NULL`),
  ticketTypeFkIdx: index('tickets_ticket_type_fk_idx').on(table.ticketTypeId),
}));

export const ticketTokens = pgTable('ticket_tokens', {
  id: uuid('id').primaryKey().defaultRandom(),
  ticketId: uuid('ticket_id').references(() => tickets.id, { onDelete: 'cascade' }).notNull(),
  tokenHash: varchar('token_hash', { length: 64 }).notNull(),
  tokenEncrypted: text('token_encrypted'),
  status: varchar('status', { length: 20 }).notNull().default('active'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  rotatedAt: timestamp('rotated_at', { withTimezone: true }),
}, (table) => ({
  tokenHashUniqueIdx: uniqueIndex('ticket_tokens_token_hash_unique_idx').on(table.tokenHash),
  ticketIdx: index('ticket_tokens_ticket_idx').on(table.ticketId),
}));

export const ticketAccessPoints = pgTable('ticket_access_points', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  eventId: uuid('event_id').references(() => ticketEvents.id, { onDelete: 'cascade' }).notNull(),
  name: varchar('name', { length: 120 }).notNull(),
  status: varchar('status', { length: 20 }).notNull().default('active'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  eventIdx: index('ticket_access_points_event_idx').on(table.eventId),
  accountFkIdx: index('ticket_access_points_account_fk_idx').on(table.accountId),
}));

export const ticketCheckins = pgTable('ticket_checkins', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  eventId: uuid('event_id').references(() => ticketEvents.id, { onDelete: 'cascade' }).notNull(),
  ticketId: uuid('ticket_id').references(() => tickets.id, { onDelete: 'set null' }),
  accessPointId: uuid('access_point_id').references(() => ticketAccessPoints.id, { onDelete: 'set null' }),
  operatorUserId: uuid('operator_user_id').references(() => users.id, { onDelete: 'set null' }),
  deviceId: varchar('device_id', { length: 120 }).notNull(),
  idempotencyKey: varchar('idempotency_key', { length: 120 }).notNull(),
  result: varchar('result', { length: 25 }).notNull(),
  source: varchar('source', { length: 25 }).notNull().default('camera'),
  scannedAt: timestamp('scanned_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  eventIdempotencyUniqueIdx: uniqueIndex('ticket_checkins_event_idempotency_idx').on(table.eventId, table.idempotencyKey),
  singleAdmittedTicketIdx: uniqueIndex('ticket_checkins_event_admitted_idx')
    .on(table.ticketId, table.eventId)
    .where(sql`${table.result} = 'admitted' AND ${table.ticketId} IS NOT NULL`),
  eventCreatedIdx: index('ticket_checkins_event_created_idx').on(table.eventId, table.createdAt),
  accessPointFkIdx: index('ticket_checkins_access_point_fk_idx').on(table.accessPointId).where(sql`${table.accessPointId} IS NOT NULL`),
  accountFkIdx: index('ticket_checkins_account_fk_idx').on(table.accountId),
  operatorUserFkIdx: index('ticket_checkins_operator_user_fk_idx').on(table.operatorUserId).where(sql`${table.operatorUserId} IS NOT NULL`),
  ticketFkIdx: index('ticket_checkins_ticket_fk_idx').on(table.ticketId).where(sql`${table.ticketId} IS NOT NULL`),
}));

export const ticketRefunds = pgTable('ticket_refunds', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  orderId: uuid('order_id').references(() => ticketOrders.id, { onDelete: 'cascade' }).notNull(),
  paymentId: uuid('payment_id').references(() => ticketPayments.id, { onDelete: 'restrict' }).notNull(),
  requestedByUserId: uuid('requested_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  amount: integer('amount').notNull(),
  currency: varchar('currency', { length: 10 }).notNull().default('CLP'),
  reason: text('reason').notNull(),
  status: varchar('status', { length: 20 }).notNull().default('processing'),
  providerRefundId: varchar('provider_refund_id', { length: 255 }),
  attempts: integer('attempts').notNull().default(1),
  lastError: text('last_error'),
  ticketIds: jsonb('ticket_ids').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  idempotencyKey: varchar('idempotency_key', { length: 120 }).notNull(),
  requestedAt: timestamp('requested_at', { withTimezone: true }).notNull().defaultNow(),
  completedAt: timestamp('completed_at', { withTimezone: true }),
}, (table) => ({
  idempotencyUniqueIdx: uniqueIndex('ticket_refunds_idempotency_unique_idx').on(table.idempotencyKey),
  orderIdx: index('ticket_refunds_order_idx').on(table.orderId),
  accountFkIdx: index('ticket_refunds_account_fk_idx').on(table.accountId),
  paymentFkIdx: index('ticket_refunds_payment_fk_idx').on(table.paymentId),
  requestedByUserFkIdx: index('ticket_refunds_requested_by_user_fk_idx').on(table.requestedByUserId).where(sql`${table.requestedByUserId} IS NOT NULL`),
}));

export const ticketStaffAssignments = pgTable('ticket_staff_assignments', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  eventId: uuid('event_id').references(() => ticketEvents.id, { onDelete: 'cascade' }),
  role: varchar('role', { length: 30 }).notNull(),
  grantedByUserId: uuid('granted_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  accountUserIdx: index('ticket_staff_assignments_account_user_idx').on(table.accountId, table.userId),
  validRoleCheck: check(
    'ticket_staff_assignments_role_check',
    sql`${table.role} IN ('organizer_admin', 'producer', 'finance', 'access', 'marketing')`,
  ),
  eventFkIdx: index('ticket_staff_assignments_event_fk_idx').on(table.eventId).where(sql`${table.eventId} IS NOT NULL`),
  grantedByUserFkIdx: index('ticket_staff_assignments_granted_by_user_fk_idx').on(table.grantedByUserId).where(sql`${table.grantedByUserId} IS NOT NULL`),
  userFkIdx: index('ticket_staff_assignments_user_fk_idx').on(table.userId),
}));

export const ticketDeliveries = pgTable('ticket_deliveries', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  orderId: uuid('order_id').references(() => ticketOrders.id, { onDelete: 'cascade' }).notNull(),
  recipientEmail: varchar('recipient_email', { length: 255 }).notNull(),
  kind: varchar('kind', { length: 40 }).notNull(),
  status: varchar('status', { length: 20 }).notNull().default('queued'),
  attempts: integer('attempts').notNull().default(0),
  nextRetryAt: timestamp('next_retry_at', { withTimezone: true }).notNull().defaultNow(),
  providerMessageId: varchar('provider_message_id', { length: 255 }),
  errorMessage: text('error_message'),
  payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  sentAt: timestamp('sent_at', { withTimezone: true }),
}, (table) => ({
  retryQueueIdx: index('ticket_deliveries_retry_queue_idx').on(table.status, table.nextRetryAt),
  orderIdx: index('ticket_deliveries_order_idx').on(table.orderId),
  accountFkIdx: index('ticket_deliveries_account_fk_idx').on(table.accountId),
}));

export const ticketAuditLogs = pgTable('ticket_audit_logs', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }),
  eventId: uuid('event_id').references(() => ticketEvents.id, { onDelete: 'set null' }),
  actorUserId: uuid('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
  entityType: varchar('entity_type', { length: 60 }).notNull(),
  entityId: varchar('entity_id', { length: 120 }).notNull(),
  action: varchar('action', { length: 80 }).notNull(),
  metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
  ipAddress: varchar('ip_address', { length: 64 }),
  userAgent: varchar('user_agent', { length: 500 }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  accountCreatedIdx: index('ticket_audit_logs_account_created_idx').on(table.accountId, table.createdAt),
  entityIdx: index('ticket_audit_logs_entity_idx').on(table.entityType, table.entityId),
  actorUserFkIdx: index('ticket_audit_logs_actor_user_fk_idx').on(table.actorUserId).where(sql`${table.actorUserId} IS NOT NULL`),
  eventFkIdx: index('ticket_audit_logs_event_fk_idx').on(table.eventId).where(sql`${table.eventId} IS NOT NULL`),
}));

export const ticketPlanConfigs = pgTable('ticket_plan_configs', {
  id: uuid('id').primaryKey().defaultRandom(),
  planId: varchar('plan_id', { length: 40 }).notNull(),
  name: varchar('name', { length: 120 }).notNull(),
  billingMode: varchar('billing_mode', { length: 25 }).notNull(),
  priceClp: integer('price_clp').notNull().default(0),
  currency: varchar('currency', { length: 10 }).notNull().default('CLP'),
  isHypothesis: boolean('is_hypothesis').notNull().default(true),
  isActive: boolean('is_active').notNull().default(true),
  limits: jsonb('limits').$type<TicketPlanLimitsConfig>().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  planIdUniqueIdx: uniqueIndex('ticket_plan_configs_plan_id_unique_idx').on(table.planId),
}));

export const ticketEventLicenses = pgTable('ticket_event_licenses', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  eventId: uuid('event_id').references(() => ticketEvents.id, { onDelete: 'set null' }),
  planId: varchar('plan_id', { length: 40 }).notNull(),
  paymentOrderId: uuid('payment_order_id'),
  status: varchar('status', { length: 25 }).notNull().default('active'),
  grantedAt: timestamp('granted_at', { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp('expires_at', { withTimezone: true }),
}, (table) => ({
  accountIdx: index('ticket_event_licenses_account_idx').on(table.accountId, table.status),
  eventFkIdx: index('ticket_event_licenses_event_fk_idx').on(table.eventId).where(sql`${table.eventId} IS NOT NULL`),
}));

export type TicketSeatMapLayoutSection = {
  id: string;
  name: string;
  color: string;
  rows: number;
  cols: number;
  ticketTypeId?: string | null;
};

export type TicketSeatMapLayout = {
  stageLabel?: string;
  sections: TicketSeatMapLayoutSection[];
};

export const ticketSeatMaps = pgTable('ticket_seat_maps', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  venueId: uuid('venue_id').references(() => ticketVenues.id, { onDelete: 'set null' }),
  eventId: uuid('event_id').references(() => ticketEvents.id, { onDelete: 'cascade' }).notNull(),
  name: varchar('name', { length: 140 }).notNull(),
  layout: jsonb('layout').$type<TicketSeatMapLayout>().notNull().default(sql`'{"sections":[]}'::jsonb`),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  eventUniqueIdx: uniqueIndex('ticket_seat_maps_event_unique_idx').on(table.eventId),
  accountFkIdx: index('ticket_seat_maps_account_fk_idx').on(table.accountId),
  venueFkIdx: index('ticket_seat_maps_venue_fk_idx').on(table.venueId).where(sql`${table.venueId} IS NOT NULL`),
}));

export const ticketSeats = pgTable('ticket_seats', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  eventId: uuid('event_id').references(() => ticketEvents.id, { onDelete: 'cascade' }).notNull(),
  seatMapId: uuid('seat_map_id').references(() => ticketSeatMaps.id, { onDelete: 'cascade' }).notNull(),
  ticketTypeId: uuid('ticket_type_id').references(() => ticketTypes.id, { onDelete: 'set null' }),
  section: varchar('section', { length: 80 }).notNull(),
  rowLabel: varchar('row_label', { length: 20 }).notNull(),
  seatNumber: varchar('seat_number', { length: 20 }).notNull(),
  label: varchar('label', { length: 80 }).notNull(),
  posX: integer('pos_x').notNull().default(0),
  posY: integer('pos_y').notNull().default(0),
  status: varchar('status', { length: 20 }).notNull().default('available'),
  orderId: uuid('order_id').references(() => ticketOrders.id, { onDelete: 'set null' }),
  reservedUntil: timestamp('reserved_until', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  eventLabelUniqueIdx: uniqueIndex('ticket_seats_event_label_unique_idx').on(table.eventId, sql`lower(${table.label})`),
  eventStatusIdx: index('ticket_seats_event_status_idx').on(table.eventId, table.status),
  accountFkIdx: index('ticket_seats_account_fk_idx').on(table.accountId),
  orderFkIdx: index('ticket_seats_order_fk_idx').on(table.orderId).where(sql`${table.orderId} IS NOT NULL`),
  seatMapFkIdx: index('ticket_seats_seat_map_fk_idx').on(table.seatMapId),
  ticketTypeFkIdx: index('ticket_seats_ticket_type_fk_idx').on(table.ticketTypeId).where(sql`${table.ticketTypeId} IS NOT NULL`),
}));

export const ticketWaitlistEntries = pgTable('ticket_waitlist_entries', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  eventId: uuid('event_id').references(() => ticketEvents.id, { onDelete: 'cascade' }).notNull(),
  ticketTypeId: uuid('ticket_type_id').references(() => ticketTypes.id, { onDelete: 'set null' }),
  email: varchar('email', { length: 255 }).notNull(),
  fullName: varchar('full_name', { length: 160 }).notNull(),
  phone: varchar('phone', { length: 40 }),
  quantity: integer('quantity').notNull().default(1),
  status: varchar('status', { length: 20 }).notNull().default('waiting'),
  notifiedAt: timestamp('notified_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  eventEmailWaitingIdx: uniqueIndex('ticket_waitlist_event_email_waiting_idx')
    .on(table.eventId, sql`lower(${table.email})`)
    .where(sql`${table.status} = 'waiting'`),
  accountFkIdx: index('ticket_waitlist_entries_account_fk_idx').on(table.accountId),
  eventFkIdx: index('ticket_waitlist_entries_event_fk_idx').on(table.eventId),
  ticketTypeFkIdx: index('ticket_waitlist_entries_ticket_type_fk_idx').on(table.ticketTypeId).where(sql`${table.ticketTypeId} IS NOT NULL`),
}));

export const ticketTransfers = pgTable('ticket_transfers', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  eventId: uuid('event_id').references(() => ticketEvents.id, { onDelete: 'cascade' }).notNull(),
  ticketId: uuid('ticket_id').references(() => tickets.id, { onDelete: 'cascade' }).notNull(),
  fromOrderId: uuid('from_order_id').references(() => ticketOrders.id, { onDelete: 'cascade' }).notNull(),
  fromEmail: varchar('from_email', { length: 255 }).notNull(),
  fromName: varchar('from_name', { length: 160 }).notNull(),
  toEmail: varchar('to_email', { length: 255 }).notNull(),
  toName: varchar('to_name', { length: 160 }).notNull(),
  status: varchar('status', { length: 20 }).notNull().default('completed'),
  transferredAt: timestamp('transferred_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  ticketIdx: index('ticket_transfers_ticket_idx').on(table.ticketId, table.transferredAt),
  accountFkIdx: index('ticket_transfers_account_fk_idx').on(table.accountId),
  eventFkIdx: index('ticket_transfers_event_fk_idx').on(table.eventId),
  fromOrderFkIdx: index('ticket_transfers_from_order_fk_idx').on(table.fromOrderId),
}));

export const ticketApiKeys = pgTable('ticket_api_keys', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  name: varchar('name', { length: 120 }).notNull(),
  keyPrefix: varchar('key_prefix', { length: 24 }).notNull(),
  keyHash: varchar('key_hash', { length: 64 }).notNull(),
  scopes: jsonb('scopes').$type<string[]>().notNull().default(sql`'["read:events","read:orders","read:attendees"]'::jsonb`),
  isActive: boolean('is_active').notNull().default(true),
  lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
  createdByUserId: uuid('created_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  hashUniqueIdx: uniqueIndex('ticket_api_keys_hash_unique_idx').on(table.keyHash),
  accountIdx: index('ticket_api_keys_account_idx').on(table.accountId, table.isActive),
  createdByUserFkIdx: index('ticket_api_keys_created_by_user_fk_idx').on(table.createdByUserId).where(sql`${table.createdByUserId} IS NOT NULL`),
}));

export const ticketWebhookEndpoints = pgTable('ticket_webhook_endpoints', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  url: text('url').notNull(),
  secretEncrypted: text('secret_encrypted').notNull(),
  events: jsonb('events').$type<string[]>().notNull().default(sql`'["order.paid","ticket.checked_in","ticket.transferred","event.cancelled"]'::jsonb`),
  isActive: boolean('is_active').notNull().default(true),
  lastStatusCode: integer('last_status_code'),
  lastDeliveredAt: timestamp('last_delivered_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  accountIdx: index('ticket_webhook_endpoints_account_idx').on(table.accountId, table.isActive),
}));

export const ticketWebhookDeliveries = pgTable('ticket_webhook_deliveries', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  endpointId: uuid('endpoint_id').references(() => ticketWebhookEndpoints.id, { onDelete: 'cascade' }).notNull(),
  eventName: varchar('event_name', { length: 60 }).notNull(),
  payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
  responseStatus: integer('response_status'),
  status: varchar('status', { length: 20 }).notNull().default('sent'),
  errorMessage: text('error_message'),
  deliveredAt: timestamp('delivered_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  endpointIdx: index('ticket_webhook_deliveries_endpoint_idx').on(table.endpointId, table.deliveredAt),
  accountFkIdx: index('ticket_webhook_deliveries_account_fk_idx').on(table.accountId),
}));

// ── Funciones modernas (migración 0250) ──────────────────────────────────────

const createdAtCol = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const accountCol = () => uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull();
const eventCol = () => uuid('event_id').references(() => ticketEvents.id, { onDelete: 'cascade' }).notNull();

export const ticketAddons = pgTable('ticket_addons', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: accountCol(),
  eventId: eventCol(),
  name: varchar('name', { length: 120 }).notNull(),
  description: text('description').notNull().default(''),
  priceAmount: integer('price_amount').notNull().default(0),
  stock: integer('stock'),
  soldCount: integer('sold_count').notNull().default(0),
  reservedCount: integer('reserved_count').notNull().default(0),
  maxPerOrder: integer('max_per_order').notNull().default(10),
  ticketTypeIds: jsonb('ticket_type_ids').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  sortOrder: integer('sort_order').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: createdAtCol(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  eventIdx: index('ticket_addons_event_idx').on(table.eventId, table.sortOrder),
  accountFkIdx: index('ticket_addons_account_fk_idx').on(table.accountId),
}));

export const ticketOrderAddons = pgTable('ticket_order_addons', {
  id: uuid('id').primaryKey().defaultRandom(),
  orderId: uuid('order_id').references(() => ticketOrders.id, { onDelete: 'cascade' }).notNull(),
  addonId: uuid('addon_id').references(() => ticketAddons.id, { onDelete: 'restrict' }).notNull(),
  nameSnapshot: varchar('name_snapshot', { length: 120 }).notNull(),
  quantity: integer('quantity').notNull(),
  redeemedQuantity: integer('redeemed_quantity').notNull().default(0),
  unitPrice: integer('unit_price').notNull(),
  subtotalAmount: integer('subtotal_amount').notNull(),
  status: varchar('status', { length: 20 }).notNull().default('reserved'),
  createdAt: createdAtCol(),
}, (table) => ({
  orderIdx: index('ticket_order_addons_order_idx').on(table.orderId),
  addonFkIdx: index('ticket_order_addons_addon_fk_idx').on(table.addonId),
}));

export const ticketRefundRequests = pgTable('ticket_refund_requests', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: accountCol(),
  eventId: eventCol(),
  orderId: uuid('order_id').references(() => ticketOrders.id, { onDelete: 'cascade' }).notNull(),
  ticketIds: jsonb('ticket_ids').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  reason: text('reason').notNull(),
  status: varchar('status', { length: 20 }).notNull().default('pending'),
  responseNote: text('response_note'),
  resolvedByUserId: uuid('resolved_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: createdAtCol(),
  resolvedAt: timestamp('resolved_at', { withTimezone: true }),
}, (table) => ({
  openIdx: uniqueIndex('ticket_refund_requests_open_idx').on(table.orderId).where(sql`${table.status} IN ('pending', 'processing')`),
  accountIdx: index('ticket_refund_requests_account_idx').on(table.accountId, table.status, table.createdAt),
  eventFkIdx: index('ticket_refund_requests_event_fk_idx').on(table.eventId),
  orderFkIdx: index('ticket_refund_requests_order_fk_idx').on(table.orderId),
  resolvedByUserFkIdx: index('ticket_refund_requests_resolved_by_user_fk_idx').on(table.resolvedByUserId).where(sql`${table.resolvedByUserId} IS NOT NULL`),
}));

export const ticketResaleListings = pgTable('ticket_resale_listings', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: accountCol(),
  eventId: eventCol(),
  ticketId: uuid('ticket_id').references(() => tickets.id, { onDelete: 'cascade' }).notNull(),
  sellerOrderId: uuid('seller_order_id').references(() => ticketOrders.id, { onDelete: 'cascade' }).notNull(),
  buyerOrderId: uuid('buyer_order_id').references(() => ticketOrders.id, { onDelete: 'set null' }),
  priceAmount: integer('price_amount').notNull(),
  status: varchar('status', { length: 20 }).notNull().default('active'),
  refundStatus: varchar('refund_status', { length: 20 }),
  reservedUntil: timestamp('reserved_until', { withTimezone: true }),
  createdAt: createdAtCol(),
  soldAt: timestamp('sold_at', { withTimezone: true }),
}, (table) => ({
  openTicketIdx: uniqueIndex('ticket_resale_open_ticket_idx').on(table.ticketId).where(sql`${table.status} IN ('active', 'reserved')`),
  eventIdx: index('ticket_resale_event_idx').on(table.eventId, table.status),
  accountFkIdx: index('ticket_resale_listings_account_fk_idx').on(table.accountId),
  buyerOrderFkIdx: index('ticket_resale_listings_buyer_order_fk_idx').on(table.buyerOrderId).where(sql`${table.buyerOrderId} IS NOT NULL`),
  sellerOrderFkIdx: index('ticket_resale_listings_seller_order_fk_idx').on(table.sellerOrderId),
  ticketFkIdx: index('ticket_resale_listings_ticket_fk_idx').on(table.ticketId),
}));

export const ticketQueueEntries = pgTable('ticket_queue_entries', {
  id: uuid('id').primaryKey().defaultRandom(),
  eventId: eventCol(),
  tokenHash: varchar('token_hash', { length: 64 }).notNull(),
  position: bigserial('position', { mode: 'number' }).notNull(),
  status: varchar('status', { length: 20 }).notNull().default('waiting'),
  lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
  admittedUntil: timestamp('admitted_until', { withTimezone: true }),
  createdAt: createdAtCol(),
}, (table) => ({
  tokenIdx: uniqueIndex('ticket_queue_token_idx').on(table.tokenHash),
  eventIdx: index('ticket_queue_event_idx').on(table.eventId, table.status, table.position),
}));

export const ticketCampaigns = pgTable('ticket_campaigns', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: accountCol(),
  eventId: uuid('event_id').references(() => ticketEvents.id, { onDelete: 'cascade' }),
  kind: varchar('kind', { length: 20 }).notNull().default('attendees'),
  audience: varchar('audience', { length: 30 }).notNull(),
  subject: varchar('subject', { length: 160 }).notNull(),
  body: text('body').notNull(),
  status: varchar('status', { length: 20 }).notNull().default('sending'),
  createdByUserId: uuid('created_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: createdAtCol(),
  finishedAt: timestamp('finished_at', { withTimezone: true }),
}, (table) => ({
  accountIdx: index('ticket_campaigns_account_idx').on(table.accountId, table.createdAt),
  createdByUserFkIdx: index('ticket_campaigns_created_by_user_fk_idx').on(table.createdByUserId).where(sql`${table.createdByUserId} IS NOT NULL`),
  eventFkIdx: index('ticket_campaigns_event_fk_idx').on(table.eventId).where(sql`${table.eventId} IS NOT NULL`),
}));

export const ticketCampaignRecipients = pgTable('ticket_campaign_recipients', {
  id: uuid('id').primaryKey().defaultRandom(),
  campaignId: uuid('campaign_id').references(() => ticketCampaigns.id, { onDelete: 'cascade' }).notNull(),
  email: varchar('email', { length: 255 }).notNull(),
  name: varchar('name', { length: 240 }).notNull().default(''),
  status: varchar('status', { length: 20 }).notNull().default('queued'),
  errorMessage: text('error_message'),
  sentAt: timestamp('sent_at', { withTimezone: true }),
}, (table) => ({
  uniqueRecipientIdx: uniqueIndex('ticket_campaign_recipients_unique_idx').on(table.campaignId, sql`lower(${table.email})`),
  queueIdx: index('ticket_campaign_recipients_queue_idx').on(table.status).where(sql`${table.status} = 'queued'`),
}));

export const ticketEmailOptouts = pgTable('ticket_email_optouts', {
  accountId: accountCol(),
  email: varchar('email', { length: 255 }).notNull(),
  createdAt: createdAtCol(),
}, (table) => ({
  pk: primaryKey({ name: 'ticket_email_optouts_pk', columns: [table.accountId, table.email] }),
}));

export const ticketFollows = pgTable('ticket_follows', {
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  organizerId: uuid('organizer_id').references(() => ticketOrganizers.id, { onDelete: 'cascade' }).notNull(),
  createdAt: createdAtCol(),
}, (table) => ({
  pk: primaryKey({ name: 'ticket_follows_pk', columns: [table.userId, table.organizerId] }),
  organizerIdx: index('ticket_follows_organizer_idx').on(table.organizerId),
}));

export const ticketFavorites = pgTable('ticket_favorites', {
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  eventId: eventCol(),
  createdAt: createdAtCol(),
}, (table) => ({
  pk: primaryKey({ name: 'ticket_favorites_pk', columns: [table.userId, table.eventId] }),
  eventFkIdx: index('ticket_favorites_event_fk_idx').on(table.eventId),
}));

export const ticketReviews = pgTable('ticket_reviews', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: accountCol(),
  eventId: eventCol(),
  organizerId: uuid('organizer_id').references(() => ticketOrganizers.id, { onDelete: 'cascade' }).notNull(),
  orderId: uuid('order_id').references(() => ticketOrders.id, { onDelete: 'cascade' }).notNull(),
  authorName: varchar('author_name', { length: 140 }).notNull(),
  rating: integer('rating').notNull(),
  comment: text('comment').notNull().default(''),
  reply: text('reply'),
  repliedAt: timestamp('replied_at', { withTimezone: true }),
  createdAt: createdAtCol(),
}, (table) => ({
  orderIdx: uniqueIndex('ticket_reviews_order_idx').on(table.orderId),
  organizerIdx: index('ticket_reviews_organizer_idx').on(table.organizerId, table.createdAt),
  accountFkIdx: index('ticket_reviews_account_fk_idx').on(table.accountId),
  eventFkIdx: index('ticket_reviews_event_fk_idx').on(table.eventId),
}));

export const ticketEventDailyStats = pgTable('ticket_event_daily_stats', {
  eventId: eventCol(),
  day: date('day').notNull(),
  source: varchar('source', { length: 60 }).notNull().default('directo'),
  views: integer('views').notNull().default(0),
  checkoutStarts: integer('checkout_starts').notNull().default(0),
}, (table) => ({
  pk: primaryKey({ name: 'ticket_event_daily_stats_pk', columns: [table.eventId, table.day, table.source] }),
}));

export const ticketGiftCards = pgTable('ticket_gift_cards', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: accountCol(),
  code: varchar('code', { length: 40 }).notNull(),
  initialAmount: integer('initial_amount').notNull(),
  balance: integer('balance').notNull(),
  recipientName: varchar('recipient_name', { length: 160 }),
  recipientEmail: varchar('recipient_email', { length: 255 }),
  note: text('note'),
  source: varchar('source', { length: 20 }).notNull().default('manual'),
  isActive: boolean('is_active').notNull().default(true),
  expiresAt: timestamp('expires_at', { withTimezone: true }),
  createdAt: createdAtCol(),
}, (table) => ({
  codeIdx: uniqueIndex('ticket_gift_cards_code_idx').on(table.accountId, sql`lower(${table.code})`),
}));

export const ticketPassAdmissions = pgTable('ticket_pass_admissions', {
  ticketId: uuid('ticket_id').references(() => tickets.id, { onDelete: 'cascade' }).notNull(),
  eventId: eventCol(),
  isInside: boolean('is_inside').notNull().default(true),
  admittedAt: timestamp('admitted_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  pk: primaryKey({ name: 'ticket_pass_admissions_pk', columns: [table.ticketId, table.eventId] }),
  eventFkIdx: index('ticket_pass_admissions_event_fk_idx').on(table.eventId),
}));

export const ticketWalletMovements = pgTable('ticket_wallet_movements', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: accountCol(),
  eventId: eventCol(),
  ticketId: uuid('ticket_id').references(() => tickets.id, { onDelete: 'cascade' }).notNull(),
  kind: varchar('kind', { length: 20 }).notNull(),
  amount: integer('amount').notNull(),
  method: varchar('method', { length: 20 }),
  description: varchar('description', { length: 200 }).notNull().default(''),
  operatorUserId: uuid('operator_user_id').references(() => users.id, { onDelete: 'set null' }),
  idempotencyKey: varchar('idempotency_key', { length: 120 }).notNull(),
  createdAt: createdAtCol(),
}, (table) => ({
  idempotencyIdx: uniqueIndex('ticket_wallet_idempotency_idx').on(table.eventId, table.idempotencyKey),
  ticketIdx: index('ticket_wallet_ticket_idx').on(table.ticketId, table.createdAt),
  accountFkIdx: index('ticket_wallet_movements_account_fk_idx').on(table.accountId),
  operatorUserFkIdx: index('ticket_wallet_movements_operator_user_fk_idx').on(table.operatorUserId).where(sql`${table.operatorUserId} IS NOT NULL`),
}));

export const ticketAccessRequests = pgTable('ticket_access_requests', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: accountCol(),
  eventId: eventCol(),
  ticketTypeId: uuid('ticket_type_id').references(() => ticketTypes.id, { onDelete: 'cascade' }).notNull(),
  fullName: varchar('full_name', { length: 160 }).notNull(),
  email: varchar('email', { length: 255 }).notNull(),
  message: text('message').notNull().default(''),
  quantity: integer('quantity').notNull().default(1),
  status: varchar('status', { length: 20 }).notNull().default('pending'),
  accessNonce: varchar('access_nonce', { length: 64 }).notNull(),
  orderId: uuid('order_id').references(() => ticketOrders.id, { onDelete: 'set null' }),
  createdAt: createdAtCol(),
  resolvedAt: timestamp('resolved_at', { withTimezone: true }),
}, (table) => ({
  openIdx: uniqueIndex('ticket_access_requests_open_idx').on(table.ticketTypeId, sql`lower(${table.email})`).where(sql`${table.status} IN ('pending', 'approved')`),
  eventIdx: index('ticket_access_requests_event_idx').on(table.eventId, table.status, table.createdAt),
  accountFkIdx: index('ticket_access_requests_account_fk_idx').on(table.accountId),
  orderFkIdx: index('ticket_access_requests_order_fk_idx').on(table.orderId).where(sql`${table.orderId} IS NOT NULL`),
  ticketTypeFkIdx: index('ticket_access_requests_ticket_type_fk_idx').on(table.ticketTypeId),
}));
