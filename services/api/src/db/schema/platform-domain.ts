import { sql } from 'drizzle-orm';
import {
  bigserial,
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

/**
 * Core de dominio (Commands / Domain Events). Lo usan las verticales que siguen
 * el patrón command → transacción (estado + outbox) → consumidor idempotente.
 * Las filas del outbox no se borran: son también la auditoría de hechos.
 */
export const platformOutbox = pgTable('platform_outbox', {
  seq: bigserial('seq', { mode: 'number' }).primaryKey(),
  eventId: uuid('event_id').notNull(),
  type: varchar('type', { length: 120 }).notNull(),
  version: integer('version').notNull(),
  occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
  vertical: varchar('vertical', { length: 40 }).notNull(),
  businessId: uuid('business_id').notNull(),
  locationId: uuid('location_id'),
  aggregateType: varchar('aggregate_type', { length: 60 }).notNull(),
  aggregateId: uuid('aggregate_id').notNull(),
  actorType: varchar('actor_type', { length: 20 }).notNull(),
  actorId: uuid('actor_id'),
  correlationId: uuid('correlation_id').notNull(),
  causationId: uuid('causation_id'),
  payload: jsonb('payload').notNull(),
  publishedAt: timestamp('published_at', { withTimezone: true }),
  attempts: integer('attempts').notNull().default(0),
  lastError: text('last_error'),
  nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true }),
}, (table) => ({
  eventIdIdx: uniqueIndex('platform_outbox_event_id_idx').on(table.eventId),
  pendingIdx: index('platform_outbox_pending_idx').on(table.seq).where(sql`${table.publishedAt} IS NULL`),
  aggregateIdx: index('platform_outbox_aggregate_idx').on(table.aggregateType, table.aggregateId, table.seq),
  businessIdx: index('platform_outbox_business_idx').on(table.businessId, table.occurredAt),
  locationIdx: index('platform_outbox_location_idx').on(table.locationId, table.seq).where(sql`${table.locationId} IS NOT NULL`),
}));

export const platformProcessedEvents = pgTable('platform_processed_events', {
  eventId: uuid('event_id').notNull(),
  handlerName: varchar('handler_name', { length: 120 }).notNull(),
  processedAt: timestamp('processed_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  pk: primaryKey({ columns: [table.eventId, table.handlerName] }),
}));

export const platformIdempotencyKeys = pgTable('platform_idempotency_keys', {
  id: uuid('id').primaryKey().defaultRandom(),
  scope: varchar('scope', { length: 200 }).notNull(),
  key: varchar('key', { length: 200 }).notNull(),
  requestHash: varchar('request_hash', { length: 64 }).notNull(),
  responseStatus: integer('response_status').notNull(),
  responseBody: jsonb('response_body').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  scopeKeyIdx: uniqueIndex('platform_idempotency_keys_scope_key_idx').on(table.scope, table.key),
  createdIdx: index('platform_idempotency_keys_created_idx').on(table.createdAt),
}));
