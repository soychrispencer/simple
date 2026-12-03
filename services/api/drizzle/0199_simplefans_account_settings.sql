ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "session_valid_after" timestamp;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "fans_user_settings" (
  "user_id" uuid PRIMARY KEY REFERENCES "users"("id") ON DELETE cascade,
  "show_adult_content" boolean DEFAULT true NOT NULL,
  "show_in_rankings" boolean DEFAULT true NOT NULL,
  "notify_messages" boolean DEFAULT true NOT NULL,
  "notify_orders" boolean DEFAULT true NOT NULL,
  "notify_billing" boolean DEFAULT true NOT NULL,
  "notify_creators" boolean DEFAULT true NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "fans_user_blocks" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "blocker_user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "blocked_profile_id" uuid NOT NULL REFERENCES "fans_creator_profiles"("id") ON DELETE cascade,
  "created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "fans_user_blocks_pair_idx" ON "fans_user_blocks" ("blocker_user_id", "blocked_profile_id");
