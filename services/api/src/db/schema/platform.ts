import { index, integer, pgTable, primaryKey, text, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';
import { users } from './users.js';

/** Medición de uso del panel: visitas por sección, día (America/Santiago) y usuario. */
export const panelUsageDaily = pgTable('panel_usage_daily', {
  day: varchar('day', { length: 10 }).notNull(),
  vertical: varchar('vertical', { length: 20 }).notNull(),
  section: varchar('section', { length: 120 }).notNull(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  views: integer('views').notNull().default(0),
  lastSeenAt: timestamp('last_seen_at').notNull().defaultNow(),
}, (table) => ({
  pk: primaryKey({ name: 'panel_usage_daily_pk', columns: [table.day, table.vertical, table.section, table.userId] }),
  verticalDayIdx: index('panel_usage_daily_vertical_day_idx').on(table.vertical, table.day),
  userFkIdx: index('panel_usage_daily_user_fk_idx').on(table.userId),
}));

// ═══════════════════════════════════════════════════════════════════════════════

export const platformNews = pgTable('platform_news', {
  id: uuid('id').primaryKey().defaultRandom(),
  app: varchar('app', { length: 20 }).notNull().default('agenda'),
  title: varchar('title', { length: 120 }).notNull(),
  body: text('body').notNull(),
  linkHref: varchar('link_href', { length: 300 }),
  linkLabel: varchar('link_label', { length: 40 }),
  publishedAt: timestamp('published_at'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
}, (table) => ({
  appPublishedIdx: index('platform_news_app_published_idx').on(table.app, table.publishedAt),
}));
