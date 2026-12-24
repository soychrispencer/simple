-- Registra quién canjeó cada pase para que no se use dos veces.
CREATE TABLE IF NOT EXISTS "fans_vip_pass_redemptions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "pass_id" uuid NOT NULL REFERENCES "fans_vip_passes"("id") ON DELETE cascade,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "fans_vip_pass_redemptions_pass_user_idx" ON "fans_vip_pass_redemptions" ("pass_id", "user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fans_vip_pass_redemptions_user_fk_idx" ON "fans_vip_pass_redemptions" ("user_id");
