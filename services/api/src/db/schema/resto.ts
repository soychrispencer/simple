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
  /** Dirección pública del menú (`/[slug]`). Única en toda la plataforma. */
  slug: varchar('slug', { length: 60 }).notNull(),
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
  slugIdx: uniqueIndex('resto_locations_slug_idx').on(sql`lower(${table.slug})`),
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
  /** URL del storage propio (`/api/media/upload`); nunca una URL externa. */
  imageUrl: varchar('image_url', { length: 1000 }),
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

/**
 * Modificadores (extras/opciones) por producto. Un grupo define cuántas opciones
 * se eligen (min/max); cada opción suma un delta de precio entero, en la moneda
 * del local donde se venda. Ninguna vertical del Core tiene algo equivalente
 * (tiendas usa variantes con stock propio, que es otro concepto).
 */
export const restoModifierGroups = pgTable('resto_modifier_groups', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  productId: uuid('product_id').references(() => restoProducts.id, { onDelete: 'cascade' }).notNull(),
  name: varchar('name', { length: 80 }).notNull(),
  minSelect: integer('min_select').notNull().default(0),
  maxSelect: integer('max_select').notNull().default(1),
  position: integer('position').notNull().default(0),
}, (table) => ({
  productIdx: index('resto_modifier_groups_product_idx').on(table.productId, table.position),
  selectCheck: check('resto_modifier_groups_select_check', sql`${table.minSelect} >= 0 AND ${table.maxSelect} >= 1 AND ${table.minSelect} <= ${table.maxSelect}`),
}));

export const restoModifierOptions = pgTable('resto_modifier_options', {
  id: uuid('id').primaryKey().defaultRandom(),
  groupId: uuid('group_id').references(() => restoModifierGroups.id, { onDelete: 'cascade' }).notNull(),
  name: varchar('name', { length: 80 }).notNull(),
  priceDeltaMinor: integer('price_delta_minor').notNull().default(0),
  position: integer('position').notNull().default(0),
}, (table) => ({
  groupIdx: index('resto_modifier_options_group_idx').on(table.groupId, table.position),
  priceCheck: check('resto_modifier_options_price_check', sql`${table.priceDeltaMinor} >= 0`),
}));

/**
 * Fase 3 — mesas del salón. `publicToken` va en el QR (`/[slug]/mesa/[token]`):
 * no es adivinable y se puede regenerar si un QR circula donde no debe.
 * El estado (libre / pedido nuevo / ocupada) se deriva de los pedidos abiertos.
 */
export const restoTables = pgTable('resto_tables', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  locationId: uuid('location_id').references(() => restoLocations.id, { onDelete: 'cascade' }).notNull(),
  name: varchar('name', { length: 40 }).notNull(),
  zone: varchar('zone', { length: 40 }),
  capacity: integer('capacity'),
  publicToken: varchar('public_token', { length: 32 }).notNull(),
  position: integer('position').notNull().default(0),
  status: varchar('status', { length: 20 }).notNull().default('active'),
  version: integer('version').notNull().default(1),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  tokenIdx: uniqueIndex('resto_tables_public_token_idx').on(table.publicToken),
  nameIdx: uniqueIndex('resto_tables_location_name_idx').on(table.locationId, sql`lower(${table.name})`).where(sql`${table.status} = 'active'`),
  locationIdx: index('resto_tables_location_idx').on(table.locationId, table.status, table.position),
  statusCheck: check('resto_tables_status_check', sql`${table.status} IN ('active', 'archived')`),
  capacityCheck: check('resto_tables_capacity_check', sql`${table.capacity} IS NULL OR (${table.capacity} >= 1 AND ${table.capacity} <= 99)`),
}));

export const RESTO_ORDER_STATUSES = ['received', 'preparing', 'ready', 'served', 'closed', 'cancelled'] as const;
export type RestoOrderStatus = (typeof RESTO_ORDER_STATUSES)[number];

/**
 * Pedido del local. Montos enteros en la moneda del local, calculados siempre en
 * el servidor. `trackingToken` permite al cliente seguir su pedido sin cuenta.
 * `tableName` guarda el nombre de la mesa al momento del pedido.
 */
export const restoOrders = pgTable('resto_orders', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  locationId: uuid('location_id').references(() => restoLocations.id, { onDelete: 'cascade' }).notNull(),
  tableId: uuid('table_id').references(() => restoTables.id, { onDelete: 'set null' }),
  tableName: varchar('table_name', { length: 40 }),
  number: integer('number').notNull(),
  channel: varchar('channel', { length: 20 }).notNull(),
  status: varchar('status', { length: 20 }).notNull().default('received'),
  trackingToken: varchar('tracking_token', { length: 32 }).notNull(),
  customerName: varchar('customer_name', { length: 60 }),
  note: varchar('note', { length: 280 }),
  currency: varchar('currency', { length: 3 }).notNull(),
  pricesIncludeTax: boolean('prices_include_tax').notNull(),
  subtotalMinor: integer('subtotal_minor').notNull(),
  taxMinor: integer('tax_minor').notNull(),
  totalMinor: integer('total_minor').notNull(),
  itemCount: integer('item_count').notNull(),
  version: integer('version').notNull().default(1),
  placedAt: timestamp('placed_at', { withTimezone: true }).notNull().defaultNow(),
  acceptedAt: timestamp('accepted_at', { withTimezone: true }),
  readyAt: timestamp('ready_at', { withTimezone: true }),
  servedAt: timestamp('served_at', { withTimezone: true }),
  closedAt: timestamp('closed_at', { withTimezone: true }),
  cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
  cancelReason: varchar('cancel_reason', { length: 200 }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  trackingIdx: uniqueIndex('resto_orders_tracking_token_idx').on(table.trackingToken),
  numberIdx: uniqueIndex('resto_orders_location_number_idx').on(table.locationId, table.number),
  statusIdx: index('resto_orders_location_status_idx').on(table.locationId, table.status, table.placedAt),
  tableOpenIdx: index('resto_orders_table_open_idx').on(table.tableId).where(sql`${table.status} NOT IN ('closed', 'cancelled')`),
  statusCheck: check('resto_orders_status_check', sql`${table.status} IN ('received', 'preparing', 'ready', 'served', 'closed', 'cancelled')`),
  channelCheck: check('resto_orders_channel_check', sql`${table.channel} IN ('table')`),
  amountsCheck: check('resto_orders_amounts_check', sql`${table.subtotalMinor} >= 0 AND ${table.taxMinor} >= 0 AND ${table.totalMinor} >= 0 AND ${table.itemCount} >= 1`),
}));

/** Snapshot de una opción elegida: si después cambia la carta, el pedido no cambia. */
export type RestoOrderItemModifier = { group: string; option: string; priceDeltaMinor: number };

export const restoOrderItems = pgTable('resto_order_items', {
  id: uuid('id').primaryKey().defaultRandom(),
  orderId: uuid('order_id').references(() => restoOrders.id, { onDelete: 'cascade' }).notNull(),
  productId: uuid('product_id').references(() => restoProducts.id, { onDelete: 'set null' }),
  name: varchar('name', { length: 120 }).notNull(),
  basePriceMinor: integer('base_price_minor').notNull(),
  unitPriceMinor: integer('unit_price_minor').notNull(),
  modifiers: jsonb('modifiers').$type<RestoOrderItemModifier[]>().notNull().default(sql`'[]'::jsonb`),
  quantity: integer('quantity').notNull(),
  note: varchar('note', { length: 140 }),
  lineTotalMinor: integer('line_total_minor').notNull(),
  position: integer('position').notNull().default(0),
}, (table) => ({
  orderIdx: index('resto_order_items_order_idx').on(table.orderId, table.position),
  quantityCheck: check('resto_order_items_quantity_check', sql`${table.quantity} >= 1 AND ${table.quantity} <= 50`),
  amountsCheck: check('resto_order_items_amounts_check', sql`${table.basePriceMinor} >= 0 AND ${table.unitPriceMinor} >= ${table.basePriceMinor} AND ${table.lineTotalMinor} = ${table.unitPriceMinor} * ${table.quantity}`),
}));
