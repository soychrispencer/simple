import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  index,
  integer,
  numeric,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
  type AnyPgColumn,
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
  createdByUserFkIdx: index('resto_locations_created_by_user_fk_idx').on(table.createdByUserId).where(sql`${table.createdByUserId} IS NOT NULL`),
}));

/**
 * SimpleResto — Catalog (ADR-007). Categorías y productos viven en el Business;
 * el precio (`resto_offers`) y la disponibilidad (`resto_product_availability`)
 * son por Location. El precio usa la moneda del local, en unidad mínima entera.
 */
/** `days`: 1 = lunes … 7 = domingo. Si `to` no es posterior a `from`, termina al día siguiente. */
export type RestoSchedule = { days: number[]; from: string; to: string };

/** Puesto de preparación (Fase 18). */
export const restoStations = pgTable('resto_stations', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  name: varchar('name', { length: 40 }).notNull(),
  position: integer('position').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  accountNameIdx: uniqueIndex('resto_stations_account_name_idx').on(table.accountId, sql`lower(${table.name})`),
}));

/** Precio por horario (Fase 19). `price` fija el valor; `percent` y `amount` rebajan. */
export const restoPriceRules = pgTable('resto_price_rules', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  locationId: uuid('location_id').references(() => restoLocations.id, { onDelete: 'cascade' }).notNull(),
  name: varchar('name', { length: 60 }).notNull(),
  kind: varchar('kind', { length: 10 }).$type<'percent' | 'amount' | 'price'>().notNull(),
  value: integer('value').notNull(),
  categoryIds: jsonb('category_ids').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  productIds: jsonb('product_ids').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  schedule: jsonb('schedule').$type<RestoSchedule>().notNull(),
  active: boolean('active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  locationIdx: index('resto_price_rules_location_idx').on(table.locationId),
  accountFkIdx: index('resto_price_rules_account_fk_idx').on(table.accountId),
}));

export const restoCategories = pgTable('resto_categories', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  name: varchar('name', { length: 80 }).notNull(),
  translations: jsonb('translations').$type<Record<string, string>>().notNull().default(sql`'{}'::jsonb`),
  position: integer('position').notNull().default(0),
  /** Puesto que prepara sus productos; null = cocina. */
  stationId: uuid('station_id').references((): AnyPgColumn => restoStations.id, { onDelete: 'set null' }),
  /** Cuándo la ve el cliente; null = siempre. */
  schedule: jsonb('schedule').$type<RestoSchedule>(),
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
  stationFkIdx: index('resto_categories_station_fk_idx').on(table.stationId).where(sql`${table.stationId} IS NOT NULL`),
}));

export const restoProducts = pgTable('resto_products', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  categoryId: uuid('category_id').references(() => restoCategories.id, { onDelete: 'set null' }),
  name: varchar('name', { length: 120 }).notNull(),
  description: varchar('description', { length: 500 }),
  /** URL del storage propio (`/api/media/upload`); nunca una URL externa. */
  imageUrl: varchar('image_url', { length: 1000 }),
  /** null = el local aún no lo informa; [] = informó que no contiene ninguno. */
  allergens: jsonb('allergens').$type<string[]>(),
  diets: jsonb('diets').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  translations: jsonb('translations').$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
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
  createdByUserFkIdx: index('resto_products_created_by_user_fk_idx').on(table.createdByUserId).where(sql`${table.createdByUserId} IS NOT NULL`),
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
  accountFkIdx: index('resto_offers_account_fk_idx').on(table.accountId),
}));

export const restoProductAvailability = pgTable('resto_product_availability', {
  productId: uuid('product_id').references(() => restoProducts.id, { onDelete: 'cascade' }).notNull(),
  locationId: uuid('location_id').references(() => restoLocations.id, { onDelete: 'cascade' }).notNull(),
  available: boolean('available').notNull().default(true),
  /** Porciones que quedan; null = sin contar. En 0 queda agotado. */
  remaining: integer('remaining'),
  /** Lo agotó el inventario, no una persona: también lo repone. */
  byStock: boolean('by_stock').notNull().default(false),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  pk: primaryKey({ columns: [table.productId, table.locationId], name: 'resto_product_availability_pk' }),
  locationFkIdx: index('resto_product_availability_location_fk_idx').on(table.locationId),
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
  accountFkIdx: index('resto_modifier_groups_account_fk_idx').on(table.accountId),
}));

export const restoModifierOptions = pgTable('resto_modifier_options', {
  id: uuid('id').primaryKey().defaultRandom(),
  groupId: uuid('group_id').references(() => restoModifierGroups.id, { onDelete: 'cascade' }).notNull(),
  name: varchar('name', { length: 80 }).notNull(),
  priceDeltaMinor: integer('price_delta_minor').notNull().default(0),
  position: integer('position').notNull().default(0),
  /** La opción es otro producto de la carta (combo): usa su estación, su stock y su receta. */
  productId: uuid('product_id').references(() => restoProducts.id, { onDelete: 'set null' }),
}, (table) => ({
  groupIdx: index('resto_modifier_options_group_idx').on(table.groupId, table.position),
  priceCheck: check('resto_modifier_options_price_check', sql`${table.priceDeltaMinor} >= 0`),
  productFkIdx: index('resto_modifier_options_product_fk_idx').on(table.productId).where(sql`${table.productId} IS NOT NULL`),
}));

/**
 * Fase 3 — mesas del salón. `publicToken` va en el QR (`/[slug]/mesa/[token]`):
 * no es adivinable y se puede regenerar si un QR circula donde no debe.
 * El estado (libre / pedido nuevo / ocupada) se deriva de los pedidos abiertos.
 */
export type RestoTableShape = 'square' | 'round';

export const restoTables = pgTable('resto_tables', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  locationId: uuid('location_id').references(() => restoLocations.id, { onDelete: 'cascade' }).notNull(),
  name: varchar('name', { length: 40 }).notNull(),
  zone: varchar('zone', { length: 40 }),
  capacity: integer('capacity'),
  publicToken: varchar('public_token', { length: 32 }).notNull(),
  position: integer('position').notNull().default(0),
  /** Plano del salón, en una cuadrícula de 24 columnas. null = todavía sin ubicar. */
  floorX: integer('floor_x'),
  floorY: integer('floor_y'),
  floorW: integer('floor_w').notNull().default(4),
  floorH: integer('floor_h').notNull().default(4),
  shape: varchar('shape', { length: 10 }).$type<RestoTableShape>().notNull().default('square'),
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
  floorCheck: check('resto_tables_floor_check', sql`(${table.floorX} IS NULL) = (${table.floorY} IS NULL) AND ${table.floorW} BETWEEN 3 AND 12 AND ${table.floorH} BETWEEN 3 AND 12 AND (${table.floorX} IS NULL OR (${table.floorX} >= 0 AND ${table.floorY} >= 0 AND ${table.floorX} + ${table.floorW} <= 24 AND ${table.floorY} + ${table.floorH} <= 60)) AND ${table.shape} IN ('square', 'round')`),
  accountFkIdx: index('resto_tables_account_fk_idx').on(table.accountId),
}));

/** Clave corta de quien administra, para autorizar en el equipo de otra persona. No abre sesión. */
export const restoApprovalPins = pgTable('resto_approval_pins', {
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  /** null = esta persona no autoriza; la fila solo cuenta sus intentos fallidos. */
  pinHash: varchar('pin_hash', { length: 120 }),
  failedCount: integer('failed_count').notNull().default(0),
  lockedUntil: timestamp('locked_until', { withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  pk: primaryKey({ columns: [table.accountId, table.userId], name: 'resto_approval_pins_pk' }),
  failedCheck: check('resto_approval_pins_failed_check', sql`${table.failedCount} >= 0`),
  userFkIdx: index('resto_approval_pins_user_fk_idx').on(table.userId),
}));

/** Fase 10 — la mesa llama al garzón o pide la cuenta. A lo más un llamado abierto de cada tipo. */
export const restoTableCalls = pgTable('resto_table_calls', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  locationId: uuid('location_id').references(() => restoLocations.id, { onDelete: 'cascade' }).notNull(),
  tableId: uuid('table_id').references(() => restoTables.id, { onDelete: 'cascade' }).notNull(),
  kind: varchar('kind', { length: 20 }).$type<'waiter' | 'bill'>().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  attendedAt: timestamp('attended_at', { withTimezone: true }),
  attendedByUserId: uuid('attended_by_user_id').references(() => users.id, { onDelete: 'set null' }),
}, (table) => ({
  openIdx: uniqueIndex('resto_table_calls_open_idx').on(table.tableId, table.kind).where(sql`${table.attendedAt} IS NULL`),
  locationIdx: index('resto_table_calls_location_idx').on(table.locationId, table.createdAt),
  accountFkIdx: index('resto_table_calls_account_fk_idx').on(table.accountId),
  attendedByUserFkIdx: index('resto_table_calls_attended_by_user_fk_idx').on(table.attendedByUserId).where(sql`${table.attendedByUserId} IS NOT NULL`),
}));

/** Fase 10 — teléfonos del equipo que reciben avisos de un local. */
export const restoPushDevices = pgTable('resto_push_devices', {
  id: uuid('id').primaryKey().defaultRandom(),
  locationId: uuid('location_id').references(() => restoLocations.id, { onDelete: 'cascade' }).notNull(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  endpoint: text('endpoint').notNull(),
  p256dh: text('p256dh').notNull(),
  auth: text('auth').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  endpointIdx: uniqueIndex('resto_push_devices_endpoint_idx').on(table.endpoint),
  locationIdx: index('resto_push_devices_location_idx').on(table.locationId),
  userFkIdx: index('resto_push_devices_user_fk_idx').on(table.userId),
}));

export const RESTO_ORDER_STATUSES = ['received', 'preparing', 'ready', 'served', 'closed', 'cancelled'] as const;
export type RestoOrderStatus = (typeof RESTO_ORDER_STATUSES)[number];

/**
 * Pedido del local. Montos enteros en la moneda del local, calculados siempre en
 * el servidor. `trackingToken` permite al cliente seguir su pedido sin cuenta.
 * `tableName` guarda el nombre de la mesa al momento del pedido.
 */
export const RESTO_ORDER_SOURCES = ['kiosk', 'uber_eats', 'rappi', 'api'] as const;
export type RestoOrderSource = (typeof RESTO_ORDER_SOURCES)[number];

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
  /** Tiempo del servicio: 1 entrada, 2 fondo… Cada tiempo es un pedido de la misma mesa. */
  course: smallint('course').notNull().default(1),
  /** Espera a que alguien lo marche; la cocina aún no lo ve como pendiente. */
  held: boolean('held').notNull().default(false),
  firedAt: timestamp('fired_at', { withTimezone: true }),
  customerName: varchar('customer_name', { length: 60 }),
  customerPhone: varchar('customer_phone', { length: 20 }),
  /** Cliente con ficha (Fase 13). */
  customerId: uuid('customer_id').references((): AnyPgColumn => restoCustomers.id, { onDelete: 'set null' }),
  /** Hora en que el cliente lo retira; null = lo antes posible. */
  scheduledFor: timestamp('scheduled_for', { withTimezone: true }),
  note: varchar('note', { length: 280 }),
  /** Por dónde entró cuando el canal no basta; null = el equipo o el cliente desde la carta. */
  source: varchar('source', { length: 20 }).$type<RestoOrderSource>(),
  currency: varchar('currency', { length: 3 }).notNull(),
  pricesIncludeTax: boolean('prices_include_tax').notNull(),
  subtotalMinor: integer('subtotal_minor').notNull(),
  taxMinor: integer('tax_minor').notNull(),
  /** Reparto cobrado al cliente; `totalMinor` ya lo incluye. */
  deliveryFeeMinor: integer('delivery_fee_minor').notNull().default(0),
  /** Rebaja o cortesía sobre los productos; `totalMinor` ya la descuenta. */
  discountMinor: integer('discount_minor').notNull().default(0),
  discountReason: varchar('discount_reason', { length: 120 }),
  discountedByUserId: uuid('discounted_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  totalMinor: integer('total_minor').notNull(),
  /** Suma de los cobros vigentes. Solo la escribe `refreshPaid`. */
  paidMinor: integer('paid_minor').notNull().default(0),
  /** Quién del equipo lo tomó; null si lo hizo el cliente. */
  createdByUserId: uuid('created_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  itemCount: integer('item_count').notNull(),
  version: integer('version').notNull().default(1),
  placedAt: timestamp('placed_at', { withTimezone: true }).notNull().defaultNow(),
  acceptedAt: timestamp('accepted_at', { withTimezone: true }),
  readyAt: timestamp('ready_at', { withTimezone: true }),
  servedAt: timestamp('served_at', { withTimezone: true }),
  /** Lo fija el cobro. Pagar no cambia el estado del pedido (ADR-017). */
  paidAt: timestamp('paid_at', { withTimezone: true }),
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
  sourceCheck: check('resto_orders_source_check', sql`${table.source} IS NULL OR ${table.source} IN ('kiosk', 'uber_eats', 'rappi', 'api')`),
  channelCheck: check('resto_orders_channel_check', sql`${table.channel} IN ('table', 'delivery', 'counter', 'takeaway')`),
  discountCheck: check('resto_orders_discount_check', sql`${table.discountMinor} >= 0 AND ${table.discountMinor} <= ${table.subtotalMinor} AND ${table.paidMinor} >= 0`),
  deliveryFeeCheck: check('resto_orders_delivery_fee_check', sql`${table.deliveryFeeMinor} >= 0 AND (${table.channel} = 'delivery' OR ${table.deliveryFeeMinor} = 0)`),
  amountsCheck: check('resto_orders_amounts_check', sql`${table.subtotalMinor} >= 0 AND ${table.taxMinor} >= 0 AND ${table.totalMinor} >= 0 AND ${table.itemCount} >= 1`),
  accountFkIdx: index('resto_orders_account_fk_idx').on(table.accountId),
  customerFkIdx: index('resto_orders_customer_fk_idx').on(table.customerId).where(sql`${table.customerId} IS NOT NULL`),
  discountedByUserFkIdx: index('resto_orders_discounted_by_user_fk_idx').on(table.discountedByUserId).where(sql`${table.discountedByUserId} IS NOT NULL`),
  createdByUserFkIdx: index('resto_orders_created_by_user_fk_idx').on(table.createdByUserId).where(sql`${table.createdByUserId} IS NOT NULL`),
}));

/** Snapshot de una opción elegida: si después cambia la carta, el pedido no cambia. */
/** `productId` y `stationId`: solo si la opción es otro producto (combo). */
export type RestoOrderItemModifier = { group: string; option: string; priceDeltaMinor: number; productId?: string; stationId?: string | null };

export type RestoPrepState = 'new' | 'doing' | 'done';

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
  /** Estación al momento de pedir; null = cocina. */
  stationId: uuid('station_id'),
  /** Avance por estación; null = el del pedido completo. */
  prep: jsonb('prep').$type<Record<string, RestoPrepState>>(),
}, (table) => ({
  orderIdx: index('resto_order_items_order_idx').on(table.orderId, table.position),
  quantityCheck: check('resto_order_items_quantity_check', sql`${table.quantity} >= 1 AND ${table.quantity} <= 50`),
  amountsCheck: check('resto_order_items_amounts_check', sql`${table.basePriceMinor} >= 0 AND ${table.unitPriceMinor} >= ${table.basePriceMinor} AND ${table.lineTotalMinor} = ${table.unitPriceMinor} * ${table.quantity}`),
  productFkIdx: index('resto_order_items_product_fk_idx').on(table.productId).where(sql`${table.productId} IS NOT NULL`),
}));

/**
 * Fase 5 — cuenta de Mercado Pago del negocio (una por `accounts`). Tabla aparte
 * para que las credenciales no viajen al leer un local. Nunca salen en un DTO.
 */
export const restoMercadopagoAccounts = pgTable('resto_mercadopago_accounts', {
  accountId: uuid('account_id').primaryKey().references(() => accounts.id, { onDelete: 'cascade' }),
  mpAccessToken: text('mp_access_token').notNull(),
  mpPublicKey: text('mp_public_key'),
  mpUserId: varchar('mp_user_id', { length: 80 }),
  mpRefreshToken: text('mp_refresh_token'),
  connectedByUserId: uuid('connected_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  connectedAt: timestamp('connected_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  connectedByUserFkIdx: index('resto_mercadopago_accounts_connected_by_user_fk_idx').on(table.connectedByUserId).where(sql`${table.connectedByUserId} IS NOT NULL`),
}));

/** Turno de caja. A lo más uno abierto por local (índice único parcial). */
export const restoShifts = pgTable('resto_shifts', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  locationId: uuid('location_id').references(() => restoLocations.id, { onDelete: 'cascade' }).notNull(),
  status: varchar('status', { length: 20 }).notNull().default('open'),
  currency: varchar('currency', { length: 3 }).notNull(),
  openingFloatMinor: integer('opening_float_minor').notNull(),
  /** Se congelan al cerrar: el arqueo no cambia aunque después se anule un cobro. */
  expectedCashMinor: integer('expected_cash_minor'),
  countedCashMinor: integer('counted_cash_minor'),
  closingNote: varchar('closing_note', { length: 280 }),
  openedByUserId: uuid('opened_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  openedAt: timestamp('opened_at', { withTimezone: true }).notNull().defaultNow(),
  closedByUserId: uuid('closed_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  closedAt: timestamp('closed_at', { withTimezone: true }),
}, (table) => ({
  oneOpenIdx: uniqueIndex('resto_shifts_one_open_idx').on(table.locationId).where(sql`${table.status} = 'open'`),
  locationIdx: index('resto_shifts_location_idx').on(table.locationId, table.openedAt),
  statusCheck: check('resto_shifts_status_check', sql`${table.status} IN ('open', 'closed')`),
  accountFkIdx: index('resto_shifts_account_fk_idx').on(table.accountId),
  openedByUserFkIdx: index('resto_shifts_opened_by_user_fk_idx').on(table.openedByUserId).where(sql`${table.openedByUserId} IS NOT NULL`),
  closedByUserFkIdx: index('resto_shifts_closed_by_user_fk_idx').on(table.closedByUserId).where(sql`${table.closedByUserId} IS NOT NULL`),
}));

export const RESTO_PAYMENT_METHODS = ['cash', 'card_manual', 'mercadopago', 'other', 'gift_card', 'platform', 'customer_credit'] as const;
export type RestoPaymentMethod = (typeof RESTO_PAYMENT_METHODS)[number];
export const RESTO_PAYMENT_STATUSES = ['pending', 'captured', 'refunded', 'failed', 'cancelled'] as const;
export type RestoPaymentStatus = (typeof RESTO_PAYMENT_STATUSES)[number];

/**
 * Cobro de uno o varios pedidos. `card_manual` y `other` solo dejan registro de un
 * pago hecho fuera de Simple; `mercadopago` nace `pending` y lo confirma Mercado Pago.
 * `needsReview`: llegó dinero por algo que ya estaba pagado o anulado.
 */
export const restoPayments = pgTable('resto_payments', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  locationId: uuid('location_id').references(() => restoLocations.id, { onDelete: 'cascade' }).notNull(),
  shiftId: uuid('shift_id').references(() => restoShifts.id, { onDelete: 'set null' }),
  refundShiftId: uuid('refund_shift_id').references(() => restoShifts.id, { onDelete: 'set null' }),
  tableName: varchar('table_name', { length: 40 }),
  method: varchar('method', { length: 20 }).notNull(),
  status: varchar('status', { length: 20 }).notNull(),
  amountMinor: integer('amount_minor').notNull(),
  /** Propina, aparte del monto de la venta, y para quién es. */
  tipMinor: integer('tip_minor').notNull().default(0),
  tipUserId: uuid('tip_user_id').references(() => users.id, { onDelete: 'set null' }),
  currency: varchar('currency', { length: 3 }).notNull(),
  /** Efectivo entregado por el cliente; el vuelto es la diferencia. */
  receivedMinor: integer('received_minor'),
  /** Id del pago en Mercado Pago. */
  providerRef: varchar('provider_ref', { length: 80 }),
  preferenceId: varchar('preference_id', { length: 120 }),
  /** Cobro en terminal Point: a cuál se envió y su orden en Mercado Pago. */
  terminalId: varchar('terminal_id', { length: 80 }),
  providerOrderId: varchar('provider_order_id', { length: 80 }),
  checkoutUrl: text('checkout_url'),
  expiresAt: timestamp('expires_at', { withTimezone: true }),
  needsReview: boolean('needs_review').notNull().default(false),
  /** Teléfono del cliente que pidió el enlace; null si lo creó el equipo. */
  guestKey: varchar('guest_key', { length: 40 }),
  /** Pedido al que vuelve el cliente después de pagar. */
  returnOrderId: uuid('return_order_id').references(() => restoOrders.id, { onDelete: 'set null' }),
  createdByUserId: uuid('created_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  capturedAt: timestamp('captured_at', { withTimezone: true }),
  refundedByUserId: uuid('refunded_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  refundedAt: timestamp('refunded_at', { withTimezone: true }),
  refundReason: varchar('refund_reason', { length: 200 }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  providerRefIdx: uniqueIndex('resto_payments_provider_ref_idx').on(table.method, table.providerRef).where(sql`${table.providerRef} IS NOT NULL`),
  providerOrderIdx: uniqueIndex('resto_payments_provider_order_idx').on(table.providerOrderId).where(sql`${table.providerOrderId} IS NOT NULL`),
  terminalPendingIdx: index('resto_payments_terminal_pending_idx').on(table.createdAt).where(sql`${table.status} = 'pending' AND ${table.providerOrderId} IS NOT NULL`),
  shiftIdx: index('resto_payments_shift_idx').on(table.shiftId),
  refundShiftIdx: index('resto_payments_refund_shift_idx').on(table.refundShiftId).where(sql`${table.refundShiftId} IS NOT NULL`),
  locationIdx: index('resto_payments_location_idx').on(table.locationId, table.status, table.createdAt),
  methodCheck: check('resto_payments_method_check', sql`${table.method} IN ('cash', 'card_manual', 'mercadopago', 'other', 'gift_card', 'platform', 'customer_credit')`),
  tipCheck: check('resto_payments_tip_check', sql`${table.tipMinor} >= 0`),
  statusCheck: check('resto_payments_status_check', sql`${table.status} IN ('pending', 'captured', 'refunded', 'failed', 'cancelled')`),
  accountFkIdx: index('resto_payments_account_fk_idx').on(table.accountId),
  tipUserFkIdx: index('resto_payments_tip_user_fk_idx').on(table.tipUserId).where(sql`${table.tipUserId} IS NOT NULL`),
  returnOrderFkIdx: index('resto_payments_return_order_fk_idx').on(table.returnOrderId).where(sql`${table.returnOrderId} IS NOT NULL`),
  createdByUserFkIdx: index('resto_payments_created_by_user_fk_idx').on(table.createdByUserId).where(sql`${table.createdByUserId} IS NOT NULL`),
  refundedByUserFkIdx: index('resto_payments_refunded_by_user_fk_idx').on(table.refundedByUserId).where(sql`${table.refundedByUserId} IS NOT NULL`),
}));

export const restoPaymentOrders = pgTable('resto_payment_orders', {
  paymentId: uuid('payment_id').references(() => restoPayments.id, { onDelete: 'cascade' }).notNull(),
  orderId: uuid('order_id').references(() => restoOrders.id, { onDelete: 'cascade' }).notNull(),
  amountMinor: integer('amount_minor').notNull(),
}, (table) => ({
  pk: primaryKey({ columns: [table.paymentId, table.orderId] }),
  orderIdx: index('resto_payment_orders_order_idx').on(table.orderId),
}));

/** Fase 9 — productos que cubrió un cobro al dividir la cuenta por productos. */
export const restoPaymentItems = pgTable('resto_payment_items', {
  paymentId: uuid('payment_id').references(() => restoPayments.id, { onDelete: 'cascade' }).notNull(),
  orderItemId: uuid('order_item_id').references(() => restoOrderItems.id, { onDelete: 'cascade' }).notNull(),
  quantity: integer('quantity').notNull(),
}, (table) => ({
  pk: primaryKey({ columns: [table.paymentId, table.orderItemId] }),
  itemIdx: index('resto_payment_items_item_idx').on(table.orderItemId),
  quantityCheck: check('resto_payment_items_quantity_check', sql`${table.quantity} >= 1`),
}));

/** Entrada (`in`) o retiro (`out`) de efectivo que no es una venta. */
export const restoCashMovements = pgTable('resto_cash_movements', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  locationId: uuid('location_id').references(() => restoLocations.id, { onDelete: 'cascade' }).notNull(),
  shiftId: uuid('shift_id').references(() => restoShifts.id, { onDelete: 'cascade' }).notNull(),
  kind: varchar('kind', { length: 10 }).$type<'in' | 'out'>().notNull(),
  amountMinor: integer('amount_minor').notNull(),
  reason: varchar('reason', { length: 120 }).notNull(),
  createdByUserId: uuid('created_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  shiftIdx: index('resto_cash_movements_shift_idx').on(table.shiftId, table.createdAt),
  accountFkIdx: index('resto_cash_movements_account_fk_idx').on(table.accountId),
  locationFkIdx: index('resto_cash_movements_location_fk_idx').on(table.locationId),
  createdByUserFkIdx: index('resto_cash_movements_created_by_user_fk_idx').on(table.createdByUserId).where(sql`${table.createdByUserId} IS NOT NULL`),
}));

/**
 * Fase 6 — cuenta de Uber Direct del negocio. Tabla aparte para que las
 * credenciales no viajen al leer un local. Nunca salen en un DTO.
 */
export const restoUberDirectAccounts = pgTable('resto_uber_direct_accounts', {
  accountId: uuid('account_id').primaryKey().references(() => accounts.id, { onDelete: 'cascade' }),
  customerId: varchar('customer_id', { length: 80 }).notNull(),
  clientId: varchar('client_id', { length: 120 }).notNull(),
  clientSecret: text('client_secret').notNull(),
  webhookSigningKey: text('webhook_signing_key'),
  /** Credenciales de prueba de Uber: el repartidor es simulado y avanza solo. */
  testMode: boolean('test_mode').notNull().default(false),
  accessToken: text('access_token'),
  accessTokenExpiresAt: timestamp('access_token_expires_at', { withTimezone: true }),
  connectedByUserId: uuid('connected_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  connectedAt: timestamp('connected_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  connectedByUserFkIdx: index('resto_uber_direct_accounts_connected_by_user_fk_idx').on(table.connectedByUserId).where(sql`${table.connectedByUserId} IS NOT NULL`),
}));

/**
 * `quoted`: cotización sin pedido · `waiting`: pedido sin repartidor ·
 * `requesting`: solicitud enviada sin respuesta segura · el resto son los estados de Uber.
 */
export const RESTO_DELIVERY_STATUSES = ['quoted', 'waiting', 'requesting', 'pending', 'pickup', 'pickup_complete', 'dropoff', 'delivered', 'canceled', 'returned'] as const;
export type RestoDeliveryStatus = (typeof RESTO_DELIVERY_STATUSES)[number];

export type RestoDeliveryAddress = { street: string; unit: string | null; city: string; state: string; zip: string | null; country: string };
export type RestoDeliveryCourier = { name: string | null; phone: string | null; vehicle: string | null };

/** Despacho de un pedido. `feeMinor` es lo que paga el cliente; `providerFeeMinor`, lo que cobra Uber. */
export const restoDeliveryDispatch = pgTable('resto_delivery_dispatch', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  locationId: uuid('location_id').references(() => restoLocations.id, { onDelete: 'cascade' }).notNull(),
  orderId: uuid('order_id').references(() => restoOrders.id, { onDelete: 'cascade' }),
  status: varchar('status', { length: 20 }).notNull().default('quoted'),
  recipientName: varchar('recipient_name', { length: 60 }).notNull(),
  recipientPhone: varchar('recipient_phone', { length: 20 }).notNull(),
  address: jsonb('address').$type<RestoDeliveryAddress>().notNull(),
  notes: varchar('notes', { length: 280 }),
  currency: varchar('currency', { length: 3 }).notNull(),
  feeMinor: integer('fee_minor').notNull(),
  providerFeeMinor: integer('provider_fee_minor').notNull(),
  quoteId: varchar('quote_id', { length: 120 }).notNull(),
  quoteExpiresAt: timestamp('quote_expires_at', { withTimezone: true }).notNull(),
  etaMinutes: integer('eta_minutes'),
  /** Sube con cada solicitud nueva; forma parte de la clave de idempotencia en Uber. */
  attempt: integer('attempt').notNull().default(0),
  deliveryId: varchar('delivery_id', { length: 120 }),
  trackingUrl: text('tracking_url'),
  courier: jsonb('courier').$type<RestoDeliveryCourier>(),
  dropoffEta: timestamp('dropoff_eta', { withTimezone: true }),
  liveMode: boolean('live_mode'),
  providerUpdatedAt: timestamp('provider_updated_at', { withTimezone: true }),
  lastError: varchar('last_error', { length: 280 }),
  requestedByUserId: uuid('requested_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  requestedAt: timestamp('requested_at', { withTimezone: true }),
  deliveredAt: timestamp('delivered_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  orderIdx: uniqueIndex('resto_delivery_dispatch_order_idx').on(table.orderId).where(sql`${table.orderId} IS NOT NULL`),
  deliveryIdx: uniqueIndex('resto_delivery_dispatch_delivery_idx').on(table.deliveryId).where(sql`${table.deliveryId} IS NOT NULL`),
  locationIdx: index('resto_delivery_dispatch_location_idx').on(table.locationId, table.status, table.createdAt),
  statusCheck: check('resto_delivery_dispatch_status_check', sql`${table.status} IN ('quoted', 'waiting', 'requesting', 'pending', 'pickup', 'pickup_complete', 'dropoff', 'delivered', 'canceled', 'returned')`),
  orderCheck: check('resto_delivery_dispatch_order_check', sql`(${table.status} = 'quoted') = (${table.orderId} IS NULL)`),
  amountsCheck: check('resto_delivery_dispatch_amounts_check', sql`${table.feeMinor} >= 0 AND ${table.providerFeeMinor} >= 0`),
  accountFkIdx: index('resto_delivery_dispatch_account_fk_idx').on(table.accountId),
  requestedByUserFkIdx: index('resto_delivery_dispatch_requested_by_user_fk_idx').on(table.requestedByUserId).where(sql`${table.requestedByUserId} IS NOT NULL`),
}));

/** Datos del emisor tal como los tiene el SII, leídos del proveedor al conectar. */
export type RestoFiscalIssuer = {
  rut: string;
  legalName: string;
  activity: string;
  activityCode: number;
  address: string;
  commune: string;
  branchCode: string | null;
};

/** Fase 11 — emisor de documentos tributarios del negocio. La llave se guarda cifrada y nunca sale en un DTO. */
export const restoFiscalAccounts = pgTable('resto_fiscal_accounts', {
  accountId: uuid('account_id').primaryKey().references(() => accounts.id, { onDelete: 'cascade' }),
  provider: varchar('provider', { length: 20 }).notNull().default('openfactura'),
  testMode: boolean('test_mode').notNull().default(true),
  apiKey: text('api_key').notNull(),
  issuer: jsonb('issuer').$type<RestoFiscalIssuer>().notNull(),
  /** Medios de pago cuyos cobros emiten boleta solos. */
  autoMethods: jsonb('auto_methods').$type<RestoPaymentMethod[]>().notNull().default(sql`'[]'::jsonb`),
  connectedByUserId: uuid('connected_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  connectedAt: timestamp('connected_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  providerCheck: check('resto_fiscal_accounts_provider_check', sql`${table.provider} IN ('openfactura')`),
  connectedByUserFkIdx: index('resto_fiscal_accounts_connected_by_user_fk_idx').on(table.connectedByUserId).where(sql`${table.connectedByUserId} IS NOT NULL`),
}));

/** `discountMinor` es la rebaja global sobre las líneas. Todo con impuesto incluido. */
export type RestoFiscalLines = { items: Array<{ name: string; quantity: number; unitMinor: number }>; discountMinor: number };

export type RestoFiscalStatus = 'pending' | 'issued' | 'accepted' | 'rejected' | 'failed' | 'cancelled';

/**
 * Fase 11 — boleta (39/41) o nota de crédito (61) de un cobro. `issued` tiene folio;
 * `accepted`/`rejected` es la respuesta del SII. `uncertain`: se envió y no hubo
 * respuesta, así que pudo haberse emitido.
 */
export const restoFiscalDocuments = pgTable('resto_fiscal_documents', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  locationId: uuid('location_id').references(() => restoLocations.id, { onDelete: 'cascade' }).notNull(),
  paymentId: uuid('payment_id').references(() => restoPayments.id).notNull(),
  kind: varchar('kind', { length: 20 }).$type<'receipt' | 'credit_note'>().notNull(),
  dteType: integer('dte_type').notNull(),
  status: varchar('status', { length: 20 }).$type<RestoFiscalStatus>().notNull().default('pending'),
  referenceId: uuid('reference_id'),
  testMode: boolean('test_mode').notNull(),
  publicToken: varchar('public_token', { length: 40 }).notNull(),
  /** Fecha del documento en la zona del local, AAAA-MM-DD. */
  issuedOn: varchar('issued_on', { length: 10 }).notNull(),
  netMinor: integer('net_minor').notNull(),
  taxMinor: integer('tax_minor').notNull(),
  exemptMinor: integer('exempt_minor').notNull(),
  totalMinor: integer('total_minor').notNull(),
  lines: jsonb('lines').$type<RestoFiscalLines>().notNull(),
  folio: integer('folio'),
  providerToken: varchar('provider_token', { length: 120 }),
  attempts: integer('attempts').notNull().default(0),
  firstAttemptAt: timestamp('first_attempt_at', { withTimezone: true }),
  uncertain: boolean('uncertain').notNull().default(false),
  /** Próximo envío o consulta al SII; null = nada pendiente. */
  nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true }).defaultNow(),
  lastError: varchar('last_error', { length: 300 }),
  issuedAt: timestamp('issued_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  paymentIdx: uniqueIndex('resto_fiscal_documents_payment_idx').on(table.paymentId, table.kind),
  tokenIdx: uniqueIndex('resto_fiscal_documents_token_idx').on(table.publicToken),
  dueIdx: index('resto_fiscal_documents_due_idx').on(table.nextAttemptAt).where(sql`${table.nextAttemptAt} IS NOT NULL`),
  locationIdx: index('resto_fiscal_documents_location_idx').on(table.locationId, table.createdAt),
  accountFkIdx: index('resto_fiscal_documents_account_fk_idx').on(table.accountId),
}));

/**
 * Fase 12 — inventario. Ingredientes del negocio, existencias por local. Las cantidades van en la
 * unidad base y el costo en unidad mínima de moneda por unidad base (con decimales).
 */
export const RESTO_UNITS = ['g', 'ml', 'unit'] as const;
export type RestoUnit = (typeof RESTO_UNITS)[number];
/** `transfer_out` positivo = un traslado cancelado que vuelve. */
export const RESTO_STOCK_KINDS = ['sale', 'sale_reversal', 'purchase', 'waste', 'count', 'production', 'transfer_out', 'transfer_in'] as const;
export type RestoStockKind = (typeof RESTO_STOCK_KINDS)[number];

const stockQuantity = (name: string) => numeric(name, { precision: 16, scale: 3, mode: 'number' });
const unitCost = () => numeric('unit_cost_minor', { precision: 18, scale: 6, mode: 'number' });

export const restoIngredients = pgTable('resto_ingredients', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  name: varchar('name', { length: 80 }).notNull(),
  unit: varchar('unit', { length: 10 }).$type<RestoUnit>().notNull(),
  /** Cuánto rinde su receta, si se prepara en la cocina. null = se compra. */
  yieldQuantity: stockQuantity('yield_quantity'),
  status: varchar('status', { length: 20 }).notNull().default('active'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  accountNameIdx: uniqueIndex('resto_ingredients_account_name_idx').on(table.accountId, sql`lower(${table.name})`).where(sql`${table.status} = 'active'`),
  unitCheck: check('resto_ingredients_unit_check', sql`${table.unit} IN ('g', 'ml', 'unit')`),
  statusCheck: check('resto_ingredients_status_check', sql`${table.status} IN ('active', 'archived')`),
  yieldCheck: check('resto_ingredients_yield_check', sql`${table.yieldQuantity} IS NULL OR ${table.yieldQuantity} > 0`),
}));

/** Fase 22 — qué lleva una preparación (salsa, masa) por cada `yieldQuantity`. */
export const restoPreparationItems = pgTable('resto_preparation_items', {
  preparationId: uuid('preparation_id').references(() => restoIngredients.id, { onDelete: 'cascade' }).notNull(),
  ingredientId: uuid('ingredient_id').references(() => restoIngredients.id, { onDelete: 'cascade' }).notNull(),
  quantity: stockQuantity('quantity').notNull(),
  position: integer('position').notNull().default(0),
}, (table) => ({
  pk: primaryKey({ columns: [table.preparationId, table.ingredientId], name: 'resto_preparation_items_pk' }),
  ingredientIdx: index('resto_preparation_items_ingredient_idx').on(table.ingredientId),
  itemsCheck: check('resto_preparation_items_check', sql`${table.quantity} > 0 AND ${table.preparationId} <> ${table.ingredientId}`),
}));

export const RESTO_TRANSFER_STATUSES = ['sent', 'received', 'cancelled'] as const;
export type RestoTransferStatus = (typeof RESTO_TRANSFER_STATUSES)[number];
export type RestoTransferLine = { ingredientId: string; name: string; unit: RestoUnit; quantity: number; unitCostMinor: number | null; /** null = todavía no llega. */ received: number | null };

/** Fase 22 — mercadería que va de un local a otro: sale al enviarla y entra al recibirla. */
export const restoStockTransfers = pgTable('resto_stock_transfers', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  fromLocationId: uuid('from_location_id').references(() => restoLocations.id, { onDelete: 'cascade' }).notNull(),
  toLocationId: uuid('to_location_id').references(() => restoLocations.id, { onDelete: 'cascade' }).notNull(),
  status: varchar('status', { length: 20 }).$type<RestoTransferStatus>().notNull().default('sent'),
  lines: jsonb('lines').$type<RestoTransferLine[]>().notNull(),
  note: varchar('note', { length: 200 }),
  sentByUserId: uuid('sent_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  sentAt: timestamp('sent_at', { withTimezone: true }).notNull().defaultNow(),
  closedByUserId: uuid('closed_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  closedAt: timestamp('closed_at', { withTimezone: true }),
}, (table) => ({
  fromIdx: index('resto_stock_transfers_from_idx').on(table.fromLocationId, table.sentAt),
  toIdx: index('resto_stock_transfers_to_idx').on(table.toLocationId, table.sentAt),
  statusCheck: check('resto_stock_transfers_status_check', sql`${table.status} IN ('sent', 'received', 'cancelled')`),
  locationsCheck: check('resto_stock_transfers_locations_check', sql`${table.fromLocationId} <> ${table.toLocationId}`),
  accountFkIdx: index('resto_stock_transfers_account_fk_idx').on(table.accountId),
  sentByUserFkIdx: index('resto_stock_transfers_sent_by_user_fk_idx').on(table.sentByUserId).where(sql`${table.sentByUserId} IS NOT NULL`),
  closedByUserFkIdx: index('resto_stock_transfers_closed_by_user_fk_idx').on(table.closedByUserId).where(sql`${table.closedByUserId} IS NOT NULL`),
}));

export const restoIngredientStock = pgTable('resto_ingredient_stock', {
  ingredientId: uuid('ingredient_id').references(() => restoIngredients.id, { onDelete: 'cascade' }).notNull(),
  locationId: uuid('location_id').references(() => restoLocations.id, { onDelete: 'cascade' }).notNull(),
  /** Puede quedar negativo: se vendió más de lo registrado y falta un conteo o una compra. */
  onHand: stockQuantity('on_hand').notNull().default(0),
  /** Costo promedio ponderado, sin impuesto recuperable. null = todavía no se conoce. */
  unitCostMinor: unitCost(),
  minimum: stockQuantity('minimum').notNull().default(0),
  countedAt: timestamp('counted_at', { withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  pk: primaryKey({ columns: [table.ingredientId, table.locationId], name: 'resto_ingredient_stock_pk' }),
  amountsCheck: check('resto_ingredient_stock_amounts_check', sql`${table.minimum} >= 0 AND (${table.unitCostMinor} IS NULL OR ${table.unitCostMinor} >= 0)`),
  locationFkIdx: index('resto_ingredient_stock_location_fk_idx').on(table.locationId),
}));

export const restoRecipeItems = pgTable('resto_recipe_items', {
  id: uuid('id').primaryKey().defaultRandom(),
  productId: uuid('product_id').references(() => restoProducts.id, { onDelete: 'cascade' }).notNull(),
  /** null = siempre; si no, solo cuando el cliente elige esa opción. */
  optionId: uuid('option_id').references(() => restoModifierOptions.id, { onDelete: 'cascade' }),
  ingredientId: uuid('ingredient_id').references(() => restoIngredients.id, { onDelete: 'cascade' }).notNull(),
  quantity: stockQuantity('quantity').notNull(),
  position: integer('position').notNull().default(0),
}, (table) => ({
  productIdx: index('resto_recipe_items_product_idx').on(table.productId, table.position),
  ingredientIdx: index('resto_recipe_items_ingredient_idx').on(table.ingredientId),
  quantityCheck: check('resto_recipe_items_quantity_check', sql`${table.quantity} > 0`),
  optionFkIdx: index('resto_recipe_items_option_fk_idx').on(table.optionId).where(sql`${table.optionId} IS NOT NULL`),
}));

export type RestoPurchaseLine = { ingredientId: string; name: string; unit: RestoUnit; quantity: number; totalMinor: number };

export const restoPurchases = pgTable('resto_purchases', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  locationId: uuid('location_id').references(() => restoLocations.id, { onDelete: 'cascade' }).notNull(),
  supplier: varchar('supplier', { length: 120 }),
  documentNumber: varchar('document_number', { length: 40 }),
  purchasedOn: varchar('purchased_on', { length: 10 }).notNull(),
  totalMinor: integer('total_minor').notNull(),
  lines: jsonb('lines').$type<RestoPurchaseLine[]>().notNull(),
  createdByUserId: uuid('created_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  locationIdx: index('resto_purchases_location_idx').on(table.locationId, table.purchasedOn),
  documentIdx: uniqueIndex('resto_purchases_document_idx').on(table.locationId, sql`lower(${table.supplier})`, table.documentNumber)
    .where(sql`${table.supplier} IS NOT NULL AND ${table.documentNumber} IS NOT NULL`),
  totalCheck: check('resto_purchases_total_check', sql`${table.totalMinor} >= 0`),
  accountFkIdx: index('resto_purchases_account_fk_idx').on(table.accountId),
  createdByUserFkIdx: index('resto_purchases_created_by_user_fk_idx').on(table.createdByUserId).where(sql`${table.createdByUserId} IS NOT NULL`),
}));

export const restoStockMovements = pgTable('resto_stock_movements', {
  id: uuid('id').primaryKey().defaultRandom(),
  locationId: uuid('location_id').references(() => restoLocations.id, { onDelete: 'cascade' }).notNull(),
  ingredientId: uuid('ingredient_id').references(() => restoIngredients.id, { onDelete: 'cascade' }).notNull(),
  kind: varchar('kind', { length: 20 }).$type<RestoStockKind>().notNull(),
  /** Con signo: negativo sale, positivo entra. */
  quantity: stockQuantity('quantity').notNull(),
  /** Existencia que quedó después del movimiento. */
  balance: stockQuantity('balance').notNull(),
  unitCostMinor: unitCost(),
  orderId: uuid('order_id').references(() => restoOrders.id, { onDelete: 'cascade' }),
  purchaseId: uuid('purchase_id').references(() => restoPurchases.id, { onDelete: 'cascade' }),
  reason: varchar('reason', { length: 120 }),
  createdByUserId: uuid('created_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  locationIdx: index('resto_stock_movements_location_idx').on(table.locationId, table.createdAt),
  ingredientIdx: index('resto_stock_movements_ingredient_idx').on(table.ingredientId, table.locationId, table.createdAt),
  orderIdx: uniqueIndex('resto_stock_movements_order_idx').on(table.orderId, table.ingredientId, table.kind).where(sql`${table.orderId} IS NOT NULL`),
  kindCheck: check('resto_stock_movements_kind_check', sql`${table.kind} IN ('sale', 'sale_reversal', 'purchase', 'waste', 'count', 'production', 'transfer_out', 'transfer_in')`),
  purchaseFkIdx: index('resto_stock_movements_purchase_fk_idx').on(table.purchaseId).where(sql`${table.purchaseId} IS NOT NULL`),
  createdByUserFkIdx: index('resto_stock_movements_created_by_user_fk_idx').on(table.createdByUserId).where(sql`${table.createdByUserId} IS NOT NULL`),
}));

/** Propuestas de la IA y qué hizo el equipo con cada una. También mide el tope mensual. */
export const RESTO_AI_STATUSES = ['running', 'suggested', 'accepted', 'edited', 'discarded', 'failed'] as const;
export type RestoAiStatus = (typeof RESTO_AI_STATUSES)[number];

export const restoAiRuns = pgTable('resto_ai_runs', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  locationId: uuid('location_id').references(() => restoLocations.id, { onDelete: 'cascade' }).notNull(),
  feature: varchar('feature', { length: 40 }).notNull(),
  status: varchar('status', { length: 20 }).$type<RestoAiStatus>().notNull().default('running'),
  output: jsonb('output'),
  createdByUserId: uuid('created_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  decidedAt: timestamp('decided_at', { withTimezone: true }),
}, (table) => ({
  locationIdx: index('resto_ai_runs_location_idx').on(table.locationId, table.createdAt),
  statusCheck: check('resto_ai_runs_status_check', sql`${table.status} IN ('running', 'suggested', 'accepted', 'edited', 'discarded', 'failed')`),
  accountFkIdx: index('resto_ai_runs_account_fk_idx').on(table.accountId),
  createdByUserFkIdx: index('resto_ai_runs_created_by_user_fk_idx').on(table.createdByUserId).where(sql`${table.createdByUserId} IS NOT NULL`),
}));

/** Fase 13 — cliente reconocido por su teléfono. Existe solo con su consentimiento. */
export const restoCustomers = pgTable('resto_customers', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  name: varchar('name', { length: 80 }).notNull(),
  phone: varchar('phone', { length: 20 }).notNull(),
  email: varchar('email', { length: 160 }),
  notes: varchar('notes', { length: 500 }),
  /** Saldo de puntos o visitas. Solo lo escribe `addPoints`. */
  points: integer('points').notNull().default(0),
  consentAt: timestamp('consent_at', { withTimezone: true }).notNull(),
  consentSource: varchar('consent_source', { length: 20 }).$type<'guest' | 'staff' | 'whatsapp'>().notNull(),
  /** Cuenta corriente: cuánto puede deber; null = paga al momento. El saldo solo lo escribe `finance/credit.ts`. */
  creditLimitMinor: integer('credit_limit_minor'),
  creditBalanceMinor: integer('credit_balance_minor').notNull().default(0),
  creditCurrency: varchar('credit_currency', { length: 3 }),
  /** Aceptó recibir promociones; null = no. */
  marketingAt: timestamp('marketing_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  phoneIdx: uniqueIndex('resto_customers_account_phone_idx').on(table.accountId, table.phone),
  pointsCheck: check('resto_customers_points_check', sql`${table.points} >= 0`),
}));

/** `redeem` positivo devuelve los puntos de un premio que no se usó. */
export const restoLoyaltyEntries = pgTable('resto_loyalty_entries', {
  id: uuid('id').primaryKey().defaultRandom(),
  customerId: uuid('customer_id').references(() => restoCustomers.id, { onDelete: 'cascade' }).notNull(),
  locationId: uuid('location_id').references(() => restoLocations.id, { onDelete: 'cascade' }).notNull(),
  orderId: uuid('order_id').references(() => restoOrders.id, { onDelete: 'set null' }),
  kind: varchar('kind', { length: 10 }).$type<'earn' | 'redeem' | 'adjust'>().notNull(),
  points: integer('points').notNull(),
  reason: varchar('reason', { length: 120 }),
  createdByUserId: uuid('created_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  customerIdx: index('resto_loyalty_entries_customer_idx').on(table.customerId, table.createdAt),
  orderIdx: index('resto_loyalty_entries_order_idx').on(table.orderId).where(sql`${table.orderId} IS NOT NULL`),
  locationFkIdx: index('resto_loyalty_entries_location_fk_idx').on(table.locationId),
  createdByUserFkIdx: index('resto_loyalty_entries_created_by_user_fk_idx').on(table.createdByUserId).where(sql`${table.createdByUserId} IS NOT NULL`),
}));

export const restoCoupons = pgTable('resto_coupons', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  locationId: uuid('location_id').references(() => restoLocations.id, { onDelete: 'cascade' }).notNull(),
  code: varchar('code', { length: 20 }).notNull(),
  kind: varchar('kind', { length: 10 }).$type<'percent' | 'amount'>().notNull(),
  value: integer('value').notNull(),
  minSubtotalMinor: integer('min_subtotal_minor').notNull().default(0),
  /** Fechas del local, ambas incluidas. */
  startsOn: date('starts_on'),
  endsOn: date('ends_on'),
  maxUses: integer('max_uses'),
  usedCount: integer('used_count').notNull().default(0),
  active: boolean('active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  codeIdx: uniqueIndex('resto_coupons_location_code_idx').on(table.locationId, table.code),
  accountFkIdx: index('resto_coupons_account_fk_idx').on(table.accountId),
}));

export const restoCouponRedemptions = pgTable('resto_coupon_redemptions', {
  orderId: uuid('order_id').primaryKey().references(() => restoOrders.id, { onDelete: 'cascade' }),
  couponId: uuid('coupon_id').references(() => restoCoupons.id, { onDelete: 'cascade' }).notNull(),
  amountMinor: integer('amount_minor').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  couponIdx: index('resto_coupon_redemptions_coupon_idx').on(table.couponId),
}));

/** Fase 23 — campañas por correo. `once`: vino una sola vez; `inactive`: hace más de un mes que no viene. */
export const RESTO_CAMPAIGN_SEGMENTS = ['all', 'frequent', 'inactive', 'once'] as const;
export type RestoCampaignSegment = (typeof RESTO_CAMPAIGN_SEGMENTS)[number];

export const restoCampaigns = pgTable('resto_campaigns', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  locationId: uuid('location_id').references(() => restoLocations.id, { onDelete: 'cascade' }).notNull(),
  segment: varchar('segment', { length: 20 }).$type<RestoCampaignSegment>().notNull(),
  subject: varchar('subject', { length: 90 }).notNull(),
  body: varchar('body', { length: 1500 }).notNull(),
  couponId: uuid('coupon_id').references(() => restoCoupons.id, { onDelete: 'set null' }),
  /** `queued`: programada o saliendo. */
  status: varchar('status', { length: 20 }).$type<'queued' | 'sent' | 'cancelled'>().notNull().default('queued'),
  sendAt: timestamp('send_at', { withTimezone: true }).notNull(),
  finishedAt: timestamp('finished_at', { withTimezone: true }),
  createdByUserId: uuid('created_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  locationIdx: index('resto_campaigns_location_idx').on(table.locationId, table.createdAt),
  statusCheck: check('resto_campaigns_status_check', sql`${table.status} IN ('queued', 'sent', 'cancelled')`),
  segmentCheck: check('resto_campaigns_segment_check', sql`${table.segment} IN ('all', 'frequent', 'inactive', 'once')`),
  accountFkIdx: index('resto_campaigns_account_fk_idx').on(table.accountId),
  couponFkIdx: index('resto_campaigns_coupon_fk_idx').on(table.couponId).where(sql`${table.couponId} IS NOT NULL`),
  createdByUserFkIdx: index('resto_campaigns_created_by_user_fk_idx').on(table.createdByUserId).where(sql`${table.createdByUserId} IS NOT NULL`),
}));

/** Cola de envío, una fila por persona. No guarda el correo: se lee de la ficha al enviar. */
export const restoCampaignRecipients = pgTable('resto_campaign_recipients', {
  id: uuid('id').primaryKey().defaultRandom(),
  campaignId: uuid('campaign_id').references(() => restoCampaigns.id, { onDelete: 'cascade' }).notNull(),
  customerId: uuid('customer_id').references(() => restoCustomers.id, { onDelete: 'cascade' }).notNull(),
  /** Credencial del enlace para darse de baja. */
  token: varchar('token', { length: 40 }).notNull(),
  /** `skipped`: se dio de baja, se quedó sin correo o la campaña se canceló. */
  status: varchar('status', { length: 20 }).$type<'queued' | 'sent' | 'failed' | 'skipped'>().notNull().default('queued'),
  attempts: integer('attempts').notNull().default(0),
  nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true }),
  sentAt: timestamp('sent_at', { withTimezone: true }),
  unsubscribedAt: timestamp('unsubscribed_at', { withTimezone: true }),
}, (table) => ({
  personIdx: uniqueIndex('resto_campaign_recipients_person_idx').on(table.campaignId, table.customerId),
  tokenIdx: uniqueIndex('resto_campaign_recipients_token_idx').on(table.token),
  customerIdx: index('resto_campaign_recipients_customer_idx').on(table.customerId, table.sentAt),
  dueIdx: index('resto_campaign_recipients_due_idx').on(table.nextAttemptAt).where(sql`${table.status} = 'queued'`),
  statusCheck: check('resto_campaign_recipients_status_check', sql`${table.status} IN ('queued', 'sent', 'failed', 'skipped')`),
}));

/** Dinero ya recibido que se debe en comida; el código es la credencial. */
export const restoGiftCards = pgTable('resto_gift_cards', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  locationId: uuid('location_id').references(() => restoLocations.id, { onDelete: 'cascade' }).notNull(),
  code: varchar('code', { length: 20 }).notNull(),
  initialMinor: integer('initial_minor').notNull(),
  balanceMinor: integer('balance_minor').notNull(),
  currency: varchar('currency', { length: 3 }).notNull(),
  saleMethod: varchar('sale_method', { length: 20 }).$type<'cash' | 'card_manual' | 'other'>().notNull(),
  recipientName: varchar('recipient_name', { length: 80 }),
  message: varchar('message', { length: 200 }),
  status: varchar('status', { length: 10 }).$type<'active' | 'void'>().notNull().default('active'),
  createdByUserId: uuid('created_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  codeIdx: uniqueIndex('resto_gift_cards_code_idx').on(table.code),
  accountIdx: index('resto_gift_cards_account_idx').on(table.accountId, table.createdAt),
  locationFkIdx: index('resto_gift_cards_location_fk_idx').on(table.locationId),
  createdByUserFkIdx: index('resto_gift_cards_created_by_user_fk_idx').on(table.createdByUserId).where(sql`${table.createdByUserId} IS NOT NULL`),
}));

export const restoGiftCardMovements = pgTable('resto_gift_card_movements', {
  id: uuid('id').primaryKey().defaultRandom(),
  giftCardId: uuid('gift_card_id').references(() => restoGiftCards.id, { onDelete: 'cascade' }).notNull(),
  paymentId: uuid('payment_id').references(() => restoPayments.id, { onDelete: 'set null' }),
  kind: varchar('kind', { length: 10 }).$type<'issue' | 'redeem' | 'refund' | 'void'>().notNull(),
  amountMinor: integer('amount_minor').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  cardIdx: index('resto_gift_card_movements_card_idx').on(table.giftCardId, table.createdAt),
  paymentIdx: uniqueIndex('resto_gift_card_movements_payment_idx').on(table.paymentId, table.kind).where(sql`${table.paymentId} IS NOT NULL`),
}));

export const RESTO_EXPENSE_CATEGORIES = ['purchases', 'payroll', 'rent', 'utilities', 'supplies', 'marketing', 'maintenance', 'fees', 'taxes', 'other'] as const;
export type RestoExpenseCategory = (typeof RESTO_EXPENSE_CATEGORIES)[number];
/** De dónde salió el dinero. `till` = de la caja abierta, y descuenta su efectivo. */
export const RESTO_EXPENSE_SOURCES = ['till', 'cash', 'transfer', 'card'] as const;
export type RestoExpenseSource = (typeof RESTO_EXPENSE_SOURCES)[number];

/** Fase 20 — gasto o cuenta por pagar. Pendiente mientras `paidOn` es null. */
export const restoExpenses = pgTable('resto_expenses', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  locationId: uuid('location_id').references(() => restoLocations.id, { onDelete: 'cascade' }).notNull(),
  /** Compra de inventario que la originó: su costo llega al resultado al vender, no aquí. */
  purchaseId: uuid('purchase_id').references(() => restoPurchases.id, { onDelete: 'cascade' }),
  category: varchar('category', { length: 20 }).$type<RestoExpenseCategory>().notNull(),
  supplier: varchar('supplier', { length: 120 }),
  description: varchar('description', { length: 160 }),
  documentNumber: varchar('document_number', { length: 40 }),
  currency: varchar('currency', { length: 3 }).notNull(),
  /** Lo que se paga, con impuesto; `taxMinor` es la parte que se recupera. */
  amountMinor: integer('amount_minor').notNull(),
  taxMinor: integer('tax_minor').notNull().default(0),
  incurredOn: varchar('incurred_on', { length: 10 }).notNull(),
  dueOn: varchar('due_on', { length: 10 }),
  paidOn: varchar('paid_on', { length: 10 }),
  paidFrom: varchar('paid_from', { length: 10 }).$type<RestoExpenseSource>(),
  /** Mensual: al pagarla se crea la del mes siguiente, que hereda la marca. */
  repeats: boolean('repeats').notNull().default(false),
  createdByUserId: uuid('created_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  purchaseIdx: uniqueIndex('resto_expenses_purchase_idx').on(table.purchaseId).where(sql`${table.purchaseId} IS NOT NULL`),
  incurredIdx: index('resto_expenses_incurred_idx').on(table.locationId, table.incurredOn),
  paidIdx: index('resto_expenses_paid_idx').on(table.locationId, table.paidOn),
  amountCheck: check('resto_expenses_amount_check', sql`${table.amountMinor} >= 0 AND ${table.taxMinor} >= 0 AND ${table.taxMinor} <= ${table.amountMinor}`),
  accountFkIdx: index('resto_expenses_account_fk_idx').on(table.accountId),
  createdByUserFkIdx: index('resto_expenses_created_by_user_fk_idx').on(table.createdByUserId).where(sql`${table.createdByUserId} IS NOT NULL`),
}));

/** Fase 20 — cargos y abonos de la cuenta corriente de un cliente. `payment` es un abono. */
export const restoCreditEntries = pgTable('resto_credit_entries', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  locationId: uuid('location_id').references(() => restoLocations.id, { onDelete: 'cascade' }).notNull(),
  customerId: uuid('customer_id').references(() => restoCustomers.id, { onDelete: 'set null' }),
  /** Cobro de la cuenta que se cargó o se anuló. */
  paymentId: uuid('payment_id').references(() => restoPayments.id, { onDelete: 'set null' }),
  kind: varchar('kind', { length: 10 }).$type<'charge' | 'refund' | 'payment'>().notNull(),
  amountMinor: integer('amount_minor').notNull(),
  currency: varchar('currency', { length: 3 }).notNull(),
  method: varchar('method', { length: 10 }).$type<'cash' | 'card' | 'transfer'>(),
  /** Abono registrado por error. */
  voidedAt: timestamp('voided_at', { withTimezone: true }),
  createdByUserId: uuid('created_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  customerIdx: index('resto_credit_entries_customer_idx').on(table.customerId, table.createdAt),
  locationIdx: index('resto_credit_entries_location_idx').on(table.locationId, table.kind, table.createdAt),
  paymentIdx: uniqueIndex('resto_credit_entries_payment_idx').on(table.paymentId, table.kind).where(sql`${table.paymentId} IS NOT NULL`),
  accountFkIdx: index('resto_credit_entries_account_fk_idx').on(table.accountId),
  createdByUserFkIdx: index('resto_credit_entries_created_by_user_fk_idx').on(table.createdByUserId).where(sql`${table.createdByUserId} IS NOT NULL`),
}));

export type RestoReservationStatus = 'pending' | 'confirmed' | 'seated' | 'completed' | 'cancelled' | 'no_show';

/** Reserva (`booking`) o lista de espera (`waitlist`, que empieza cuando la persona se anota). */
export const restoReservations = pgTable('resto_reservations', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  locationId: uuid('location_id').references(() => restoLocations.id, { onDelete: 'cascade' }).notNull(),
  customerId: uuid('customer_id').references(() => restoCustomers.id, { onDelete: 'set null' }),
  tableId: uuid('table_id').references(() => restoTables.id, { onDelete: 'set null' }),
  kind: varchar('kind', { length: 12 }).$type<'booking' | 'waitlist'>().notNull(),
  status: varchar('status', { length: 12 }).$type<RestoReservationStatus>().notNull(),
  source: varchar('source', { length: 12 }).$type<'guest' | 'staff' | 'whatsapp'>().notNull(),
  publicToken: varchar('public_token', { length: 32 }).notNull(),
  name: varchar('name', { length: 80 }).notNull(),
  phone: varchar('phone', { length: 20 }).notNull(),
  email: varchar('email', { length: 160 }),
  partySize: integer('party_size').notNull(),
  startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
  endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
  note: varchar('note', { length: 280 }),
  /** Se le avisó que su mesa está lista. */
  notifiedAt: timestamp('notified_at', { withTimezone: true }),
  seatedAt: timestamp('seated_at', { withTimezone: true }),
  finishedAt: timestamp('finished_at', { withTimezone: true }),
  createdByUserId: uuid('created_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  tokenIdx: uniqueIndex('resto_reservations_token_idx').on(table.publicToken),
  locationIdx: index('resto_reservations_location_idx').on(table.locationId, table.startsAt),
  accountFkIdx: index('resto_reservations_account_fk_idx').on(table.accountId),
  customerFkIdx: index('resto_reservations_customer_fk_idx').on(table.customerId).where(sql`${table.customerId} IS NOT NULL`),
  tableFkIdx: index('resto_reservations_table_fk_idx').on(table.tableId).where(sql`${table.tableId} IS NOT NULL`),
  createdByUserFkIdx: index('resto_reservations_created_by_user_fk_idx').on(table.createdByUserId).where(sql`${table.createdByUserId} IS NOT NULL`),
}));

export const restoFeedback = pgTable('resto_feedback', {
  orderId: uuid('order_id').primaryKey().references(() => restoOrders.id, { onDelete: 'cascade' }),
  locationId: uuid('location_id').references(() => restoLocations.id, { onDelete: 'cascade' }).notNull(),
  rating: integer('rating').notNull(),
  comment: varchar('comment', { length: 1000 }),
  reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  locationIdx: index('resto_feedback_location_idx').on(table.locationId, table.createdAt),
}));

/** Número de WhatsApp Business de un local. Las llaves van cifradas. */
export const restoWhatsappAccounts = pgTable('resto_whatsapp_accounts', {
  locationId: uuid('location_id').primaryKey().references(() => restoLocations.id, { onDelete: 'cascade' }),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  phoneNumberId: varchar('phone_number_id', { length: 40 }).notNull(),
  wabaId: varchar('waba_id', { length: 40 }).notNull(),
  displayPhone: varchar('display_phone', { length: 30 }).notNull(),
  verifiedName: varchar('verified_name', { length: 160 }),
  accessToken: text('access_token').notNull(),
  appSecret: text('app_secret').notNull(),
  /** Va en la dirección del aviso y es la clave de verificación que pide Meta. */
  webhookToken: varchar('webhook_token', { length: 40 }).notNull(),
  lastWebhookAt: timestamp('last_webhook_at', { withTimezone: true }),
  connectedByUserId: uuid('connected_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  connectedAt: timestamp('connected_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  phoneIdx: uniqueIndex('resto_whatsapp_accounts_phone_idx').on(table.phoneNumberId),
  webhookIdx: uniqueIndex('resto_whatsapp_accounts_webhook_idx').on(table.webhookToken),
  accountFkIdx: index('resto_whatsapp_accounts_account_fk_idx').on(table.accountId),
  connectedByUserFkIdx: index('resto_whatsapp_accounts_connected_by_user_fk_idx').on(table.connectedByUserId).where(sql`${table.connectedByUserId} IS NOT NULL`),
}));

/** Lo que el cliente todavía tiene que confirmar. Los montos los calculó el servidor. */
export type RestoChatDraft = { id: string; runId: string | null; expiresAt: string } & (
  | { kind: 'order'; items: Array<{ productId: string; quantity: number; optionIds: string[]; note: string | null }>; name: string; note: string | null; scheduledFor: string | null; totalMinor: number }
  | { kind: 'reservation'; name: string; partySize: number; startsAt: string; note: string | null }
);

export const restoChats = pgTable('resto_chats', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  locationId: uuid('location_id').references(() => restoLocations.id, { onDelete: 'cascade' }).notNull(),
  phone: varchar('phone', { length: 20 }).notNull(),
  name: varchar('name', { length: 80 }),
  /** Quién atiende. */
  mode: varchar('mode', { length: 10 }).$type<'assistant' | 'person'>().notNull().default('assistant'),
  draft: jsonb('draft').$type<RestoChatDraft | null>(),
  /** Último pedido hecho por aquí: se le avisa cuando cambia. */
  lastOrderId: uuid('last_order_id').references(() => restoOrders.id, { onDelete: 'set null' }),
  lastInboundAt: timestamp('last_inbound_at', { withTimezone: true }),
  lastMessageAt: timestamp('last_message_at', { withTimezone: true }).notNull().defaultNow(),
  unread: integer('unread').notNull().default(0),
  /** Cuándo le toca responder al asistente. */
  dueAt: timestamp('due_at', { withTimezone: true }),
  attempts: integer('attempts').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  phoneIdx: uniqueIndex('resto_chats_phone_idx').on(table.locationId, table.phone),
  recentIdx: index('resto_chats_recent_idx').on(table.locationId, table.lastMessageAt),
  dueIdx: index('resto_chats_due_idx').on(table.dueAt).where(sql`${table.dueAt} IS NOT NULL`),
  accountFkIdx: index('resto_chats_account_fk_idx').on(table.accountId),
  lastOrderFkIdx: index('resto_chats_last_order_fk_idx').on(table.lastOrderId).where(sql`${table.lastOrderId} IS NOT NULL`),
}));

export type RestoChatButton = { id: string; title: string };

export const restoChatMessages = pgTable('resto_chat_messages', {
  id: uuid('id').primaryKey().defaultRandom(),
  chatId: uuid('chat_id').references(() => restoChats.id, { onDelete: 'cascade' }).notNull(),
  author: varchar('author', { length: 10 }).$type<'customer' | 'assistant' | 'staff'>().notNull(),
  kind: varchar('kind', { length: 10 }).$type<'text' | 'audio' | 'button' | 'other'>().notNull().default('text'),
  body: text('body').notNull(),
  /** Botones ofrecidos, botón tocado o audio por escuchar. */
  payload: jsonb('payload').$type<{ buttons?: RestoChatButton[]; buttonId?: string; mediaId?: string } | null>(),
  status: varchar('status', { length: 10 }).$type<'received' | 'handled' | 'queued' | 'sent' | 'delivered' | 'read' | 'failed'>().notNull(),
  providerId: varchar('provider_id', { length: 200 }),
  error: varchar('error', { length: 300 }),
  attempts: integer('attempts').notNull().default(0),
  nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true }),
  sentByUserId: uuid('sent_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  providerIdx: uniqueIndex('resto_chat_messages_provider_idx').on(table.providerId).where(sql`${table.providerId} IS NOT NULL`),
  chatIdx: index('resto_chat_messages_chat_idx').on(table.chatId, table.createdAt),
  queueIdx: index('resto_chat_messages_queue_idx').on(table.nextAttemptAt).where(sql`${table.status} = 'queued'`),
  sentByUserFkIdx: index('resto_chat_messages_sent_by_user_fk_idx').on(table.sentByUserId).where(sql`${table.sentByUserId} IS NOT NULL`),
}));

/** Fase 16 — turno planificado de una persona (la caja es `resto_shifts`). */
export const restoWorkShifts = pgTable('resto_work_shifts', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  locationId: uuid('location_id').references(() => restoLocations.id, { onDelete: 'cascade' }).notNull(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
  endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
  note: varchar('note', { length: 140 }),
  createdByUserId: uuid('created_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  locationIdx: index('resto_work_shifts_location_idx').on(table.locationId, table.startsAt),
  userIdx: index('resto_work_shifts_user_idx').on(table.userId, table.startsAt),
  rangeCheck: check('resto_work_shifts_range_check', sql`${table.endsAt} > ${table.startsAt} AND ${table.endsAt} <= ${table.startsAt} + interval '16 hours'`),
  accountFkIdx: index('resto_work_shifts_account_fk_idx').on(table.accountId),
  createdByUserFkIdx: index('resto_work_shifts_created_by_user_fk_idx').on(table.createdByUserId).where(sql`${table.createdByUserId} IS NOT NULL`),
}));

/** Asistencia: lo que de verdad trabajó. Una sola marca abierta por persona en el negocio. */
export const restoTimeEntries = pgTable('resto_time_entries', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  locationId: uuid('location_id').references(() => restoLocations.id, { onDelete: 'cascade' }).notNull(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
  endedAt: timestamp('ended_at', { withTimezone: true }),
  breakStartedAt: timestamp('break_started_at', { withTimezone: true }),
  breakMinutes: integer('break_minutes').notNull().default(0),
  note: varchar('note', { length: 140 }),
  /** Quién la corrigió o la escribió a mano; null = la marcó la propia persona. */
  editedByUserId: uuid('edited_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  editedAt: timestamp('edited_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  openIdx: uniqueIndex('resto_time_entries_open_idx').on(table.accountId, table.userId).where(sql`${table.endedAt} IS NULL`),
  locationIdx: index('resto_time_entries_location_idx').on(table.locationId, table.startedAt),
  rangeCheck: check('resto_time_entries_range_check', sql`(${table.endedAt} IS NULL OR ${table.endedAt} >= ${table.startedAt}) AND ${table.breakMinutes} >= 0`),
  breakCheck: check('resto_time_entries_break_check', sql`${table.breakStartedAt} IS NULL OR ${table.endedAt} IS NULL`),
  userFkIdx: index('resto_time_entries_user_fk_idx').on(table.userId),
  editedByUserFkIdx: index('resto_time_entries_edited_by_user_fk_idx').on(table.editedByUserId).where(sql`${table.editedByUserId} IS NOT NULL`),
}));

/** Pantalla de autoservicio. El token de su enlace es su credencial. */
export const restoKiosks = pgTable('resto_kiosks', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  locationId: uuid('location_id').references(() => restoLocations.id, { onDelete: 'cascade' }).notNull(),
  name: varchar('name', { length: 40 }).notNull(),
  publicToken: varchar('public_token', { length: 32 }).notNull(),
  /** Terminal Point junto a la pantalla, para pagar con tarjeta ahí mismo. */
  terminalId: varchar('terminal_id', { length: 80 }),
  lastSeenAt: timestamp('last_seen_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  tokenIdx: uniqueIndex('resto_kiosks_token_idx').on(table.publicToken),
  locationIdx: index('resto_kiosks_location_idx').on(table.locationId),
  accountFkIdx: index('resto_kiosks_account_fk_idx').on(table.accountId),
}));

/** Apps de delivery cuyos pedidos llegan a la misma pantalla (Fase 16). */
export const RESTO_CHANNEL_PROVIDERS = ['uber_eats', 'rappi'] as const;
export type RestoChannelProvider = (typeof RESTO_CHANNEL_PROVIDERS)[number];
/** Cómo tiene la app el pedido. */
export type RestoChannelState = 'new' | 'accepted' | 'ready' | 'cancelled';

export const restoChannelAccounts = pgTable('resto_channel_accounts', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  locationId: uuid('location_id').references(() => restoLocations.id, { onDelete: 'cascade' }).notNull(),
  provider: varchar('provider', { length: 20 }).$type<RestoChannelProvider>().notNull(),
  storeId: varchar('store_id', { length: 80 }).notNull(),
  storeName: varchar('store_name', { length: 160 }),
  clientId: varchar('client_id', { length: 160 }).notNull(),
  clientSecret: text('client_secret').notNull(),
  webhookSecret: text('webhook_secret'),
  accessToken: text('access_token'),
  accessTokenExpiresAt: timestamp('access_token_expires_at', { withTimezone: true }),
  autoAccept: boolean('auto_accept').notNull().default(false),
  prepMinutes: integer('prep_minutes').notNull().default(20),
  lastOrderAt: timestamp('last_order_at', { withTimezone: true }),
  lastError: varchar('last_error', { length: 200 }),
  /** Solo las apps que se consultan; null si avisan ellas. */
  nextPollAt: timestamp('next_poll_at', { withTimezone: true }),
  connectedByUserId: uuid('connected_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  connectedAt: timestamp('connected_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  locationIdx: uniqueIndex('resto_channel_accounts_location_idx').on(table.locationId, table.provider),
  storeIdx: index('resto_channel_accounts_store_idx').on(table.provider, table.storeId),
  pollIdx: index('resto_channel_accounts_poll_idx').on(table.nextPollAt).where(sql`${table.nextPollAt} IS NOT NULL`),
  providerCheck: check('resto_channel_accounts_provider_check', sql`${table.provider} IN ('uber_eats', 'rappi')`),
  prepCheck: check('resto_channel_accounts_prep_check', sql`${table.prepMinutes} BETWEEN 5 AND 120`),
  accountFkIdx: index('resto_channel_accounts_account_fk_idx').on(table.accountId),
  connectedByUserFkIdx: index('resto_channel_accounts_connected_by_user_fk_idx').on(table.connectedByUserId).where(sql`${table.connectedByUserId} IS NOT NULL`),
}));

export const restoChannelOrders = pgTable('resto_channel_orders', {
  orderId: uuid('order_id').primaryKey().references(() => restoOrders.id, { onDelete: 'cascade' }),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  locationId: uuid('location_id').references(() => restoLocations.id, { onDelete: 'cascade' }).notNull(),
  provider: varchar('provider', { length: 20 }).$type<RestoChannelProvider>().notNull(),
  externalId: varchar('external_id', { length: 120 }).notNull(),
  displayId: varchar('display_id', { length: 40 }).notNull(),
  state: varchar('state', { length: 20 }).$type<RestoChannelState>().notNull().default('new'),
  /** Hasta dónde hay que llevarlo en la app. */
  wanted: varchar('wanted', { length: 20 }).$type<'accepted' | 'ready' | 'cancelled'>(),
  acceptBy: timestamp('accept_by', { withTimezone: true }).notNull(),
  nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true }),
  attempts: integer('attempts').notNull().default(0),
  lastError: varchar('last_error', { length: 200 }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  externalIdx: uniqueIndex('resto_channel_orders_external_idx').on(table.locationId, table.provider, table.externalId),
  attemptIdx: index('resto_channel_orders_attempt_idx').on(table.nextAttemptAt).where(sql`${table.nextAttemptAt} IS NOT NULL`),
  newIdx: index('resto_channel_orders_new_idx').on(table.acceptBy).where(sql`${table.state} = 'new'`),
  stateCheck: check('resto_channel_orders_state_check', sql`${table.state} IN ('new', 'accepted', 'ready', 'cancelled')`),
  wantedCheck: check('resto_channel_orders_wanted_check', sql`${table.wanted} IS NULL OR ${table.wanted} IN ('accepted', 'ready', 'cancelled')`),
  accountFkIdx: index('resto_channel_orders_account_fk_idx').on(table.accountId),
}));

/** Qué abre una llave: `read` siempre va. */
export const RESTO_API_SCOPES = ['read', 'orders', 'catalog', 'sales'] as const;
export type RestoApiScope = (typeof RESTO_API_SCOPES)[number];

/** Llaves para integraciones y asistentes (Fase 16). Se guarda su huella, no la llave. */
export const restoApiKeys = pgTable('resto_api_keys', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  locationId: uuid('location_id').references(() => restoLocations.id, { onDelete: 'cascade' }).notNull(),
  name: varchar('name', { length: 60 }).notNull(),
  prefix: varchar('prefix', { length: 16 }).notNull(),
  keyHash: varchar('key_hash', { length: 64 }).notNull(),
  scopes: jsonb('scopes').$type<RestoApiScope[]>().notNull().default(sql`'[]'::jsonb`),
  createdByUserId: uuid('created_by_user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
}, (table) => ({
  hashIdx: uniqueIndex('resto_api_keys_hash_idx').on(table.keyHash),
  locationIdx: index('resto_api_keys_location_idx').on(table.locationId),
  accountFkIdx: index('resto_api_keys_account_fk_idx').on(table.accountId),
  createdByUserFkIdx: index('resto_api_keys_created_by_user_fk_idx').on(table.createdByUserId),
}));
