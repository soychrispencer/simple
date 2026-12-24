import { sql } from 'drizzle-orm';
import { index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';
import { accounts, users } from './users.js';

// Publicidad en Instagram y Facebook que Simple publica por sus clientes (migración 0220).
export const metaAdCampaigns = pgTable('meta_ad_campaigns', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'set null' }),
  userId: uuid('user_id').references(() => users.id).notNull(),
  vertical: varchar('vertical', { length: 20 }).notNull(),
  targetType: varchar('target_type', { length: 30 }).notNull(), // 'agenda_profile' | 'listing' | …
  targetId: varchar('target_id', { length: 64 }).notNull(),
  targetLabel: varchar('target_label', { length: 160 }).notNull(),
  destinationUrl: text('destination_url').notNull(),
  headline: varchar('headline', { length: 80 }).notNull(),
  primaryText: varchar('primary_text', { length: 600 }).notNull(),
  imageUrl: text('image_url'),
  callToAction: varchar('call_to_action', { length: 30 }).notNull().default('BOOK_NOW'),
  geo: jsonb('geo').$type<{ mode?: 'local' | 'country'; city?: string | null; radiusKm?: number | null; ageMin?: number | null; ageMax?: number | null; interests?: Array<{ id: string; name: string }> | null; instagramReelUrl?: string | null }>().notNull().default({}),
  dailyBudgetClp: integer('daily_budget_clp').notNull(),
  durationDays: integer('duration_days').notNull(),
  budgetClp: integer('budget_clp').notNull(),
  feeClp: integer('fee_clp').notNull(),
  chargeClp: integer('charge_clp').notNull(),
  // draft → pending_payment → paid (esperando publicar) → in_review → active → completed | rejected | failed | cancelled
  status: varchar('status', { length: 20 }).notNull().default('draft'),
  paymentStatus: varchar('payment_status', { length: 20 }).notNull().default('unpaid'),
  paymentOrderId: varchar('payment_order_id', { length: 80 }),
  paidAt: timestamp('paid_at'),
  startAt: timestamp('start_at'),
  endAt: timestamp('end_at'),
  metaCampaignId: varchar('meta_campaign_id', { length: 40 }),
  metaAdSetId: varchar('meta_ad_set_id', { length: 40 }),
  metaCreativeId: varchar('meta_creative_id', { length: 40 }),
  metaAdId: varchar('meta_ad_id', { length: 40 }),
  metaReviewStatus: varchar('meta_review_status', { length: 40 }),
  lastError: text('last_error'),
  spendClp: integer('spend_clp').notNull().default(0),
  impressions: integer('impressions').notNull().default(0),
  clicks: integer('clicks').notNull().default(0),
  feePercent: integer('fee_percent'),
  vatPercent: integer('vat_percent'),
  vatClp: integer('vat_clp').notNull().default(0),
  creditAppliedClp: integer('credit_applied_clp').notNull().default(0),
  serviceId: uuid('service_id'),
  offerPercent: integer('offer_percent'),
  promotionId: uuid('promotion_id'),
  approvedEmailAt: timestamp('approved_email_at'),
  settledAt: timestamp('settled_at'),
  channels: jsonb('channels').$type<Array<'meta' | 'google'>>().notNull().default(['meta']),
  channelStats: jsonb('channel_stats').$type<Partial<Record<'meta' | 'google', { status?: string; review?: string | null; error?: string | null; spendClp?: number; impressions?: number; clicks?: number }>>>().notNull().default({}),
  googleAssets: jsonb('google_assets').$type<{ headlines: string[]; descriptions: string[]; keywords: string[] }>(),
  googleCustomerId: varchar('google_customer_id', { length: 20 }),
  googleCampaignId: varchar('google_campaign_id', { length: 30 }),
  lastSyncedAt: timestamp('last_synced_at'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
}, (table) => ({
  accountIdx: index('meta_ad_campaigns_account_idx').on(table.accountId, table.vertical),
  statusIdx: index('meta_ad_campaigns_status_idx').on(table.status),
  userFkIdx: index('meta_ad_campaigns_user_fk_idx').on(table.userId),
}));

// Cuenta de Google Ads de cada anunciante (Google exige una por profesional), bajo el MCC de Simple.
export const googleAdsAccounts = pgTable('google_ads_accounts', {
  id: uuid('id').primaryKey().defaultRandom(),
  vertical: varchar('vertical', { length: 20 }).notNull(),
  targetId: varchar('target_id', { length: 64 }).notNull(),
  customerId: varchar('customer_id', { length: 20 }).notNull(),
  linkedBy: uuid('linked_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (table) => ({
  targetIdx: uniqueIndex('google_ads_accounts_target_idx').on(table.vertical, table.targetId),
  linkedByFkIdx: index('google_ads_accounts_linked_by_fk_idx').on(table.linkedBy).where(sql`${table.linkedBy} IS NOT NULL`),
}));

// Saldo a favor en publicidad: presupuesto no gastado o anuncio rechazado (+) y saldo usado (−).
export const metaAdCredits = pgTable('meta_ad_credits', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').references(() => users.id).notNull(),
  campaignId: uuid('campaign_id').references(() => metaAdCampaigns.id, { onDelete: 'set null' }),
  amountClp: integer('amount_clp').notNull(),
  reason: varchar('reason', { length: 20 }).notNull(), // 'unspent' | 'rejected' | 'failed' | 'used' | 'adjustment'
  note: varchar('note', { length: 200 }),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (table) => ({
  userIdx: index('meta_ad_credits_user_idx').on(table.userId),
}));
