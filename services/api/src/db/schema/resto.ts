import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { accounts, users } from './users.js';

/**
 * SimpleResto — Tenant. El Business es `accounts` (Core); Location es la unidad
 * operativa (local, food truck, dark kitchen). Todo hecho operativo lleva ambos ids.
 */
export const restoLocations = pgTable('resto_locations', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  name: varchar('name', { length: 120 }).notNull(),
  businessType: varchar('business_type', { length: 40 }).notNull(),
  countryCode: varchar('country_code', { length: 2 }).notNull(),
  currency: varchar('currency', { length: 3 }).notNull(),
  timezone: varchar('timezone', { length: 64 }).notNull(),
  addressLine: varchar('address_line', { length: 200 }),
  phone: varchar('phone', { length: 40 }),
  /** `{ capabilities: { hasTables, hasDelivery, hasInventory, hasKitchen }, flags: { [flag]: boolean } }` */
  settings: jsonb('settings').notNull().default(sql`'{}'::jsonb`),
  status: varchar('status', { length: 20 }).notNull().default('active'),
  version: integer('version').notNull().default(1),
  createdByUserId: uuid('created_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  notes: text('notes'),
}, (table) => ({
  accountIdx: index('resto_locations_account_idx').on(table.accountId, table.createdAt),
  accountNameIdx: uniqueIndex('resto_locations_account_name_idx')
    .on(table.accountId, sql`lower(${table.name})`)
    .where(sql`${table.status} = 'active'`),
  statusCheck: check('resto_locations_status_check', sql`${table.status} IN ('active', 'archived')`),
  currencyCheck: check('resto_locations_currency_check', sql`${table.currency} ~ '^[A-Z]{3}$'`),
}));

/**
 * SimpleResto — Catalog (ADR-007). Categorías y productos viven en el Business;
 * el precio (`resto_offers`) y la disponibilidad (`resto_product_availability`)
 * son por Location. El precio usa la moneda del local, en unidad mínima entera.
 */
export const restoCategories = pgTable('resto_categories', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  name: varchar('name', { length: 80 }).notNull(),
  position: integer('position').notNull().default(0),
  status: varchar('status', { length: 20 }).notNull().default('active'),
  version: integer('version').notNull().default(1),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  accountIdx: index('resto_categories_account_idx').on(table.accountId, table.position),
  accountNameIdx: uniqueIndex('resto_categories_account_name_idx')
    .on(table.accountId, sql`lower(${table.name})`)
    .where(sql`${table.status} = 'active'`),
  statusCheck: check('resto_categories_status_check', sql`${table.status} IN ('active', 'archived')`),
}));

export const restoProducts = pgTable('resto_products', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  categoryId: uuid('category_id').references(() => restoCategories.id, { onDelete: 'set null' }),
  name: varchar('name', { length: 120 }).notNull(),
  description: varchar('description', { length: 500 }),
  status: varchar('status', { length: 20 }).notNull().default('draft'),
  position: integer('position').notNull().default(0),
  version: integer('version').notNull().default(1),
  createdByUserId: uuid('created_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  accountIdx: index('resto_products_account_idx').on(table.accountId, table.status),
  categoryIdx: index('resto_products_category_idx').on(table.categoryId),
  accountNameIdx: uniqueIndex('resto_products_account_name_idx')
    .on(table.accountId, sql`lower(${table.name})`)
    .where(sql`${table.status} <> 'archived'`),
  statusCheck: check('resto_products_status_check', sql`${table.status} IN ('draft', 'published', 'archived')`),
}));

export const restoOffers = pgTable('resto_offers', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  productId: uuid('product_id').references(() => restoProducts.id, { onDelete: 'cascade' }).notNull(),
  locationId: uuid('location_id').references(() => restoLocations.id, { onDelete: 'cascade' }).notNull(),
  amountMinor: integer('amount_minor').notNull(),
  currency: varchar('currency', { length: 3 }).notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  productLocationIdx: uniqueIndex('resto_offers_product_location_idx').on(table.productId, table.locationId),
  locationIdx: index('resto_offers_location_idx').on(table.locationId),
  amountCheck: check('resto_offers_amount_check', sql`${table.amountMinor} >= 0`),
}));

export const restoProductAvailability = pgTable('resto_product_availability', {
  productId: uuid('product_id').references(() => restoProducts.id, { onDelete: 'cascade' }).notNull(),
  locationId: uuid('location_id').references(() => restoLocations.id, { onDelete: 'cascade' }).notNull(),
  available: boolean('available').notNull().default(true),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  pk: primaryKey({ columns: [table.productId, table.locationId], name: 'resto_product_availability_pk' }),
}));
