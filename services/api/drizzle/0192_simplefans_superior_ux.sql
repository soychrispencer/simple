ALTER TABLE fans_creator_profiles
    ADD COLUMN IF NOT EXISTS agenda_slug varchar(255);
-->statement-breakpoint
ALTER TABLE fans_posts
    ADD COLUMN IF NOT EXISTS free_preview_count integer NOT NULL DEFAULT 0;
-->statement-breakpoint
ALTER TABLE fans_promo_links
    ADD COLUMN IF NOT EXISTS max_redemptions integer,
    ADD COLUMN IF NOT EXISTS expires_at timestamp;
-->statement-breakpoint
CREATE TABLE IF NOT EXISTS fans_collections (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    creator_profile_id uuid NOT NULL REFERENCES fans_creator_profiles(id) ON DELETE CASCADE,
    title varchar(120) NOT NULL,
    description text NOT NULL DEFAULT '',
    price_amount integer NOT NULL,
    currency varchar(10) NOT NULL DEFAULT 'CLP',
    cover_vault_item_id uuid REFERENCES fans_vault_items(id) ON DELETE SET NULL,
    is_active boolean NOT NULL DEFAULT true,
    sales_count integer NOT NULL DEFAULT 0,
    created_at timestamp NOT NULL DEFAULT now()
);
-->statement-breakpoint
CREATE INDEX IF NOT EXISTS fans_collections_creator_idx ON fans_collections(creator_profile_id, is_active, created_at);
-->statement-breakpoint
CREATE TABLE IF NOT EXISTS fans_collection_items (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    collection_id uuid NOT NULL REFERENCES fans_collections(id) ON DELETE CASCADE,
    vault_item_id uuid NOT NULL REFERENCES fans_vault_items(id) ON DELETE CASCADE,
    sort_order integer NOT NULL DEFAULT 0
);
-->statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS fans_collection_items_unique_idx ON fans_collection_items(collection_id, vault_item_id);
-->statement-breakpoint
CREATE TABLE IF NOT EXISTS fans_vip_passes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    creator_profile_id uuid NOT NULL REFERENCES fans_creator_profiles(id) ON DELETE CASCADE,
    code varchar(64) NOT NULL,
    label varchar(80) NOT NULL DEFAULT 'Pase VIP gratis',
    duration_hours integer NOT NULL DEFAULT 24,
    max_redemptions integer NOT NULL DEFAULT 20,
    redemptions_count integer NOT NULL DEFAULT 0,
    expires_at timestamp,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamp NOT NULL DEFAULT now()
);
-->statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS fans_vip_passes_code_idx ON fans_vip_passes(code);
-->statement-breakpoint
CREATE INDEX IF NOT EXISTS fans_vip_passes_creator_idx ON fans_vip_passes(creator_profile_id, is_active, created_at);
-->statement-breakpoint
CREATE TABLE IF NOT EXISTS fans_creator_quick_replies (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    creator_profile_id uuid NOT NULL REFERENCES fans_creator_profiles(id) ON DELETE CASCADE,
    title varchar(60) NOT NULL,
    body text NOT NULL,
    sort_order integer NOT NULL DEFAULT 0,
    created_at timestamp NOT NULL DEFAULT now()
);
-->statement-breakpoint
CREATE INDEX IF NOT EXISTS fans_creator_quick_replies_creator_idx ON fans_creator_quick_replies(creator_profile_id, sort_order);
-->statement-breakpoint
CREATE TABLE IF NOT EXISTS fans_fan_notes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    creator_profile_id uuid NOT NULL REFERENCES fans_creator_profiles(id) ON DELETE CASCADE,
    fan_user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    note text NOT NULL DEFAULT '',
    tags_json jsonb NOT NULL DEFAULT '[]'::jsonb,
    updated_at timestamp NOT NULL DEFAULT now()
);
-->statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS fans_fan_notes_unique_idx ON fans_fan_notes(creator_profile_id, fan_user_id);
