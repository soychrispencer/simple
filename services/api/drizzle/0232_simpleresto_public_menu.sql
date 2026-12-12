-- SimpleResto Fase 2 — menú público (slug por local), foto de producto y modificadores.
ALTER TABLE "resto_locations" ADD COLUMN IF NOT EXISTS "slug" varchar(60);
--> statement-breakpoint
UPDATE "resto_locations"
SET "slug" = trim(both '-' from left(
  regexp_replace(lower(translate("name", 'ÁÉÍÓÚÜÑáéíóúüñ', 'AEIOUUNaeiouun')), '[^a-z0-9]+', '-', 'g'),
  50
)) || '-' || left(replace("id"::text, '-', ''), 6)
WHERE "slug" IS NULL;
--> statement-breakpoint
ALTER TABLE "resto_locations" ALTER COLUMN "slug" SET NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "resto_locations_slug_idx" ON "resto_locations" (lower("slug"));
--> statement-breakpoint
ALTER TABLE "resto_products" ADD COLUMN IF NOT EXISTS "image_url" varchar(1000);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "resto_modifier_groups" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE cascade,
  "product_id" uuid NOT NULL REFERENCES "resto_products"("id") ON DELETE cascade,
  "name" varchar(80) NOT NULL,
  "min_select" integer DEFAULT 0 NOT NULL,
  "max_select" integer DEFAULT 1 NOT NULL,
  "position" integer DEFAULT 0 NOT NULL,
  CONSTRAINT "resto_modifier_groups_select_check" CHECK ("min_select" >= 0 AND "max_select" >= 1 AND "min_select" <= "max_select")
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_modifier_groups_product_idx" ON "resto_modifier_groups" ("product_id", "position");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "resto_modifier_options" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "group_id" uuid NOT NULL REFERENCES "resto_modifier_groups"("id") ON DELETE cascade,
  "name" varchar(80) NOT NULL,
  "price_delta_minor" integer DEFAULT 0 NOT NULL,
  "position" integer DEFAULT 0 NOT NULL,
  CONSTRAINT "resto_modifier_options_price_check" CHECK ("price_delta_minor" >= 0)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_modifier_options_group_idx" ON "resto_modifier_options" ("group_id", "position");
