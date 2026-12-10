-- Cobros manuales directos al creador (estilo SimpleAgenda): transferencia bancaria
-- y link de pago propio, con comprobante del fan y confirmación del creador.
ALTER TABLE "fans_creator_profiles" ADD COLUMN IF NOT EXISTS "accepts_transfer" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "fans_creator_profiles" ADD COLUMN IF NOT EXISTS "bank_transfer_data" jsonb;
--> statement-breakpoint
ALTER TABLE "fans_creator_profiles" ADD COLUMN IF NOT EXISTS "accepts_payment_link" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "fans_creator_profiles" ADD COLUMN IF NOT EXISTS "payment_link_url" varchar(500);
--> statement-breakpoint
ALTER TABLE "fans_creator_profiles" ADD COLUMN IF NOT EXISTS "prepaid_plans_enabled" boolean DEFAULT true NOT NULL;
--> statement-breakpoint
ALTER TABLE "fans_checkout_orders" ADD COLUMN IF NOT EXISTS "proof_storage_key" varchar(300);
--> statement-breakpoint
ALTER TABLE "fans_checkout_orders" ADD COLUMN IF NOT EXISTS "proof_mime_type" varchar(80);
--> statement-breakpoint
ALTER TABLE "fans_checkout_orders" ADD COLUMN IF NOT EXISTS "proof_submitted_at" timestamp;
--> statement-breakpoint
ALTER TABLE "fans_checkout_orders" ADD COLUMN IF NOT EXISTS "reviewed_by_user_id" uuid REFERENCES "users"("id") ON DELETE set null;
--> statement-breakpoint
ALTER TABLE "fans_checkout_orders" ADD COLUMN IF NOT EXISTS "reviewed_at" timestamp;
--> statement-breakpoint
ALTER TABLE "fans_checkout_orders" ADD COLUMN IF NOT EXISTS "rejection_reason" varchar(300);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fans_checkout_orders_creator_review_idx" ON "fans_checkout_orders" ("creator_profile_id", "status", "proof_submitted_at");
--> statement-breakpoint
ALTER TABLE "fans_subscriptions" ADD COLUMN IF NOT EXISTS "last_reminder_sent_at" timestamp;
