ALTER TABLE "meta_ad_campaigns" ADD COLUMN IF NOT EXISTS "channels" jsonb NOT NULL DEFAULT '["meta"]'::jsonb;
--> statement-breakpoint
ALTER TABLE "meta_ad_campaigns" ADD COLUMN IF NOT EXISTS "channel_stats" jsonb NOT NULL DEFAULT '{}'::jsonb;
--> statement-breakpoint
ALTER TABLE "meta_ad_campaigns" ADD COLUMN IF NOT EXISTS "google_assets" jsonb;
--> statement-breakpoint
ALTER TABLE "meta_ad_campaigns" ADD COLUMN IF NOT EXISTS "google_customer_id" varchar(20);
--> statement-breakpoint
ALTER TABLE "meta_ad_campaigns" ADD COLUMN IF NOT EXISTS "google_campaign_id" varchar(30);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "google_ads_accounts" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "vertical" varchar(20) NOT NULL,
    "target_id" varchar(64) NOT NULL,
    "customer_id" varchar(20) NOT NULL,
    "linked_by" uuid REFERENCES "users"("id") ON DELETE SET NULL,
    "created_at" timestamp NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "google_ads_accounts_target_idx" ON "google_ads_accounts" ("vertical", "target_id");
