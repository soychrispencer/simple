-- SimpleResto Fase 3 — mesas con QR y pedidos desde la mesa.
-- Justificación (docs/SIMPLERESTO_DOMAIN.md §5): el Core no tiene mesas, y
-- `payment_orders` es una intención de cobro de plataforma que exige un usuario
-- comprador; un pedido de salón es anónimo, tiene líneas con snapshots de precio
-- y un ciclo de cocina propio. Por eso `resto_tables`, `resto_orders` y
-- `resto_order_items` son tablas nuevas del vertical.
CREATE TABLE IF NOT EXISTS "resto_tables" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE cascade,
  "location_id" uuid NOT NULL REFERENCES "resto_locations"("id") ON DELETE cascade,
  "name" varchar(40) NOT NULL,
  "zone" varchar(40),
  "capacity" integer,
  "public_token" varchar(32) NOT NULL,
  "position" integer DEFAULT 0 NOT NULL,
  "status" varchar(20) DEFAULT 'active' NOT NULL,
  "version" integer DEFAULT 1 NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "resto_tables_status_check" CHECK ("status" IN ('active', 'archived')),
  CONSTRAINT "resto_tables_capacity_check" CHECK ("capacity" IS NULL OR ("capacity" >= 1 AND "capacity" <= 99))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "resto_tables_public_token_idx" ON "resto_tables" ("public_token");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "resto_tables_location_name_idx" ON "resto_tables" ("location_id", lower("name")) WHERE "status" = 'active';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_tables_location_idx" ON "resto_tables" ("location_id", "status", "position");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "resto_orders" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE cascade,
  "location_id" uuid NOT NULL REFERENCES "resto_locations"("id") ON DELETE cascade,
  "table_id" uuid REFERENCES "resto_tables"("id") ON DELETE set null,
  "table_name" varchar(40),
  "number" integer NOT NULL,
  "channel" varchar(20) NOT NULL,
  "status" varchar(20) DEFAULT 'received' NOT NULL,
  "tracking_token" varchar(32) NOT NULL,
  "customer_name" varchar(60),
  "note" varchar(280),
  "currency" varchar(3) NOT NULL,
  "prices_include_tax" boolean NOT NULL,
  "subtotal_minor" integer NOT NULL,
  "tax_minor" integer NOT NULL,
  "total_minor" integer NOT NULL,
  "item_count" integer NOT NULL,
  "version" integer DEFAULT 1 NOT NULL,
  "placed_at" timestamp with time zone DEFAULT now() NOT NULL,
  "accepted_at" timestamp with time zone,
  "closed_at" timestamp with time zone,
  "cancelled_at" timestamp with time zone,
  "cancel_reason" varchar(200),
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "resto_orders_status_check" CHECK ("status" IN ('received', 'preparing', 'ready', 'served', 'closed', 'cancelled')),
  CONSTRAINT "resto_orders_channel_check" CHECK ("channel" IN ('table')),
  CONSTRAINT "resto_orders_amounts_check" CHECK ("subtotal_minor" >= 0 AND "tax_minor" >= 0 AND "total_minor" >= 0 AND "item_count" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "resto_orders_tracking_token_idx" ON "resto_orders" ("tracking_token");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "resto_orders_location_number_idx" ON "resto_orders" ("location_id", "number");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_orders_location_status_idx" ON "resto_orders" ("location_id", "status", "placed_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_orders_table_open_idx" ON "resto_orders" ("table_id") WHERE "status" NOT IN ('closed', 'cancelled');
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "resto_order_items" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "order_id" uuid NOT NULL REFERENCES "resto_orders"("id") ON DELETE cascade,
  "product_id" uuid REFERENCES "resto_products"("id") ON DELETE set null,
  "name" varchar(120) NOT NULL,
  "base_price_minor" integer NOT NULL,
  "unit_price_minor" integer NOT NULL,
  "modifiers" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "quantity" integer NOT NULL,
  "note" varchar(140),
  "line_total_minor" integer NOT NULL,
  "position" integer DEFAULT 0 NOT NULL,
  CONSTRAINT "resto_order_items_quantity_check" CHECK ("quantity" >= 1 AND "quantity" <= 50),
  CONSTRAINT "resto_order_items_amounts_check" CHECK ("base_price_minor" >= 0 AND "unit_price_minor" >= "base_price_minor" AND "line_total_minor" = "unit_price_minor" * "quantity")
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_order_items_order_idx" ON "resto_order_items" ("order_id", "position");
