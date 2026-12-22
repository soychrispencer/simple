-- Publicidad en Instagram y Facebook gestionada por Simple (cuenta publicitaria propia).
CREATE TABLE IF NOT EXISTS "meta_ad_campaigns" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "account_id" uuid REFERENCES "accounts"("id") ON DELETE SET NULL,
  "user_id" uuid NOT NULL REFERENCES "users"("id"),
  "vertical" varchar(20) NOT NULL,
  "target_type" varchar(30) NOT NULL,
  "target_id" varchar(64) NOT NULL,
  "target_label" varchar(160) NOT NULL,
  "destination_url" text NOT NULL,
  "headline" varchar(80) NOT NULL,
  "primary_text" varchar(600) NOT NULL,
  "image_url" text,
  "call_to_action" varchar(30) NOT NULL DEFAULT 'BOOK_NOW',
  "geo" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "daily_budget_clp" integer NOT NULL,
  "duration_days" integer NOT NULL,
  "budget_clp" integer NOT NULL,
  "fee_clp" integer NOT NULL,
  "charge_clp" integer NOT NULL,
  "status" varchar(20) NOT NULL DEFAULT 'draft',
  "payment_status" varchar(20) NOT NULL DEFAULT 'unpaid',
  "payment_order_id" varchar(80),
  "paid_at" timestamp,
  "start_at" timestamp,
  "end_at" timestamp,
  "meta_campaign_id" varchar(40),
  "meta_ad_set_id" varchar(40),
  "meta_creative_id" varchar(40),
  "meta_ad_id" varchar(40),
  "meta_review_status" varchar(40),
  "last_error" text,
  "spend_clp" integer NOT NULL DEFAULT 0,
  "impressions" integer NOT NULL DEFAULT 0,
  "clicks" integer NOT NULL DEFAULT 0,
  "last_synced_at" timestamp,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "meta_ad_campaigns_account_idx" ON "meta_ad_campaigns" ("account_id", "vertical");
CREATE INDEX IF NOT EXISTS "meta_ad_campaigns_status_idx" ON "meta_ad_campaigns" ("status");

-- Reservas que llegaron desde un anuncio (atribución interna; no se envía a terceros).
ALTER TABLE "agenda_appointments"
  ADD COLUMN IF NOT EXISTS "meta_ad_campaign_id" uuid;
CREATE INDEX IF NOT EXISTS "agenda_appointments_meta_ad_campaign_idx" ON "agenda_appointments" ("meta_ad_campaign_id");
