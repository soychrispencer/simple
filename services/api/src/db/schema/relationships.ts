import { sql } from 'drizzle-orm';
import { index, pgTable, text, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';
import { listings } from './listings.js';
import { accounts, users } from './users.js';

/** Relationship Engine — private notes on a contact (business × person). */
export const relationshipNotes = pgTable('relationship_notes', {
  id: uuid('id').primaryKey().defaultRandom(),
  vertical: varchar('vertical', { length: 20 }).notNull(),
  businessId: uuid('business_id').notNull(),
  personKind: varchar('person_kind', { length: 40 }).notNull().default('opaque'),
  personId: varchar('person_id', { length: 160 }).notNull(),
  body: text('body').notNull(),
  authorUserId: uuid('author_user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
}, (table) => ({
  businessPersonCreatedIdx: index('relationship_notes_business_person_created_idx').on(
    table.vertical,
    table.businessId,
    table.personId,
    table.createdAt,
  ),
  authorUserFkIdx: index('relationship_notes_author_user_fk_idx').on(table.authorUserId),
}));

/** A company account can assign each marketplace contact to one teammate. */
export const accountRelationshipAssignments = pgTable('account_relationship_assignments', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  vertical: varchar('vertical', { length: 20 }).notNull(),
  personId: varchar('person_id', { length: 160 }).notNull(),
  assignedUserId: uuid('assigned_user_id').references(() => users.id, { onDelete: 'set null' }),
  assignedByUserId: uuid('assigned_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  stage: varchar('stage', { length: 30 }).notNull().default('new'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
}, (table) => ({
  accountPersonUniqueIdx: uniqueIndex('account_relationship_assignments_account_person_idx').on(
    table.accountId,
    table.vertical,
    table.personId,
  ),
  assigneeIdx: index('account_relationship_assignments_assignee_idx').on(table.accountId, table.assignedUserId),
  assignedByUserFkIdx: index('account_relationship_assignments_assigned_by_user_fk_idx').on(table.assignedByUserId).where(sql`${table.assignedByUserId} IS NOT NULL`),
  assignedUserFkIdx: index('account_relationship_assignments_assigned_user_fk_idx').on(table.assignedUserId).where(sql`${table.assignedUserId} IS NOT NULL`),
}));

/** Small, account-scoped follow-ups attached to a marketplace contact. */
export const accountRelationshipTasks = pgTable('account_relationship_tasks', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  vertical: varchar('vertical', { length: 20 }).notNull(),
  personId: varchar('person_id', { length: 160 }).notNull(),
  title: varchar('title', { length: 180 }).notNull(),
  assignedUserId: uuid('assigned_user_id').references(() => users.id, { onDelete: 'set null' }),
  createdByUserId: uuid('created_by_user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  dueAt: timestamp('due_at'),
  reminderSentAt: timestamp('reminder_sent_at'),
  status: varchar('status', { length: 20 }).notNull().default('open'),
  completedAt: timestamp('completed_at'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
}, (table) => ({
  contactDueIdx: index('account_relationship_tasks_contact_due_idx').on(
    table.accountId,
    table.vertical,
    table.personId,
    table.dueAt,
  ),
  assigneeStatusIdx: index('account_relationship_tasks_assignee_status_idx').on(
    table.accountId,
    table.assignedUserId,
    table.status,
    table.dueAt,
  ),
  assignedUserFkIdx: index('account_relationship_tasks_assigned_user_fk_idx').on(table.assignedUserId).where(sql`${table.assignedUserId} IS NOT NULL`),
  createdByUserFkIdx: index('account_relationship_tasks_created_by_user_fk_idx').on(table.createdByUserId),
}));

/** A team member can own the next actions on a shared property listing. */
export const accountListingAssignments = pgTable('account_listing_assignments', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  vertical: varchar('vertical', { length: 20 }).notNull(),
  listingId: uuid('listing_id').references(() => listings.id, { onDelete: 'cascade' }).notNull(),
  assignedUserId: uuid('assigned_user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  assignedByUserId: uuid('assigned_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
}, (table) => ({
  listingMemberUniqueIdx: uniqueIndex('account_listing_assignments_listing_member_idx').on(
    table.accountId,
    table.listingId,
    table.assignedUserId,
  ),
  memberIdx: index('account_listing_assignments_member_idx').on(
    table.accountId,
    table.assignedUserId,
    table.vertical,
  ),
  assignedByUserFkIdx: index('account_listing_assignments_assigned_by_user_fk_idx').on(table.assignedByUserId).where(sql`${table.assignedByUserId} IS NOT NULL`),
  assignedUserFkIdx: index('account_listing_assignments_assigned_user_fk_idx').on(table.assignedUserId),
  listingFkIdx: index('account_listing_assignments_listing_fk_idx').on(table.listingId),
}));
