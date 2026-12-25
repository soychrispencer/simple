-- SimpleResto T3 — Catalog mínimo (ADR-007): categorías y productos por Business; precio y disponibilidad por Location.
CREATE TABLE IF NOT EXISTS "resto_categories" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE cascade,
  "name" varchar(80) NOT NULL,
  "position" integer DEFAULT 0 NOT NULL,
  "status" varchar(20) DEFAULT 'active' NOT NULL,
  "version" integer DEFAULT 1 NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "resto_categories_status_check" CHECK ("status" IN ('active', 'archived'))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_categories_account_idx" ON "resto_categories" ("account_id", "position");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "resto_categories_account_name_idx" ON "resto_categories" ("account_id", lower("name")) WHERE "status" = 'active';
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "resto_products" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE cascade,
  "category_id" uuid REFERENCES "resto_categories"("id") ON DELETE set null,
  "name" varchar(120) NOT NULL,
  "description" varchar(500),
  "status" varchar(20) DEFAULT 'draft' NOT NULL,
  "position" integer DEFAULT 0 NOT NULL,
  "version" integer DEFAULT 1 NOT NULL,
  "created_by_user_id" uuid REFERENCES "users"("id") ON DELETE set null,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "resto_products_status_check" CHECK ("status" IN ('draft', 'published', 'archived'))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_products_account_idx" ON "resto_products" ("account_id", "status");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_products_category_idx" ON "resto_products" ("category_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "resto_products_account_name_idx" ON "resto_products" ("account_id", lower("name")) WHERE "status" <> 'archived';
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "resto_offers" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE cascade,
  "product_id" uuid NOT NULL REFERENCES "resto_products"("id") ON DELETE cascade,
  "location_id" uuid NOT NULL REFERENCES "resto_locations"("id") ON DELETE cascade,
  "amount_minor" integer NOT NULL,
  "currency" varchar(3) NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "resto_offers_amount_check" CHECK ("amount_minor" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "resto_offers_product_location_idx" ON "resto_offers" ("product_id", "location_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_offers_location_idx" ON "resto_offers" ("location_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "resto_product_availability" (
  "product_id" uuid NOT NULL REFERENCES "resto_products"("id") ON DELETE cascade,
  "location_id" uuid NOT NULL REFERENCES "resto_locations"("id") ON DELETE cascade,
  "available" boolean DEFAULT true NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "resto_product_availability_pk" PRIMARY KEY ("product_id", "location_id")
);
