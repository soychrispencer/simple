import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
  index,
} from 'drizzle-orm/pg-core';
import { accounts, users } from './users.js';

export type FansBankTransferData = {
  bank: string;
  accountType: string;
  accountNumber: string;
  holderName: string;
  holderRut: string;
  holderEmail: string;
  alias?: string;
  /** Moneda de la cuenta bancaria; el fan ve el equivalente aproximado en esta moneda. */
  currency?: string;
};

export const fansCreatorProfiles = pgTable('fans_creator_profiles', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'set null' }),
  handle: varchar('handle', { length: 64 }).notNull(),
  displayName: varchar('display_name', { length: 120 }).notNull(),
  headline: varchar('headline', { length: 180 }),
  bio: text('bio'),
  category: varchar('category', { length: 60 }).notNull().default('lifestyle'),
  countryCode: varchar('country_code', { length: 3 }).notNull().default('CL'),
  currency: varchar('currency', { length: 10 }).notNull().default('CLP'),
  language: varchar('language', { length: 10 }).notNull().default('es'),
  avatarUrl: varchar('avatar_url', { length: 500 }),
  coverUrl: varchar('cover_url', { length: 500 }),
  creatorKind: varchar('creator_kind', { length: 30 }).notNull().default('human_verified'),
  operatorUserId: uuid('operator_user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  twinRealPersonUserId: uuid('twin_real_person_user_id').references(() => users.id, { onDelete: 'set null' }),
  contentLane: varchar('content_lane', { length: 20 }).notNull().default('sfw'),
  verificationStatus: varchar('verification_status', { length: 25 }).notNull().default('pending'),
  aiAssistantEnabled: boolean('ai_assistant_enabled').notNull().default(false),
  aiDisclosureText: varchar('ai_disclosure_text', { length: 240 }),
  saasPlan: varchar('saas_plan', { length: 20 }).notNull().default('starter'),
  saasStatus: varchar('saas_status', { length: 25 }).notNull().default('pending_verification'),
  saasExpiresAt: timestamp('saas_expires_at'),
  saasTrialStartedAt: timestamp('saas_trial_started_at'),
  saasTrialEndsAt: timestamp('saas_trial_ends_at'),
  saasTrialConsumed: boolean('saas_trial_consumed').notNull().default(false),
  saasGraceEndsAt: timestamp('saas_grace_ends_at'),
  extraProfileSlots: integer('extra_profile_slots').notNull().default(0),
  storageQuotaBytes: bigint('storage_quota_bytes', { mode: 'number' }).notNull().default(26843545600),
  vaultUsedBytes: bigint('vault_used_bytes', { mode: 'number' }).notNull().default(0),
  extraStreamingMinutes: integer('extra_streaming_minutes').notNull().default(0),
  extraBroadcastCredits: integer('extra_broadcast_credits').notNull().default(0),
  customDomain: varchar('custom_domain', { length: 255 }),
  customDomainVerified: boolean('custom_domain_verified').notNull().default(false),
  agendaSlug: varchar('agenda_slug', { length: 255 }),
  linkInBioTheme: jsonb('link_in_bio_theme').$type<{
    accentColor?: string;
    layoutStyle?: 'editorial' | 'cards' | 'minimal';
    ctaLabel?: string;
    externalLinks?: Array<{ label: string; url: string }>;
  }>().notNull().default(sql`'{}'::jsonb`),
  allowsCollabs: boolean('allows_collabs').notNull().default(true),
  tipMenuEnabled: boolean('tip_menu_enabled').notNull().default(true),
  customRequestsEnabled: boolean('custom_requests_enabled').notNull().default(true),
  isPublished: boolean('is_published').notNull().default(true),
  featuredUntil: timestamp('featured_until'),
  mpAccessToken: text('mp_access_token'),
  mpPublicKey: varchar('mp_public_key', { length: 120 }),
  mpUserId: varchar('mp_user_id', { length: 80 }),
  mpRefreshToken: text('mp_refresh_token'),
  mpConnectedAt: timestamp('mp_connected_at'),
  usdcWalletAddress: varchar('usdc_wallet_address', { length: 120 }),
  usdcNetwork: varchar('usdc_network', { length: 30 }).notNull().default('base'),
  usdcConnectedAt: timestamp('usdc_connected_at'),
  // Cobros manuales directos al creador (transferencia / link de pago propio).
  acceptsTransfer: boolean('accepts_transfer').notNull().default(false),
  bankTransferData: jsonb('bank_transfer_data').$type<FansBankTransferData | null>(),
  acceptsPaymentLink: boolean('accepts_payment_link').notNull().default(false),
  paymentLinkUrl: varchar('payment_link_url', { length: 500 }),
  prepaidPlansEnabled: boolean('prepaid_plans_enabled').notNull().default(true),
  /** Da acceso provisional al subir el comprobante; se retira si el creador rechaza. */
  manualInstantAccess: boolean('manual_instant_access').notNull().default(false),
  escrowHoldDays: integer('escrow_hold_days').notNull().default(7),
  followersCount: integer('followers_count').notNull().default(0),
  subscribersCount: integer('subscribers_count').notNull().default(0),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
}, (table) => ({
  handleUniqueIdx: uniqueIndex('fans_creator_profiles_handle_idx').on(table.handle),
  userIdx: index('fans_creator_profiles_user_idx').on(table.userId),
  operatorIdx: index('fans_creator_profiles_operator_idx').on(table.operatorUserId),
  kindLaneIdx: index('fans_creator_profiles_kind_lane_idx').on(table.creatorKind, table.contentLane, table.verificationStatus),
  accountFkIdx: index('fans_creator_profiles_account_fk_idx').on(table.accountId).where(sql`${table.accountId} IS NOT NULL`),
  twinRealPersonUserFkIdx: index('fans_creator_profiles_twin_real_person_user_fk_idx').on(table.twinRealPersonUserId).where(sql`${table.twinRealPersonUserId} IS NOT NULL`),
}));

export const fansCreatorVerifications = pgTable('fans_creator_verifications', {
  id: uuid('id').primaryKey().defaultRandom(),
  profileId: uuid('profile_id').references(() => fansCreatorProfiles.id, { onDelete: 'cascade' }).notNull(),
  applicantUserId: uuid('applicant_user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  kind: varchar('kind', { length: 30 }).notNull(),
  fullLegalName: varchar('full_legal_name', { length: 180 }).notNull(),
  birthDate: varchar('birth_date', { length: 20 }).notNull(),
  documentCountry: varchar('document_country', { length: 3 }).notNull().default('CL'),
  documentLast4: varchar('document_last4', { length: 12 }),
  documentHash: varchar('document_hash', { length: 128 }),
  livenessSelfieConfirmed: boolean('liveness_selfie_confirmed').notNull().default(false),
  likenessContractAccepted: boolean('likeness_contract_accepted').notNull().default(false),
  twinRealPersonEmail: varchar('twin_real_person_email', { length: 255 }),
  evidenceNotes: text('evidence_notes'),
  status: varchar('status', { length: 20 }).notNull().default('pending'),
  reviewedByUserId: uuid('reviewed_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  reviewedAt: timestamp('reviewed_at'),
  rejectionReason: text('rejection_reason'),
  autoChecksJson: jsonb('auto_checks_json'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (table) => ({
  profileIdx: index('fans_creator_verifications_profile_idx').on(table.profileId, table.status),
  applicantUserFkIdx: index('fans_creator_verifications_applicant_user_fk_idx').on(table.applicantUserId),
  reviewedByUserFkIdx: index('fans_creator_verifications_reviewed_by_user_fk_idx').on(table.reviewedByUserId).where(sql`${table.reviewedByUserId} IS NOT NULL`),
}));

export const fansTiers = pgTable('fans_tiers', {
  id: uuid('id').primaryKey().defaultRandom(),
  creatorProfileId: uuid('creator_profile_id').references(() => fansCreatorProfiles.id, { onDelete: 'cascade' }).notNull(),
  name: varchar('name', { length: 80 }).notNull(),
  description: text('description'),
  priceAmount: integer('price_amount').notNull(),
  currency: varchar('currency', { length: 10 }).notNull().default('CLP'),
  billingPeriodDays: integer('billing_period_days').notNull().default(30),
  trialDays: integer('trial_days').notNull().default(0),
  badgeColor: varchar('badge_color', { length: 20 }).notNull().default('#0284C7'),
  perksJson: jsonb('perks_json').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  isActive: boolean('is_active').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (table) => ({
  creatorIdx: index('fans_tiers_creator_idx').on(table.creatorProfileId, table.isActive),
}));

export const fansVaultItems = pgTable('fans_vault_items', {
  id: uuid('id').primaryKey().defaultRandom(),
  creatorProfileId: uuid('creator_profile_id').references(() => fansCreatorProfiles.id, { onDelete: 'cascade' }).notNull(),
  uploadedByUserId: uuid('uploaded_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  folderName: varchar('folder_name', { length: 80 }).notNull().default('General'),
  title: varchar('title', { length: 160 }).notNull(),
  mediaType: varchar('media_type', { length: 20 }).notNull(),
  storageKey: varchar('storage_key', { length: 500 }).notNull(),
  previewKey: varchar('preview_key', { length: 500 }),
  mimeType: varchar('mime_type', { length: 100 }).notNull(),
  sizeBytes: bigint('size_bytes', { mode: 'number' }).notNull().default(0),
  durationSeconds: integer('duration_seconds'),
  width: integer('width'),
  height: integer('height'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (table) => ({
  creatorFolderIdx: index('fans_vault_items_creator_idx').on(table.creatorProfileId, table.folderName, table.createdAt),
  uploadedByUserFkIdx: index('fans_vault_items_uploaded_by_user_fk_idx').on(table.uploadedByUserId).where(sql`${table.uploadedByUserId} IS NOT NULL`),
}));

export const fansPosts = pgTable('fans_posts', {
  id: uuid('id').primaryKey().defaultRandom(),
  creatorProfileId: uuid('creator_profile_id').references(() => fansCreatorProfiles.id, { onDelete: 'cascade' }).notNull(),
  authorUserId: uuid('author_user_id').references(() => users.id, { onDelete: 'set null' }),
  postType: varchar('post_type', { length: 20 }).notNull().default('feed'),
  caption: text('caption').notNull().default(''),
  tagsJson: jsonb('tags_json').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  visibility: varchar('visibility', { length: 25 }).notNull().default('public_sfw'),
  minTierId: uuid('min_tier_id').references(() => fansTiers.id, { onDelete: 'set null' }),
  ppvPriceAmount: integer('ppv_price_amount').notNull().default(0),
  freePreviewCount: integer('free_preview_count').notNull().default(0),
  currency: varchar('currency', { length: 10 }).notNull().default('CLP'),
  contentLane: varchar('content_lane', { length: 20 }).notNull().default('sfw'),
  moderationStatus: varchar('moderation_status', { length: 25 }).notNull().default('published'),
  moderationReason: text('moderation_reason'),
  isPinned: boolean('is_pinned').notNull().default(false),
  scheduledFor: timestamp('scheduled_for'),
  goalTitle: varchar('goal_title', { length: 160 }),
  goalTargetAmount: integer('goal_target_amount').notNull().default(0),
  goalRaisedAmount: integer('goal_raised_amount').notNull().default(0),
  expiresAt: timestamp('expires_at'),
  interactiveJson: jsonb('interactive_json').$type<Record<string, unknown> | null>(),
  likesCount: integer('likes_count').notNull().default(0),
  commentsCount: integer('comments_count').notNull().default(0),
  unlocksCount: integer('unlocks_count').notNull().default(0),
  viewsCount: integer('views_count').notNull().default(0),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
}, (table) => ({
  feedIdx: index('fans_posts_feed_idx').on(table.moderationStatus, table.visibility, table.createdAt),
  creatorIdx: index('fans_posts_creator_idx').on(table.creatorProfileId, table.createdAt),
  authorUserFkIdx: index('fans_posts_author_user_fk_idx').on(table.authorUserId).where(sql`${table.authorUserId} IS NOT NULL`),
  minTierFkIdx: index('fans_posts_min_tier_fk_idx').on(table.minTierId).where(sql`${table.minTierId} IS NOT NULL`),
}));

export const fansPostMedia = pgTable('fans_post_media', {
  id: uuid('id').primaryKey().defaultRandom(),
  postId: uuid('post_id').references(() => fansPosts.id, { onDelete: 'cascade' }).notNull(),
  vaultItemId: uuid('vault_item_id').references(() => fansVaultItems.id, { onDelete: 'cascade' }).notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
}, (table) => ({
  postIdx: index('fans_post_media_post_idx').on(table.postId, table.sortOrder),
  vaultItemFkIdx: index('fans_post_media_vault_item_fk_idx').on(table.vaultItemId),
}));

export const fansPostCollaborators = pgTable('fans_post_collaborators', {
  id: uuid('id').primaryKey().defaultRandom(),
  postId: uuid('post_id').references(() => fansPosts.id, { onDelete: 'cascade' }).notNull(),
  creatorProfileId: uuid('creator_profile_id').references(() => fansCreatorProfiles.id, { onDelete: 'cascade' }).notNull(),
  collaboratorProfileId: uuid('collaborator_profile_id').references(() => fansCreatorProfiles.id, { onDelete: 'cascade' }).notNull(),
  roleLabel: varchar('role_label', { length: 80 }).notNull().default('Co-creador'),
  revenueSharePct: integer('revenue_share_pct').notNull().default(50),
  consentStatus: varchar('consent_status', { length: 20 }).notNull().default('pending'),
  consentedAt: timestamp('consented_at'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (table) => ({
  postCollabUnique: uniqueIndex('fans_post_collaborators_unique_idx').on(table.postId, table.collaboratorProfileId),
  collabInboxIdx: index('fans_post_collaborators_inbox_idx').on(table.collaboratorProfileId, table.consentStatus),
  creatorProfileFkIdx: index('fans_post_collaborators_creator_profile_fk_idx').on(table.creatorProfileId),
}));

export const fansFollows = pgTable('fans_follows', {
  id: uuid('id').primaryKey().defaultRandom(),
  fanUserId: uuid('fan_user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  creatorProfileId: uuid('creator_profile_id').references(() => fansCreatorProfiles.id, { onDelete: 'cascade' }).notNull(),
  promoCode: varchar('promo_code', { length: 64 }),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (table) => ({
  uniqueFollow: uniqueIndex('fans_follows_unique_idx').on(table.fanUserId, table.creatorProfileId),
  creatorProfileFkIdx: index('fans_follows_creator_profile_fk_idx').on(table.creatorProfileId),
}));

export const fansSubscriptions = pgTable('fans_subscriptions', {
  id: uuid('id').primaryKey().defaultRandom(),
  fanUserId: uuid('fan_user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  creatorProfileId: uuid('creator_profile_id').references(() => fansCreatorProfiles.id, { onDelete: 'cascade' }).notNull(),
  tierId: uuid('tier_id').references(() => fansTiers.id, { onDelete: 'set null' }),
  status: varchar('status', { length: 20 }).notNull().default('active'),
  priceAmount: integer('price_amount').notNull().default(0),
  currency: varchar('currency', { length: 10 }).notNull().default('CLP'),
  paymentLane: varchar('payment_lane', { length: 25 }).notNull().default('local_mock'),
  autoRenew: boolean('auto_renew').notNull().default(true),
  startedAt: timestamp('started_at').notNull().defaultNow(),
  expiresAt: timestamp('expires_at').notNull(),
  lastReminderSentAt: timestamp('last_reminder_sent_at'),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
}, (table) => ({
  uniqueSub: uniqueIndex('fans_subscriptions_unique_idx').on(table.fanUserId, table.creatorProfileId),
  creatorStatusIdx: index('fans_subscriptions_creator_status_idx').on(table.creatorProfileId, table.status),
  tierFkIdx: index('fans_subscriptions_tier_fk_idx').on(table.tierId).where(sql`${table.tierId} IS NOT NULL`),
}));

export const fansContentUnlocks = pgTable('fans_content_unlocks', {
  id: uuid('id').primaryKey().defaultRandom(),
  fanUserId: uuid('fan_user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  creatorProfileId: uuid('creator_profile_id').references(() => fansCreatorProfiles.id, { onDelete: 'cascade' }).notNull(),
  postId: uuid('post_id').references(() => fansPosts.id, { onDelete: 'cascade' }),
  vaultItemId: uuid('vault_item_id').references(() => fansVaultItems.id, { onDelete: 'set null' }),
  messageId: uuid('message_id'),
  priceAmount: integer('price_amount').notNull(),
  currency: varchar('currency', { length: 10 }).notNull().default('CLP'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (table) => ({
  fanPostIdx: index('fans_content_unlocks_fan_post_idx').on(table.fanUserId, table.postId),
  fanVaultIdx: index('fans_content_unlocks_fan_vault_idx').on(table.fanUserId, table.vaultItemId),
  creatorProfileFkIdx: index('fans_content_unlocks_creator_profile_fk_idx').on(table.creatorProfileId),
  postFkIdx: index('fans_content_unlocks_post_fk_idx').on(table.postId).where(sql`${table.postId} IS NOT NULL`),
  vaultItemFkIdx: index('fans_content_unlocks_vault_item_fk_idx').on(table.vaultItemId).where(sql`${table.vaultItemId} IS NOT NULL`),
}));

export const fansPostLikes = pgTable('fans_post_likes', {
  id: uuid('id').primaryKey().defaultRandom(),
  postId: uuid('post_id').references(() => fansPosts.id, { onDelete: 'cascade' }).notNull(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (table) => ({
  uniqueLike: uniqueIndex('fans_post_likes_unique_idx').on(table.postId, table.userId),
  userFkIdx: index('fans_post_likes_user_fk_idx').on(table.userId),
}));

export const fansPostComments = pgTable('fans_post_comments', {
  id: uuid('id').primaryKey().defaultRandom(),
  postId: uuid('post_id').references(() => fansPosts.id, { onDelete: 'cascade' }).notNull(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  parentCommentId: uuid('parent_comment_id'),
  body: text('body').notNull(),
  likesCount: integer('likes_count').notNull().default(0),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (table) => ({
  postIdx: index('fans_post_comments_post_idx').on(table.postId, table.createdAt),
  parentIdx: index('fans_post_comments_parent_idx').on(table.parentCommentId),
  userFkIdx: index('fans_post_comments_user_fk_idx').on(table.userId),
}));

export const fansCommentLikes = pgTable('fans_comment_likes', {
  id: uuid('id').primaryKey().defaultRandom(),
  commentId: uuid('comment_id').references(() => fansPostComments.id, { onDelete: 'cascade' }).notNull(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (table) => ({
  uniqueCommentLike: uniqueIndex('fans_comment_likes_unique_idx').on(table.commentId, table.userId),
  userFkIdx: index('fans_comment_likes_user_fk_idx').on(table.userId),
}));

export const fansStoryVotes = pgTable('fans_story_votes', {
  id: uuid('id').primaryKey().defaultRandom(),
  postId: uuid('post_id').references(() => fansPosts.id, { onDelete: 'cascade' }).notNull(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  optionKey: varchar('option_key', { length: 120 }).notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (table) => ({
  uniqueVote: uniqueIndex('fans_story_votes_unique_idx').on(table.postId, table.userId),
  userFkIdx: index('fans_story_votes_user_fk_idx').on(table.userId),
}));

export const fansTipMenuItems = pgTable('fans_tip_menu_items', {
  id: uuid('id').primaryKey().defaultRandom(),
  creatorProfileId: uuid('creator_profile_id').references(() => fansCreatorProfiles.id, { onDelete: 'cascade' }).notNull(),
  title: varchar('title', { length: 100 }).notNull(),
  description: varchar('description', { length: 240 }),
  priceAmount: integer('price_amount').notNull(),
  currency: varchar('currency', { length: 10 }).notNull().default('CLP'),
  isActive: boolean('is_active').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (table) => ({
  creatorProfileFkIdx: index('fans_tip_menu_items_creator_profile_fk_idx').on(table.creatorProfileId),
}));

export const fansCustomRequests = pgTable('fans_custom_requests', {
  id: uuid('id').primaryKey().defaultRandom(),
  creatorProfileId: uuid('creator_profile_id').references(() => fansCreatorProfiles.id, { onDelete: 'cascade' }).notNull(),
  fanUserId: uuid('fan_user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  prompt: text('prompt').notNull(),
  offeredAmount: integer('offered_amount').notNull(),
  currency: varchar('currency', { length: 10 }).notNull().default('CLP'),
  deliveryDays: integer('delivery_days').notNull().default(3),
  status: varchar('status', { length: 25 }).notNull().default('pending_quote'),
  deliveredVaultItemId: uuid('delivered_vault_item_id').references(() => fansVaultItems.id, { onDelete: 'set null' }),
  creatorNote: text('creator_note'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
}, (table) => ({
  creatorIdx: index('fans_custom_requests_creator_idx').on(table.creatorProfileId, table.status),
  deliveredVaultItemFkIdx: index('fans_custom_requests_delivered_vault_item_fk_idx').on(table.deliveredVaultItemId).where(sql`${table.deliveredVaultItemId} IS NOT NULL`),
  fanUserFkIdx: index('fans_custom_requests_fan_user_fk_idx').on(table.fanUserId),
}));

export const fansPromoLinks = pgTable('fans_promo_links', {
  id: uuid('id').primaryKey().defaultRandom(),
  creatorProfileId: uuid('creator_profile_id').references(() => fansCreatorProfiles.id, { onDelete: 'cascade' }).notNull(),
  code: varchar('code', { length: 64 }).notNull(),
  sourceLabel: varchar('source_label', { length: 80 }).notNull(),
  discountPct: integer('discount_pct').notNull().default(0),
  clicksCount: integer('clicks_count').notNull().default(0),
  conversionsCount: integer('conversions_count').notNull().default(0),
  maxRedemptions: integer('max_redemptions'),
  expiresAt: timestamp('expires_at'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (table) => ({
  codeUnique: uniqueIndex('fans_promo_links_code_idx').on(table.code),
  creatorProfileFkIdx: index('fans_promo_links_creator_profile_fk_idx').on(table.creatorProfileId),
}));

export const fansConversations = pgTable('fans_conversations', {
  id: uuid('id').primaryKey().defaultRandom(),
  creatorProfileId: uuid('creator_profile_id').references(() => fansCreatorProfiles.id, { onDelete: 'cascade' }).notNull(),
  fanUserId: uuid('fan_user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  lastMessagePreview: varchar('last_message_preview', { length: 240 }),
  lastMessageAt: timestamp('last_message_at').notNull().defaultNow(),
  creatorUnreadCount: integer('creator_unread_count').notNull().default(0),
  fanUnreadCount: integer('fan_unread_count').notNull().default(0),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (table) => ({
  uniquePair: uniqueIndex('fans_conversations_pair_idx').on(table.creatorProfileId, table.fanUserId),
  fanUserFkIdx: index('fans_conversations_fan_user_fk_idx').on(table.fanUserId),
}));

export const fansMessages = pgTable('fans_messages', {
  id: uuid('id').primaryKey().defaultRandom(),
  conversationId: uuid('conversation_id').references(() => fansConversations.id, { onDelete: 'cascade' }).notNull(),
  senderUserId: uuid('sender_user_id').references(() => users.id, { onDelete: 'set null' }),
  sentByUserId: uuid('sent_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  sentByName: varchar('sent_by_name', { length: 120 }),
  senderKind: varchar('sender_kind', { length: 20 }).notNull().default('fan'),
  body: text('body').notNull().default(''),
  vaultItemId: uuid('vault_item_id').references(() => fansVaultItems.id, { onDelete: 'set null' }),
  ppvPriceAmount: integer('ppv_price_amount').notNull().default(0),
  currency: varchar('currency', { length: 10 }).notNull().default('CLP'),
  unlockedAt: timestamp('unlocked_at'),
  tipAmount: integer('tip_amount').notNull().default(0),
  isAiGenerated: boolean('is_ai_generated').notNull().default(false),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (table) => ({
  convCreatedIdx: index('fans_messages_conv_created_idx').on(table.conversationId, table.createdAt),
  senderUserFkIdx: index('fans_messages_sender_user_fk_idx').on(table.senderUserId).where(sql`${table.senderUserId} IS NOT NULL`),
  sentByUserFkIdx: index('fans_messages_sent_by_user_fk_idx').on(table.sentByUserId).where(sql`${table.sentByUserId} IS NOT NULL`),
  vaultItemFkIdx: index('fans_messages_vault_item_fk_idx').on(table.vaultItemId).where(sql`${table.vaultItemId} IS NOT NULL`),
}));

/** Agencia como entidad propia: gestiona los perfiles cuyo operador es owner_user_id. */
export const fansAgencies = pgTable('fans_agencies', {
  id: uuid('id').primaryKey().defaultRandom(),
  ownerUserId: uuid('owner_user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  name: varchar('name', { length: 120 }).notNull(),
  logoUrl: varchar('logo_url', { length: 500 }),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
}, (table) => ({
  ownerIdx: uniqueIndex('fans_agencies_owner_idx').on(table.ownerUserId),
}));

/** Persona del equipo de una agencia (una vez); sus accesos por creador viven en fans_agency_memberships. */
export const fansAgencyTeam = pgTable('fans_agency_team', {
  id: uuid('id').primaryKey().defaultRandom(),
  agencyId: uuid('agency_id').references(() => fansAgencies.id, { onDelete: 'cascade' }).notNull(),
  memberUserId: uuid('member_user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  role: varchar('role', { length: 25 }).notNull().default('chatter'),
  splitPct: integer('split_pct').notNull().default(0),
  status: varchar('status', { length: 20 }).notNull().default('active'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
}, (table) => ({
  memberIdx: uniqueIndex('fans_agency_team_member_idx').on(table.agencyId, table.memberUserId),
  memberUserFkIdx: index('fans_agency_team_member_user_fk_idx').on(table.memberUserId),
}));

export const fansAgencyMemberships = pgTable('fans_agency_memberships', {
  id: uuid('id').primaryKey().defaultRandom(),
  creatorProfileId: uuid('creator_profile_id').references(() => fansCreatorProfiles.id, { onDelete: 'cascade' }).notNull(),
  memberUserId: uuid('member_user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  role: varchar('role', { length: 25 }).notNull().default('chatter'),
  splitPct: integer('split_pct').notNull().default(0),
  status: varchar('status', { length: 20 }).notNull().default('active'),
  /** Persona del equipo de la agencia a la que pertenece este acceso (null en accesos sueltos). */
  agencyTeamId: uuid('agency_team_id').references(() => fansAgencyTeam.id, { onDelete: 'cascade' }),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (table) => ({
  uniqueMember: uniqueIndex('fans_agency_memberships_unique_idx').on(table.creatorProfileId, table.memberUserId),
  memberUserFkIdx: index('fans_agency_memberships_member_user_fk_idx').on(table.memberUserId),
}));

export const fansLedgerEntries = pgTable('fans_ledger_entries', {
  id: uuid('id').primaryKey().defaultRandom(),
  transactionGroupId: uuid('transaction_group_id').notNull(),
  creatorProfileId: uuid('creator_profile_id').references(() => fansCreatorProfiles.id, { onDelete: 'set null' }),
  beneficiaryUserId: uuid('beneficiary_user_id').references(() => users.id, { onDelete: 'set null' }),
  payerUserId: uuid('payer_user_id').references(() => users.id, { onDelete: 'set null' }),
  attributedUserId: uuid('attributed_user_id').references(() => users.id, { onDelete: 'set null' }),
  entryType: varchar('entry_type', { length: 30 }).notNull(),
  recipientRole: varchar('recipient_role', { length: 25 }).notNull().default('creator'),
  grossAmount: integer('gross_amount').notNull(),
  gatewayFeeAmount: integer('gateway_fee_amount').notNull().default(0),
  simpleFeeAmount: integer('simple_fee_amount').notNull().default(0),
  netAmount: integer('net_amount').notNull(),
  currency: varchar('currency', { length: 10 }).notNull().default('CLP'),
  paymentLane: varchar('payment_lane', { length: 25 }).notNull().default('local_mock'),
  paymentMethod: varchar('payment_method', { length: 40 }).notNull().default('local_sim'),
  referenceId: varchar('reference_id', { length: 120 }),
  status: varchar('status', { length: 25 }).notNull().default('held'),
  availableAt: timestamp('available_at').notNull().defaultNow(),
  metadataJson: jsonb('metadata_json').$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (table) => ({
  creatorStatusIdx: index('fans_ledger_creator_status_idx').on(table.creatorProfileId, table.status, table.createdAt),
  txGroupIdx: index('fans_ledger_tx_group_idx').on(table.transactionGroupId),
  attributedUserFkIdx: index('fans_ledger_entries_attributed_user_fk_idx').on(table.attributedUserId).where(sql`${table.attributedUserId} IS NOT NULL`),
  beneficiaryUserFkIdx: index('fans_ledger_entries_beneficiary_user_fk_idx').on(table.beneficiaryUserId).where(sql`${table.beneficiaryUserId} IS NOT NULL`),
  payerUserFkIdx: index('fans_ledger_entries_payer_user_fk_idx').on(table.payerUserId).where(sql`${table.payerUserId} IS NOT NULL`),
}));

export const fansPayoutRequests = pgTable('fans_payout_requests', {
  id: uuid('id').primaryKey().defaultRandom(),
  creatorProfileId: uuid('creator_profile_id').references(() => fansCreatorProfiles.id, { onDelete: 'cascade' }).notNull(),
  requestedByUserId: uuid('requested_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  amount: integer('amount').notNull(),
  currency: varchar('currency', { length: 10 }).notNull().default('CLP'),
  destinationType: varchar('destination_type', { length: 30 }).notNull(),
  destinationLabel: varchar('destination_label', { length: 160 }).notNull(),
  status: varchar('status', { length: 25 }).notNull().default('completed_simulated'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (table) => ({
  creatorProfileFkIdx: index('fans_payout_requests_creator_profile_fk_idx').on(table.creatorProfileId),
  requestedByUserFkIdx: index('fans_payout_requests_requested_by_user_fk_idx').on(table.requestedByUserId).where(sql`${table.requestedByUserId} IS NOT NULL`),
}));

export const fansAbuseReports = pgTable('fans_abuse_reports', {
  id: uuid('id').primaryKey().defaultRandom(),
  reporterUserId: uuid('reporter_user_id').references(() => users.id, { onDelete: 'set null' }),
  targetProfileId: uuid('target_profile_id').references(() => fansCreatorProfiles.id, { onDelete: 'cascade' }).notNull(),
  targetPostId: uuid('target_post_id').references(() => fansPosts.id, { onDelete: 'set null' }),
  reason: varchar('reason', { length: 40 }).notNull(),
  details: text('details'),
  status: varchar('status', { length: 25 }).notNull().default('open'),
  resolutionNote: text('resolution_note'),
  resolvedByUserId: uuid('resolved_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  resolvedAt: timestamp('resolved_at'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (table) => ({
  statusIdx: index('fans_abuse_reports_status_idx').on(table.status, table.createdAt),
  reporterUserFkIdx: index('fans_abuse_reports_reporter_user_fk_idx').on(table.reporterUserId).where(sql`${table.reporterUserId} IS NOT NULL`),
  resolvedByUserFkIdx: index('fans_abuse_reports_resolved_by_user_fk_idx').on(table.resolvedByUserId).where(sql`${table.resolvedByUserId} IS NOT NULL`),
  targetPostFkIdx: index('fans_abuse_reports_target_post_fk_idx').on(table.targetPostId).where(sql`${table.targetPostId} IS NOT NULL`),
  targetProfileFkIdx: index('fans_abuse_reports_target_profile_fk_idx').on(table.targetProfileId),
}));

export const fansBookmarks = pgTable('fans_bookmarks', {
  id: uuid('id').primaryKey().defaultRandom(),
  fanUserId: uuid('fan_user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  postId: uuid('post_id').references(() => fansPosts.id, { onDelete: 'cascade' }).notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (table) => ({
  uniqueBookmark: uniqueIndex('fans_bookmarks_unique_idx').on(table.fanUserId, table.postId),
  userIdx: index('fans_bookmarks_user_idx').on(table.fanUserId, table.createdAt),
  postFkIdx: index('fans_bookmarks_post_fk_idx').on(table.postId),
}));

export const fansNotifications = pgTable('fans_notifications', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  actorHandle: varchar('actor_handle', { length: 64 }),
  kind: varchar('kind', { length: 40 }).notNull(),
  title: varchar('title', { length: 160 }).notNull(),
  body: text('body').notNull().default(''),
  href: varchar('href', { length: 300 }),
  isRead: boolean('is_read').notNull().default(false),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (table) => ({
  userIdx: index('fans_notifications_user_idx').on(table.userId, table.isRead, table.createdAt),
}));

export const fansLiveRooms = pgTable('fans_live_rooms', {
  id: uuid('id').primaryKey().defaultRandom(),
  title: varchar('title', { length: 160 }).notNull(),
  hostProfileId: uuid('host_profile_id').references(() => fansCreatorProfiles.id, { onDelete: 'cascade' }).notNull(),
  hostHandle: varchar('host_handle', { length: 64 }).notNull(),
  hostDisplayName: varchar('host_display_name', { length: 120 }).notNull(),
  hostAvatarUrl: varchar('host_avatar_url', { length: 500 }),
  hostUserId: uuid('host_user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  coHostProfileId: uuid('co_host_profile_id').references(() => fansCreatorProfiles.id, { onDelete: 'set null' }),
  coHostHandle: varchar('co_host_handle', { length: 64 }),
  coHostDisplayName: varchar('co_host_display_name', { length: 120 }),
  coHostUserId: uuid('co_host_user_id').references(() => users.id, { onDelete: 'set null' }),
  coHostSharePct: integer('co_host_share_pct').notNull().default(0),
  contentLane: varchar('content_lane', { length: 20 }).notNull().default('sfw'),
  isAiProfile: boolean('is_ai_profile').notNull().default(false),
  currency: varchar('currency', { length: 10 }).notNull().default('CLP'),
  goalTitle: varchar('goal_title', { length: 160 }).notNull().default('Meta comunitaria del stream'),
  goalTargetAmount: integer('goal_target_amount').notNull().default(50000),
  goalRaisedAmount: integer('goal_raised_amount').notNull().default(0),
  viewersCount: integer('viewers_count').notNull().default(1),
  status: varchar('status', { length: 20 }).notNull().default('live'),
  startedAt: timestamp('started_at').notNull().defaultNow(),
  endedAt: timestamp('ended_at'),
}, (table) => ({
  statusIdx: index('fans_live_rooms_status_idx').on(table.status, table.viewersCount),
  coHostProfileFkIdx: index('fans_live_rooms_co_host_profile_fk_idx').on(table.coHostProfileId).where(sql`${table.coHostProfileId} IS NOT NULL`),
  coHostUserFkIdx: index('fans_live_rooms_co_host_user_fk_idx').on(table.coHostUserId).where(sql`${table.coHostUserId} IS NOT NULL`),
  hostProfileFkIdx: index('fans_live_rooms_host_profile_fk_idx').on(table.hostProfileId),
  hostUserFkIdx: index('fans_live_rooms_host_user_fk_idx').on(table.hostUserId),
}));

export const fansLiveMessages = pgTable('fans_live_messages', {
  id: uuid('id').primaryKey().defaultRandom(),
  roomId: uuid('room_id').references(() => fansLiveRooms.id, { onDelete: 'cascade' }).notNull(),
  senderUserId: uuid('sender_user_id').references(() => users.id, { onDelete: 'set null' }),
  senderName: varchar('sender_name', { length: 120 }).notNull(),
  body: text('body').notNull(),
  tipAmount: integer('tip_amount').notNull().default(0),
  currency: varchar('currency', { length: 10 }).notNull().default('CLP'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (table) => ({
  roomIdx: index('fans_live_messages_room_idx').on(table.roomId, table.createdAt),
  senderUserFkIdx: index('fans_live_messages_sender_user_fk_idx').on(table.senderUserId).where(sql`${table.senderUserId} IS NOT NULL`),
}));

export const fansCheckoutOrders = pgTable('fans_checkout_orders', {
  id: uuid('id').primaryKey().defaultRandom(),
  payerUserId: uuid('payer_user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  creatorProfileId: uuid('creator_profile_id').references(() => fansCreatorProfiles.id, { onDelete: 'cascade' }),
  orderKind: varchar('order_kind', { length: 30 }).notNull(),
  provider: varchar('provider', { length: 30 }).notNull(),
  amount: integer('amount').notNull(),
  currency: varchar('currency', { length: 10 }).notNull().default('CLP'),
  status: varchar('status', { length: 25 }).notNull().default('pending'),
  providerPreferenceId: varchar('provider_preference_id', { length: 160 }),
  providerPaymentId: varchar('provider_payment_id', { length: 160 }),
  txHash: varchar('tx_hash', { length: 180 }),
  returnUrl: varchar('return_url', { length: 500 }),
  metadataJson: jsonb('metadata_json').$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
  proofStorageKey: varchar('proof_storage_key', { length: 300 }),
  proofMimeType: varchar('proof_mime_type', { length: 80 }),
  proofSubmittedAt: timestamp('proof_submitted_at'),
  reviewedByUserId: uuid('reviewed_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  reviewedAt: timestamp('reviewed_at'),
  rejectionReason: varchar('rejection_reason', { length: 300 }),
  paidAt: timestamp('paid_at'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
}, (table) => ({
  payerIdx: index('fans_checkout_orders_payer_idx').on(table.payerUserId, table.createdAt),
  creatorReviewIdx: index('fans_checkout_orders_creator_review_idx').on(table.creatorProfileId, table.status, table.proofSubmittedAt),
  txHashUniqueIdx: uniqueIndex('fans_checkout_orders_tx_hash_idx').on(table.txHash),
  reviewedByUserFkIdx: index('fans_checkout_orders_reviewed_by_user_fk_idx').on(table.reviewedByUserId).where(sql`${table.reviewedByUserId} IS NOT NULL`),
}));

export const fansCollections = pgTable('fans_collections', {
  id: uuid('id').primaryKey().defaultRandom(),
  creatorProfileId: uuid('creator_profile_id').references(() => fansCreatorProfiles.id, { onDelete: 'cascade' }).notNull(),
  title: varchar('title', { length: 120 }).notNull(),
  description: text('description').notNull().default(''),
  priceAmount: integer('price_amount').notNull(),
  currency: varchar('currency', { length: 10 }).notNull().default('CLP'),
  coverVaultItemId: uuid('cover_vault_item_id').references(() => fansVaultItems.id, { onDelete: 'set null' }),
  isActive: boolean('is_active').notNull().default(true),
  salesCount: integer('sales_count').notNull().default(0),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (table) => ({
  creatorIdx: index('fans_collections_creator_idx').on(table.creatorProfileId, table.isActive, table.createdAt),
  coverVaultItemFkIdx: index('fans_collections_cover_vault_item_fk_idx').on(table.coverVaultItemId).where(sql`${table.coverVaultItemId} IS NOT NULL`),
}));

export const fansCollectionItems = pgTable('fans_collection_items', {
  id: uuid('id').primaryKey().defaultRandom(),
  collectionId: uuid('collection_id').references(() => fansCollections.id, { onDelete: 'cascade' }).notNull(),
  vaultItemId: uuid('vault_item_id').references(() => fansVaultItems.id, { onDelete: 'cascade' }).notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
}, (table) => ({
  collectionVaultUniqueIdx: uniqueIndex('fans_collection_items_unique_idx').on(table.collectionId, table.vaultItemId),
  vaultItemFkIdx: index('fans_collection_items_vault_item_fk_idx').on(table.vaultItemId),
}));

export const fansVipPasses = pgTable('fans_vip_passes', {
  id: uuid('id').primaryKey().defaultRandom(),
  creatorProfileId: uuid('creator_profile_id').references(() => fansCreatorProfiles.id, { onDelete: 'cascade' }).notNull(),
  code: varchar('code', { length: 64 }).notNull(),
  label: varchar('label', { length: 80 }).notNull().default('Pase exclusivo gratis'),
  durationHours: integer('duration_hours').notNull().default(24),
  maxRedemptions: integer('max_redemptions').notNull().default(20),
  redemptionsCount: integer('redemptions_count').notNull().default(0),
  expiresAt: timestamp('expires_at'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (table) => ({
  codeUniqueIdx: uniqueIndex('fans_vip_passes_code_idx').on(table.code),
  creatorIdx: index('fans_vip_passes_creator_idx').on(table.creatorProfileId, table.isActive, table.createdAt),
}));

/** Un canje por persona y pase: al vencer no se puede volver a usar el mismo código. */
export const fansVipPassRedemptions = pgTable('fans_vip_pass_redemptions', {
  id: uuid('id').primaryKey().defaultRandom(),
  passId: uuid('pass_id').references(() => fansVipPasses.id, { onDelete: 'cascade' }).notNull(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (table) => ({
  passUserUniqueIdx: uniqueIndex('fans_vip_pass_redemptions_pass_user_idx').on(table.passId, table.userId),
  userFkIdx: index('fans_vip_pass_redemptions_user_fk_idx').on(table.userId),
}));

export const fansCreatorQuickReplies = pgTable('fans_creator_quick_replies', {
  id: uuid('id').primaryKey().defaultRandom(),
  creatorProfileId: uuid('creator_profile_id').references(() => fansCreatorProfiles.id, { onDelete: 'cascade' }).notNull(),
  title: varchar('title', { length: 60 }).notNull(),
  body: text('body').notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (table) => ({
  creatorIdx: index('fans_creator_quick_replies_creator_idx').on(table.creatorProfileId, table.sortOrder),
}));

export const fansFanNotes = pgTable('fans_fan_notes', {
  id: uuid('id').primaryKey().defaultRandom(),
  creatorProfileId: uuid('creator_profile_id').references(() => fansCreatorProfiles.id, { onDelete: 'cascade' }).notNull(),
  fanUserId: uuid('fan_user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  note: text('note').notNull().default(''),
  tagsJson: jsonb('tags_json').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
}, (table) => ({
  creatorFanUniqueIdx: uniqueIndex('fans_fan_notes_unique_idx').on(table.creatorProfileId, table.fanUserId),
  fanUserFkIdx: index('fans_fan_notes_fan_user_fk_idx').on(table.fanUserId),
}));

export const fansSaasPlanConfigs = pgTable('fans_saas_plan_configs', {
  id: varchar('id', { length: 30 }).primaryKey(),
  name: varchar('name', { length: 80 }).notNull(),
  priceMonthlyUsd: integer('price_monthly_usd').notNull(),
  storageQuotaGb: integer('storage_quota_gb').notNull(),
  maxFileSizeMb: integer('max_file_size_mb').notNull(),
  maxProfiles: integer('max_profiles').notNull(),
  maxCollabsPerPost: integer('max_collabs_per_post').notNull(),
  maxAgencyMembers: integer('max_agency_members').notNull(),
  trialDays: integer('trial_days').notNull().default(14),
  graceDays: integer('grace_days').notNull().default(5),
  customDomainAllowed: boolean('custom_domain_allowed').notNull().default(false),
  coStreamingAllowed: boolean('co_streaming_allowed').notNull().default(false),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const fansStudioAuditLogs = pgTable('fans_studio_audit_logs', {
  id: uuid('id').primaryKey().defaultRandom(),
  creatorProfileId: uuid('creator_profile_id').references(() => fansCreatorProfiles.id, { onDelete: 'cascade' }).notNull(),
  actorUserId: uuid('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
  actorName: varchar('actor_name', { length: 120 }).notNull(),
  actorRole: varchar('actor_role', { length: 25 }).notNull(),
  action: varchar('action', { length: 60 }).notNull(),
  summary: varchar('summary', { length: 240 }).notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (table) => ({
  creatorCreatedIdx: index('fans_studio_audit_logs_creator_idx').on(table.creatorProfileId, table.createdAt),
  actorUserFkIdx: index('fans_studio_audit_logs_actor_user_fk_idx').on(table.actorUserId).where(sql`${table.actorUserId} IS NOT NULL`),
}));

export const fansUserSettings = pgTable('fans_user_settings', {
  userId: uuid('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  showAdultContent: boolean('show_adult_content').notNull().default(true),
  showInRankings: boolean('show_in_rankings').notNull().default(true),
  notifyMessages: boolean('notify_messages').notNull().default(true),
  notifyOrders: boolean('notify_orders').notNull().default(true),
  notifyBilling: boolean('notify_billing').notNull().default(true),
  notifyCreators: boolean('notify_creators').notNull().default(true),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const fansUserBlocks = pgTable('fans_user_blocks', {
  id: uuid('id').primaryKey().defaultRandom(),
  blockerUserId: uuid('blocker_user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  blockedProfileId: uuid('blocked_profile_id').references(() => fansCreatorProfiles.id, { onDelete: 'cascade' }).notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (table) => ({
  pairIdx: uniqueIndex('fans_user_blocks_pair_idx').on(table.blockerUserId, table.blockedProfileId),
  blockedProfileFkIdx: index('fans_user_blocks_blocked_profile_fk_idx').on(table.blockedProfileId),
}));
