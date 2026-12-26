import { sql } from 'drizzle-orm';
import { boolean, check, foreignKey, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';

// Users table
export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: varchar('email', { length: 255 }).unique().notNull(),
  passwordHash: varchar('password_hash', { length: 255 }),
  name: varchar('name', { length: 255 }).notNull(),
  phone: varchar('phone', { length: 20 }),
  emailNotifyInvitations: boolean('email_notify_invitations').notNull().default(true),
  emailNotifyRequests: boolean('email_notify_requests').notNull().default(true),
  emailNotifyAgenda: boolean('email_notify_agenda').notNull().default(true),
  emailNotifyAccount: boolean('email_notify_account').notNull().default(true),
  inAppNotificationsEnabled: boolean('in_app_notifications_enabled').notNull().default(true),
  lastNotificationEmailAt: timestamp('last_notification_email_at'),
  role: varchar('role', { length: 20 }).notNull().default('user'), // 'user' | 'admin' | 'superadmin'; business work roles live on their own profiles or memberships
  status: varchar('status', { length: 20 }).notNull().default('active'), // 'active' | 'verified' | 'suspended'
  primaryVertical: varchar('primary_vertical', { length: 20 }), // Signup/product context and optional scope for platform admins; not workspace activity
  signupApp: varchar('signup_app', { length: 40 }),
  signupOrigin: varchar('signup_origin', { length: 255 }),
  avatarUrl: varchar('avatar_url', { length: 500 }),
  timezone: varchar('timezone', { length: 50 }).notNull().default('America/Santiago'),
  dstEnabled: boolean('dst_enabled').notNull().default(false),
  residenceCountryCode: varchar('residence_country_code', { length: 3 }).notNull().default('CL'),
  residenceRegionId: varchar('residence_region_id', { length: 50 }),
  residenceRegionName: varchar('residence_region_name', { length: 120 }),
  residenceLocalityId: varchar('residence_locality_id', { length: 50 }),
  residenceLocalityName: varchar('residence_locality_name', { length: 120 }),
  // OAuth fields
  provider: varchar('provider', { length: 20 }), // 'local' | 'google' | 'facebook' | etc.
  providerId: varchar('provider_id', { length: 255 }), // ID from OAuth provider
  pendingEmail: varchar('pending_email', { length: 255 }),
  googleCalendarId: varchar('google_calendar_id', { length: 255 }),
  googleCalendarAccessToken: text('google_calendar_access_token'),
  googleCalendarRefreshToken: text('google_calendar_refresh_token'),
  googleCalendarTokenExpiry: timestamp('google_calendar_token_expiry'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
  lastLoginAt: timestamp('last_login_at'),
  sessionValidAfter: timestamp('session_valid_after'),
});

export const accounts = pgTable('accounts', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: varchar('name', { length: 160 }).notNull(),
  type: varchar('type', { length: 30 }).notNull().default('general'),
  ownerUserId: uuid('owner_user_id').references(() => users.id).notNull(),
  isPersonal: boolean('is_personal').notNull().default(true),
  businessLegalName: varchar('business_legal_name', { length: 200 }),
  businessTaxId: varchar('business_tax_id', { length: 20 }),
  billingAddressId: uuid('billing_address_id'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
}, (table) => ({
  ownerIdx: index('accounts_owner_idx').on(table.ownerUserId),
  uniquePersonalOwner: uniqueIndex('accounts_single_personal_owner_idx')
    .on(table.ownerUserId)
    .where(sql`${table.isPersonal}`),
  billingAddressFkIdx: index('accounts_billing_address_fk_idx').on(table.billingAddressId).where(sql`${table.billingAddressId} IS NOT NULL`),
}));

export const accountUsers = pgTable('account_users', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id).notNull(),
  userId: uuid('user_id').references(() => users.id).notNull(),
  role: varchar('role', { length: 20 }).notNull().default('owner'),
  isDefault: boolean('is_default').notNull().default(false), // Cuenta de base (la personal). La activa en cada app: modules/accounts/active-account.ts
  apps: text('apps').array(), // Apps en que sirve la membresía; null = todas
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
}, (table) => ({
  uniqueAccountUser: uniqueIndex('account_users_account_user_idx').on(table.accountId, table.userId),
  uniqueDefaultAccountPerUser: uniqueIndex('account_users_default_user_idx')
    .on(table.userId)
    .where(sql`${table.isDefault}`),
  uniqueOwnerPerAccount: uniqueIndex('account_users_single_owner_idx')
    .on(table.accountId)
    .where(sql`${table.role} = 'owner'`),
  validAccountUserRole: check(
    'account_users_role_allowed_check',
    sql`${table.role} IN ('owner', 'admin', 'agent')`,
  ),
  userIdx: index('account_users_user_idx').on(table.userId),
  accountIdx: index('account_users_account_idx').on(table.accountId),
  accountCreatedUserIdx: index('account_users_account_created_user_idx').on(
    table.accountId,
    table.createdAt,
    table.userId,
  ),
}));

// Cuenta con que cada persona trabaja en cada app. Sin fila: su cuenta personal.
export const userAppAccounts = pgTable('user_app_accounts', {
  userId: uuid('user_id').notNull(),
  app: varchar('app', { length: 20 }).notNull(),
  accountId: uuid('account_id').notNull(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
}, (table) => ({
  pk: primaryKey({ name: 'user_app_accounts_pk', columns: [table.userId, table.app] }),
  membershipFk: foreignKey({
    name: 'user_app_accounts_membership_fk',
    columns: [table.accountId, table.userId],
    foreignColumns: [accountUsers.accountId, accountUsers.userId],
  }).onDelete('cascade'),
  membershipFkIdx: index('user_app_accounts_membership_fk_idx').on(table.accountId, table.userId),
}));

export const accountInvitations = pgTable('account_invitations', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  vertical: varchar('vertical', { length: 20 }).notNull().default('propiedades'),
  email: varchar('email', { length: 255 }).notNull(),
  role: varchar('role', { length: 20 }).notNull().default('agent'),
  tokenHash: varchar('token_hash', { length: 64 }).notNull(),
  invitedByUserId: uuid('invited_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  expiresAt: timestamp('expires_at').notNull(),
  acceptedAt: timestamp('accepted_at'),
  revokedAt: timestamp('revoked_at'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (table) => ({
  validInvitationRole: check(
    'account_invitations_role_allowed_check',
    sql`${table.role} IN ('admin', 'agent')`,
  ),
  tokenIdx: uniqueIndex('account_invitations_token_hash_idx').on(table.tokenHash),
  accountIdx: index('account_invitations_account_idx').on(table.accountId),
  emailIdx: index('account_invitations_email_idx').on(table.email),
  accountPendingCreatedIdx: index('account_invitations_account_pending_created_idx')
    .on(table.accountId, table.createdAt, table.id)
    .where(sql`${table.acceptedAt} IS NULL AND ${table.revokedAt} IS NULL`),
  invitedByUserFkIdx: index('account_invitations_invited_by_user_fk_idx').on(table.invitedByUserId).where(sql`${table.invitedByUserId} IS NOT NULL`),
}));

// The business activity belongs to the account and product, not to a login identity.
export const accountVerticalSettings = pgTable('account_vertical_settings', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'cascade' }).notNull(),
  vertical: varchar('vertical', { length: 20 }).notNull(),
  accountKind: varchar('account_kind', { length: 20 }).notNull().default('individual'),
  operatorSubtype: varchar('operator_subtype', { length: 40 }),
  operatorSubtypeCustom: varchar('operator_subtype_custom', { length: 160 }),
  onboardingCompletedAt: timestamp('onboarding_completed_at'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
}, (table) => ({
  uniqueAccountVertical: uniqueIndex('account_vertical_settings_account_vertical_idx').on(table.accountId, table.vertical),
  verticalIdx: index('account_vertical_settings_vertical_idx').on(table.vertical),
}));

/** Per-person, per-product onboarding progress; this does not grant workspace permissions. */
export const userVerticalOnboarding = pgTable('user_vertical_onboarding', {
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  vertical: varchar('vertical', { length: 20 }).notNull(),
  version: integer('version').notNull().default(1),
  status: varchar('status', { length: 20 }).notNull().default('in_progress'),
  step: integer('step').notNull().default(0),
  answers: jsonb('answers').$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
  startedAt: timestamp('started_at').notNull().defaultNow(),
  deferredAt: timestamp('deferred_at'),
  completedAt: timestamp('completed_at'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
}, (table) => ({
  userVerticalPrimaryKey: primaryKey({ columns: [table.userId, table.vertical] }),
  validVertical: check('user_vertical_onboarding_vertical_check', sql`${table.vertical} IN ('autos', 'propiedades', 'agenda', 'serenatas')`),
  validStatus: check('user_vertical_onboarding_status_check', sql`${table.status} IN ('in_progress', 'deferred', 'completed')`),
  validStep: check('user_vertical_onboarding_step_check', sql`${table.step} BETWEEN 0 AND 3`),
  completedHasTimestamp: check('user_vertical_onboarding_completed_check', sql`${table.status} <> 'completed' OR ${table.completedAt} IS NOT NULL`),
  deferredHasTimestamp: check('user_vertical_onboarding_deferred_check', sql`${table.status} <> 'deferred' OR ${table.deferredAt} IS NOT NULL`),
}));

export const passwordResetTokens = pgTable('password_reset_tokens', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').references(() => users.id).notNull(),
  tokenHash: varchar('token_hash', { length: 255 }).notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  usedAt: timestamp('used_at'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (table) => ({
  uniqueTokenHash: uniqueIndex('password_reset_tokens_token_hash_idx').on(table.tokenHash),
  userFkIdx: index('password_reset_tokens_user_fk_idx').on(table.userId),
}));

export const emailVerificationTokens = pgTable('email_verification_tokens', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').references(() => users.id).notNull(),
  tokenHash: varchar('token_hash', { length: 255 }).notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  usedAt: timestamp('used_at'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (table) => ({
  uniqueTokenHash: uniqueIndex('email_verification_tokens_token_hash_idx').on(table.tokenHash),
  userFkIdx: index('email_verification_tokens_user_fk_idx').on(table.userId),
}));

export const userPlatformAccess = pgTable('user_platform_access', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').references(() => users.id).notNull(),
  app: varchar('app', { length: 40 }).notNull(),
  role: varchar('role', { length: 40 }).notNull().default('user'), // Product access metadata; team permissions live in account_users
  status: varchar('status', { length: 20 }).notNull().default('active'),
  origin: varchar('origin', { length: 255 }),
  firstSeenAt: timestamp('first_seen_at').notNull().defaultNow(),
  activatedAt: timestamp('activated_at'),
  lastLoginAt: timestamp('last_login_at'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
}, (table) => ({
  uniqueUserApp: uniqueIndex('user_platform_access_user_app_idx').on(table.userId, table.app),
  userIdx: index('user_platform_access_user_idx').on(table.userId),
  appIdx: index('user_platform_access_app_idx').on(table.app),
  statusIdx: index('user_platform_access_status_idx').on(table.status),
}));
