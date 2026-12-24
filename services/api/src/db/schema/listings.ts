import { sql } from 'drizzle-orm';
import { boolean, decimal, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';
import { publicProfiles } from './social.js';
import { accounts, users } from './users.js';

// Listings table
export const listings = pgTable('listings', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'set null' }),
  ownerId: uuid('owner_id').references(() => users.id).notNull(),
  vertical: varchar('vertical', { length: 20 }).notNull(), // 'autos' | 'propiedades'
  section: varchar('section', { length: 20 }).notNull(), // 'sale' | 'rent' | 'auction' | 'project'
  title: varchar('title', { length: 255 }).notNull(),
  description: text('description'),
  priceLabel: varchar('price_label', { length: 100 }),
  location: varchar('location', { length: 255 }),
  locationData: jsonb('location_data'), // GeoPoint
  hrefSlug: varchar('href_slug', { length: 255 }).unique(),
  status: varchar('status', { length: 20 }).notNull().default('draft'), // 'draft' | 'active' | 'paused' | 'sold' | 'archived'
  rawData: jsonb('raw_data').notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
  expiresAt: timestamp('expires_at'),
});

// Saved listings table
export const savedListings = pgTable('saved_listings', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').references(() => users.id).notNull(),
  listingId: uuid('listing_id').references(() => listings.id).notNull(),
  savedAt: timestamp('saved_at').notNull().defaultNow(),
}, (table) => ({
  uniqueUserListing: uniqueIndex('unique_user_listing').on(table.userId, table.listingId),
  listingFkIdx: index('saved_listings_listing_fk_idx').on(table.listingId),
}));

export const listingDrafts = pgTable('listing_drafts', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').references(() => users.id).notNull(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }),
  vertical: varchar('vertical', { length: 20 }).notNull(),
  draftData: jsonb('draft_data').notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
}, (table) => ({
  uniqueAccountUserVerticalDraft: uniqueIndex('listing_drafts_account_user_vertical_idx')
    .on(table.userId, table.accountId, table.vertical)
    .where(sql`${table.accountId} IS NOT NULL`),
  uniqueLegacyUserVerticalDraft: uniqueIndex('listing_drafts_user_vertical_legacy_idx')
    .on(table.userId, table.vertical)
    .where(sql`${table.accountId} IS NULL`),
  accountFkIdx: index('listing_drafts_account_fk_idx').on(table.accountId).where(sql`${table.accountId} IS NOT NULL`),
  userFkIdx: index('listing_drafts_user_fk_idx').on(table.userId),
}));

// Follows table
export const follows = pgTable('follows', {
  id: uuid('id').primaryKey().defaultRandom(),
  followerId: uuid('follower_id').references(() => users.id).notNull(),
  followeeId: uuid('followee_id').references(() => users.id).notNull(),
  vertical: varchar('vertical', { length: 20 }).notNull(), // 'autos' | 'propiedades'
  followedAt: timestamp('followed_at').notNull().defaultNow(),
}, (table) => ({
  uniqueFollow: uniqueIndex('unique_follow').on(table.followerId, table.followeeId, table.vertical),
  followeeFkIdx: index('follows_followee_fk_idx').on(table.followeeId),
}));

// Boost orders table
export const boostOrders = pgTable('boost_orders', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id),
  userId: uuid('user_id').references(() => users.id).notNull(),
  targetType: varchar('target_type', { length: 32 }).notNull().default('listing'),
  targetId: uuid('target_id'),
  listingId: uuid('listing_id'),
  vertical: varchar('vertical', { length: 20 }).notNull(),
  section: varchar('section', { length: 20 }).notNull(),
  planId: varchar('plan_id', { length: 50 }).notNull(), // 'boost_starter' | 'boost_pro' | 'boost_max'
  days: integer('days').notNull(),
  price: decimal('price', { precision: 10, scale: 2 }).notNull(),
  status: varchar('status', { length: 20 }).notNull().default('scheduled'), // 'scheduled' | 'active' | 'paused' | 'ended'
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
  startsAt: timestamp('starts_at'),
  endsAt: timestamp('ends_at'),
}, (table) => ({
  userFkIdx: index('boost_orders_user_fk_idx').on(table.userId),
}));

export const marketplaceOperatorProducts = pgTable('marketplace_operator_products', {
  id: uuid('id').primaryKey().defaultRandom(),
  publicProfileId: uuid('public_profile_id').references(() => publicProfiles.id, { onDelete: 'cascade' }).notNull(),
  vertical: varchar('vertical', { length: 20 }).notNull(),
  name: varchar('name', { length: 160 }).notNull(),
  description: text('description'),
  imageUrl: varchar('image_url', { length: 500 }),
  category: varchar('category', { length: 40 }).notNull().default('other'),
  price: decimal('price', { precision: 10, scale: 2 }).notNull(),
  promoPrice: decimal('promo_price', { precision: 10, scale: 2 }),
  currency: varchar('currency', { length: 10 }).notNull().default('CLP'),
  stock: integer('stock'),
  sku: varchar('sku', { length: 80 }),
  isActive: boolean('is_active').notNull().default(true),
  position: integer('position').notNull().default(0),
  metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
}, (table) => ({
  profileIdx: index('marketplace_operator_products_profile_idx').on(table.publicProfileId),
  verticalActiveIdx: index('marketplace_operator_products_vertical_active_idx').on(table.vertical, table.isActive),
}));
