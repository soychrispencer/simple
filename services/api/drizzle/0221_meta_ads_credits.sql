-- Publicidad en Meta: saldo a favor (presupuesto no gastado o anuncio rechazado),
-- servicio promocionado, oferta con cupón y control de correos enviados.
CREATE TABLE IF NOT EXISTS "meta_ad_credits" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "users"("id"),
  "campaign_id" uuid REFERENCES "meta_ad_campaigns"("id") ON DELETE SET NULL,
  "amount_clp" integer NOT NULL,
  "reason" varchar(20) NOT NULL,
  "note" varchar(200),
  "created_at" timestamp DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "meta_ad_credits_user_idx" ON "meta_ad_credits" ("user_id");
CREATE UNIQUE INDEX IF NOT EXISTS "meta_ad_credits_campaign_reason_idx" ON "meta_ad_credits" ("campaign_id", "reason") WHERE "campaign_id" IS NOT NULL;

ALTER TABLE "meta_ad_campaigns"
  ADD COLUMN IF NOT EXISTS "fee_percent" integer,
  ADD COLUMN IF NOT EXISTS "credit_applied_clp" integer DEFAULT 0 NOT NULL,
  ADD COLUMN IF NOT EXISTS "service_id" uuid,
  ADD COLUMN IF NOT EXISTS "offer_percent" integer,
  ADD COLUMN IF NOT EXISTS "promotion_id" uuid,
  ADD COLUMN IF NOT EXISTS "approved_email_at" timestamp,
  ADD COLUMN IF NOT EXISTS "settled_at" timestamp;
