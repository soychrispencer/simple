import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  jsonb,
  pgTable,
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
