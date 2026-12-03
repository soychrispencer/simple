-- SimpleFans isolated schema (local-first creator network, AI profiles, collabs, ledger & moderation)

CREATE TABLE IF NOT EXISTS fans_creator_profiles (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    account_id uuid REFERENCES accounts(id) ON DELETE SET NULL,
    handle varchar(64) NOT NULL,
    display_name varchar(120) NOT NULL,
    headline varchar(180),
    bio text,
    category varchar(60) NOT NULL DEFAULT 'lifestyle',
    country_code varchar(3) NOT NULL DEFAULT 'CL',
    currency varchar(10) NOT NULL DEFAULT 'CLP',
    language varchar(10) NOT NULL DEFAULT 'es',
    avatar_url varchar(500),
    cover_url varchar(500),
    creator_kind varchar(30) NOT NULL DEFAULT 'human_verified',
    operator_user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    twin_real_person_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
    content_lane varchar(20) NOT NULL DEFAULT 'sfw',
    verification_status varchar(25) NOT NULL DEFAULT 'pending',
    ai_assistant_enabled boolean NOT NULL DEFAULT false,
    ai_disclosure_text varchar(240),
    saas_plan varchar(20) NOT NULL DEFAULT 'free',
    saas_status varchar(20) NOT NULL DEFAULT 'active',
    saas_expires_at timestamp,
    storage_quota_bytes bigint NOT NULL DEFAULT 2147483648,
    vault_used_bytes bigint NOT NULL DEFAULT 0,
    extra_streaming_minutes integer NOT NULL DEFAULT 0,
    extra_broadcast_credits integer NOT NULL DEFAULT 0,
    custom_domain varchar(255),
    allows_collabs boolean NOT NULL DEFAULT true,
    tip_menu_enabled boolean NOT NULL DEFAULT true,
    custom_requests_enabled boolean NOT NULL DEFAULT true,
    is_published boolean NOT NULL DEFAULT true,
    escrow_hold_days integer NOT NULL DEFAULT 7,
    followers_count integer NOT NULL DEFAULT 0,
    subscribers_count integer NOT NULL DEFAULT 0,
    created_at timestamp NOT NULL DEFAULT now(),
    updated_at timestamp NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS fans_creator_profiles_handle_idx ON fans_creator_profiles(handle);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fans_creator_profiles_user_idx ON fans_creator_profiles(user_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fans_creator_profiles_operator_idx ON fans_creator_profiles(operator_user_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fans_creator_profiles_kind_lane_idx ON fans_creator_profiles(creator_kind, content_lane, verification_status);
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS fans_creator_verifications (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    profile_id uuid NOT NULL REFERENCES fans_creator_profiles(id) ON DELETE CASCADE,
    applicant_user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind varchar(30) NOT NULL,
    full_legal_name varchar(180) NOT NULL,
    birth_date varchar(20) NOT NULL,
    document_country varchar(3) NOT NULL DEFAULT 'CL',
    document_last4 varchar(12),
    document_hash varchar(128),
    liveness_selfie_confirmed boolean NOT NULL DEFAULT false,
    likeness_contract_accepted boolean NOT NULL DEFAULT false,
    twin_real_person_email varchar(255),
    evidence_notes text,
    status varchar(20) NOT NULL DEFAULT 'pending',
    reviewed_by_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
    reviewed_at timestamp,
    rejection_reason text,
    created_at timestamp NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fans_creator_verifications_profile_idx ON fans_creator_verifications(profile_id, status);
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS fans_tiers (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    creator_profile_id uuid NOT NULL REFERENCES fans_creator_profiles(id) ON DELETE CASCADE,
    name varchar(80) NOT NULL,
    description text,
    price_amount integer NOT NULL,
    currency varchar(10) NOT NULL DEFAULT 'CLP',
    billing_period_days integer NOT NULL DEFAULT 30,
    trial_days integer NOT NULL DEFAULT 0,
    badge_color varchar(20) NOT NULL DEFAULT '#0284C7',
    perks_json jsonb NOT NULL DEFAULT '[]'::jsonb,
    is_active boolean NOT NULL DEFAULT true,
    sort_order integer NOT NULL DEFAULT 0,
    created_at timestamp NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fans_tiers_creator_idx ON fans_tiers(creator_profile_id, is_active);
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS fans_vault_items (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    creator_profile_id uuid NOT NULL REFERENCES fans_creator_profiles(id) ON DELETE CASCADE,
    uploaded_by_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
    folder_name varchar(80) NOT NULL DEFAULT 'General',
    title varchar(160) NOT NULL,
    media_type varchar(20) NOT NULL,
    storage_key varchar(500) NOT NULL,
    preview_key varchar(500),
    mime_type varchar(100) NOT NULL,
    size_bytes bigint NOT NULL DEFAULT 0,
    duration_seconds integer,
    width integer,
    height integer,
    created_at timestamp NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fans_vault_items_creator_idx ON fans_vault_items(creator_profile_id, folder_name, created_at);
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS fans_posts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    creator_profile_id uuid NOT NULL REFERENCES fans_creator_profiles(id) ON DELETE CASCADE,
    author_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
    post_type varchar(20) NOT NULL DEFAULT 'feed',
    caption text NOT NULL DEFAULT '',
    tags_json jsonb NOT NULL DEFAULT '[]'::jsonb,
    visibility varchar(25) NOT NULL DEFAULT 'public_sfw',
    min_tier_id uuid REFERENCES fans_tiers(id) ON DELETE SET NULL,
    ppv_price_amount integer NOT NULL DEFAULT 0,
    currency varchar(10) NOT NULL DEFAULT 'CLP',
    content_lane varchar(20) NOT NULL DEFAULT 'sfw',
    moderation_status varchar(25) NOT NULL DEFAULT 'published',
    moderation_reason text,
    is_pinned boolean NOT NULL DEFAULT false,
    expires_at timestamp,
    interactive_json jsonb,
    likes_count integer NOT NULL DEFAULT 0,
    comments_count integer NOT NULL DEFAULT 0,
    unlocks_count integer NOT NULL DEFAULT 0,
    created_at timestamp NOT NULL DEFAULT now(),
    updated_at timestamp NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fans_posts_feed_idx ON fans_posts(moderation_status, visibility, created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fans_posts_creator_idx ON fans_posts(creator_profile_id, created_at);
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS fans_post_media (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    post_id uuid NOT NULL REFERENCES fans_posts(id) ON DELETE CASCADE,
    vault_item_id uuid NOT NULL REFERENCES fans_vault_items(id) ON DELETE CASCADE,
    sort_order integer NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fans_post_media_post_idx ON fans_post_media(post_id, sort_order);
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS fans_post_collaborators (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    post_id uuid NOT NULL REFERENCES fans_posts(id) ON DELETE CASCADE,
    creator_profile_id uuid NOT NULL REFERENCES fans_creator_profiles(id) ON DELETE CASCADE,
    collaborator_profile_id uuid NOT NULL REFERENCES fans_creator_profiles(id) ON DELETE CASCADE,
    role_label varchar(80) NOT NULL DEFAULT 'Co-creador',
    revenue_share_pct integer NOT NULL DEFAULT 50,
    consent_status varchar(20) NOT NULL DEFAULT 'pending',
    consented_at timestamp,
    created_at timestamp NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS fans_post_collaborators_unique_idx ON fans_post_collaborators(post_id, collaborator_profile_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fans_post_collaborators_inbox_idx ON fans_post_collaborators(collaborator_profile_id, consent_status);
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS fans_follows (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    fan_user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    creator_profile_id uuid NOT NULL REFERENCES fans_creator_profiles(id) ON DELETE CASCADE,
    promo_code varchar(64),
    created_at timestamp NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS fans_follows_unique_idx ON fans_follows(fan_user_id, creator_profile_id);
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS fans_subscriptions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    fan_user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    creator_profile_id uuid NOT NULL REFERENCES fans_creator_profiles(id) ON DELETE CASCADE,
    tier_id uuid REFERENCES fans_tiers(id) ON DELETE SET NULL,
    status varchar(20) NOT NULL DEFAULT 'active',
    price_amount integer NOT NULL DEFAULT 0,
    currency varchar(10) NOT NULL DEFAULT 'CLP',
    payment_lane varchar(25) NOT NULL DEFAULT 'local_mock',
    auto_renew boolean NOT NULL DEFAULT true,
    started_at timestamp NOT NULL DEFAULT now(),
    expires_at timestamp NOT NULL,
    updated_at timestamp NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS fans_subscriptions_unique_idx ON fans_subscriptions(fan_user_id, creator_profile_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fans_subscriptions_creator_status_idx ON fans_subscriptions(creator_profile_id, status);
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS fans_content_unlocks (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    fan_user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    creator_profile_id uuid NOT NULL REFERENCES fans_creator_profiles(id) ON DELETE CASCADE,
    post_id uuid REFERENCES fans_posts(id) ON DELETE CASCADE,
    vault_item_id uuid REFERENCES fans_vault_items(id) ON DELETE SET NULL,
    message_id uuid,
    price_amount integer NOT NULL,
    currency varchar(10) NOT NULL DEFAULT 'CLP',
    created_at timestamp NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fans_content_unlocks_fan_post_idx ON fans_content_unlocks(fan_user_id, post_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fans_content_unlocks_fan_vault_idx ON fans_content_unlocks(fan_user_id, vault_item_id);
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS fans_post_likes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    post_id uuid NOT NULL REFERENCES fans_posts(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at timestamp NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS fans_post_likes_unique_idx ON fans_post_likes(post_id, user_id);
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS fans_post_comments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    post_id uuid NOT NULL REFERENCES fans_posts(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    body text NOT NULL,
    created_at timestamp NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fans_post_comments_post_idx ON fans_post_comments(post_id, created_at);
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS fans_story_votes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    post_id uuid NOT NULL REFERENCES fans_posts(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    option_key varchar(120) NOT NULL,
    created_at timestamp NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS fans_story_votes_unique_idx ON fans_story_votes(post_id, user_id);
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS fans_tip_menu_items (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    creator_profile_id uuid NOT NULL REFERENCES fans_creator_profiles(id) ON DELETE CASCADE,
    title varchar(100) NOT NULL,
    description varchar(240),
    price_amount integer NOT NULL,
    currency varchar(10) NOT NULL DEFAULT 'CLP',
    is_active boolean NOT NULL DEFAULT true,
    sort_order integer NOT NULL DEFAULT 0,
    created_at timestamp NOT NULL DEFAULT now()
);
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS fans_custom_requests (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    creator_profile_id uuid NOT NULL REFERENCES fans_creator_profiles(id) ON DELETE CASCADE,
    fan_user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    prompt text NOT NULL,
    offered_amount integer NOT NULL,
    currency varchar(10) NOT NULL DEFAULT 'CLP',
    delivery_days integer NOT NULL DEFAULT 3,
    status varchar(25) NOT NULL DEFAULT 'pending_quote',
    delivered_vault_item_id uuid REFERENCES fans_vault_items(id) ON DELETE SET NULL,
    creator_note text,
    created_at timestamp NOT NULL DEFAULT now(),
    updated_at timestamp NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fans_custom_requests_creator_idx ON fans_custom_requests(creator_profile_id, status);
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS fans_promo_links (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    creator_profile_id uuid NOT NULL REFERENCES fans_creator_profiles(id) ON DELETE CASCADE,
    code varchar(64) NOT NULL,
    source_label varchar(80) NOT NULL,
    discount_pct integer NOT NULL DEFAULT 0,
    clicks_count integer NOT NULL DEFAULT 0,
    conversions_count integer NOT NULL DEFAULT 0,
    created_at timestamp NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS fans_promo_links_code_idx ON fans_promo_links(code);
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS fans_conversations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    creator_profile_id uuid NOT NULL REFERENCES fans_creator_profiles(id) ON DELETE CASCADE,
    fan_user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    last_message_preview varchar(240),
    last_message_at timestamp NOT NULL DEFAULT now(),
    creator_unread_count integer NOT NULL DEFAULT 0,
    fan_unread_count integer NOT NULL DEFAULT 0,
    created_at timestamp NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS fans_conversations_pair_idx ON fans_conversations(creator_profile_id, fan_user_id);
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS fans_messages (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id uuid NOT NULL REFERENCES fans_conversations(id) ON DELETE CASCADE,
    sender_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
    sender_kind varchar(20) NOT NULL DEFAULT 'fan',
    body text NOT NULL DEFAULT '',
    vault_item_id uuid REFERENCES fans_vault_items(id) ON DELETE SET NULL,
    ppv_price_amount integer NOT NULL DEFAULT 0,
    currency varchar(10) NOT NULL DEFAULT 'CLP',
    unlocked_at timestamp,
    tip_amount integer NOT NULL DEFAULT 0,
    is_ai_generated boolean NOT NULL DEFAULT false,
    created_at timestamp NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fans_messages_conv_created_idx ON fans_messages(conversation_id, created_at);
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS fans_agency_memberships (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    creator_profile_id uuid NOT NULL REFERENCES fans_creator_profiles(id) ON DELETE CASCADE,
    member_user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role varchar(25) NOT NULL DEFAULT 'chatter',
    split_pct integer NOT NULL DEFAULT 0,
    status varchar(20) NOT NULL DEFAULT 'active',
    created_at timestamp NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS fans_agency_memberships_unique_idx ON fans_agency_memberships(creator_profile_id, member_user_id);
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS fans_ledger_entries (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    transaction_group_id uuid NOT NULL,
    creator_profile_id uuid REFERENCES fans_creator_profiles(id) ON DELETE SET NULL,
    beneficiary_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
    payer_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
    entry_type varchar(30) NOT NULL,
    recipient_role varchar(25) NOT NULL DEFAULT 'creator',
    gross_amount integer NOT NULL,
    gateway_fee_amount integer NOT NULL DEFAULT 0,
    simple_fee_amount integer NOT NULL DEFAULT 0,
    net_amount integer NOT NULL,
    currency varchar(10) NOT NULL DEFAULT 'CLP',
    payment_lane varchar(25) NOT NULL DEFAULT 'local_mock',
    payment_method varchar(40) NOT NULL DEFAULT 'local_sim',
    reference_id varchar(120),
    status varchar(25) NOT NULL DEFAULT 'held',
    available_at timestamp NOT NULL DEFAULT now(),
    metadata_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamp NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fans_ledger_creator_status_idx ON fans_ledger_entries(creator_profile_id, status, created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fans_ledger_tx_group_idx ON fans_ledger_entries(transaction_group_id);
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS fans_payout_requests (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    creator_profile_id uuid NOT NULL REFERENCES fans_creator_profiles(id) ON DELETE CASCADE,
    requested_by_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
    amount integer NOT NULL,
    currency varchar(10) NOT NULL DEFAULT 'CLP',
    destination_type varchar(30) NOT NULL,
    destination_label varchar(160) NOT NULL,
    status varchar(25) NOT NULL DEFAULT 'completed_simulated',
    created_at timestamp NOT NULL DEFAULT now()
);
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS fans_abuse_reports (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    reporter_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
    target_profile_id uuid NOT NULL REFERENCES fans_creator_profiles(id) ON DELETE CASCADE,
    target_post_id uuid REFERENCES fans_posts(id) ON DELETE SET NULL,
    reason varchar(40) NOT NULL,
    details text,
    status varchar(25) NOT NULL DEFAULT 'open',
    resolution_note text,
    resolved_by_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
    resolved_at timestamp,
    created_at timestamp NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fans_abuse_reports_status_idx ON fans_abuse_reports(status, created_at);
