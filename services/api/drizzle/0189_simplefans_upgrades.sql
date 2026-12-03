-- SimpleFans upgrade migration: bookmarks, notifications, live DB persistence, scheduled posts, crowdfunding goals, and Link-in-Bio/custom domain theme

ALTER TABLE fans_creator_profiles
    ADD COLUMN IF NOT EXISTS custom_domain_verified boolean NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS link_in_bio_theme jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE fans_posts
    ADD COLUMN IF NOT EXISTS scheduled_for timestamp,
    ADD COLUMN IF NOT EXISTS goal_title varchar(160),
    ADD COLUMN IF NOT EXISTS goal_target_amount integer NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS goal_raised_amount integer NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS fans_posts_scheduled_idx
    ON fans_posts (scheduled_for);

CREATE TABLE IF NOT EXISTS fans_bookmarks (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    fan_user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    post_id uuid NOT NULL REFERENCES fans_posts(id) ON DELETE CASCADE,
    created_at timestamp NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS fans_bookmarks_unique_idx
    ON fans_bookmarks (fan_user_id, post_id);

CREATE INDEX IF NOT EXISTS fans_bookmarks_user_idx
    ON fans_bookmarks (fan_user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS fans_notifications (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    actor_handle varchar(64),
    kind varchar(40) NOT NULL,
    title varchar(160) NOT NULL,
    body text NOT NULL DEFAULT '',
    href varchar(300),
    is_read boolean NOT NULL DEFAULT false,
    created_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS fans_notifications_user_idx
    ON fans_notifications (user_id, is_read, created_at DESC);

CREATE TABLE IF NOT EXISTS fans_live_rooms (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    title varchar(160) NOT NULL,
    host_profile_id uuid NOT NULL REFERENCES fans_creator_profiles(id) ON DELETE CASCADE,
    host_handle varchar(64) NOT NULL,
    host_display_name varchar(120) NOT NULL,
    host_avatar_url varchar(500),
    host_user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    co_host_profile_id uuid REFERENCES fans_creator_profiles(id) ON DELETE SET NULL,
    co_host_handle varchar(64),
    co_host_display_name varchar(120),
    co_host_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
    co_host_share_pct integer NOT NULL DEFAULT 0,
    content_lane varchar(20) NOT NULL DEFAULT 'sfw',
    is_ai_profile boolean NOT NULL DEFAULT false,
    currency varchar(10) NOT NULL DEFAULT 'CLP',
    goal_title varchar(160) NOT NULL DEFAULT 'Meta comunitaria del stream',
    goal_target_amount integer NOT NULL DEFAULT 50000,
    goal_raised_amount integer NOT NULL DEFAULT 0,
    viewers_count integer NOT NULL DEFAULT 1,
    status varchar(20) NOT NULL DEFAULT 'live',
    started_at timestamp NOT NULL DEFAULT now(),
    ended_at timestamp
);

CREATE INDEX IF NOT EXISTS fans_live_rooms_status_idx
    ON fans_live_rooms (status, viewers_count DESC);

CREATE TABLE IF NOT EXISTS fans_live_messages (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id uuid NOT NULL REFERENCES fans_live_rooms(id) ON DELETE CASCADE,
    sender_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
    sender_name varchar(120) NOT NULL,
    body text NOT NULL,
    tip_amount integer NOT NULL DEFAULT 0,
    currency varchar(10) NOT NULL DEFAULT 'CLP',
    created_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS fans_live_messages_room_idx
    ON fans_live_messages (room_id, created_at);
