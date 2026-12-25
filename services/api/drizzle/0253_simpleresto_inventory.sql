-- SimpleResto Fase 12 — inventario e IA asistida.
--
-- Seis tablas nuevas. Ninguna vertical del Core lleva existencias por receta: tiendas descuenta
-- unidades de una variante vendida; aquí un plato consume varios ingredientes en gramos.
--  * `resto_ingredients`: qué se compra. Como los productos, pertenece al negocio.
--  * `resto_ingredient_stock`: cuánto queda y a qué costo, por local (como el precio y la disponibilidad).
--  * `resto_recipe_items`: qué consume un producto, o una opción suya (extra queso).
--  * `resto_stock_movements`: el libro de entradas y salidas. La existencia siempre se puede explicar.
--  * `resto_purchases`: la compra es un documento con proveedor y número; evita ingresar dos veces la misma factura.
--  * `resto_ai_runs`: toda propuesta de la IA, quién la pidió y si se aceptó, editó o descartó. Con
--    ella se aplica el tope mensual por local.
--
-- Las cantidades van en la unidad base (g, ml o unidad) y el costo, en la unidad mínima de la moneda
-- por cada unidad base: lleva decimales porque un gramo cuesta menos de un peso.

CREATE TABLE IF NOT EXISTS "resto_ingredients" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "name" varchar(80) NOT NULL,
    "unit" varchar(10) NOT NULL,
    "status" varchar(20) DEFAULT 'active' NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "resto_ingredients_unit_check" CHECK ("unit" IN ('g', 'ml', 'unit')),
    CONSTRAINT "resto_ingredients_status_check" CHECK ("status" IN ('active', 'archived'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "resto_ingredients_account_name_idx" ON "resto_ingredients" ("account_id", lower("name")) WHERE "status" = 'active';
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "resto_ingredient_stock" (
    "ingredient_id" uuid NOT NULL REFERENCES "resto_ingredients"("id") ON DELETE CASCADE,
    "location_id" uuid NOT NULL REFERENCES "resto_locations"("id") ON DELETE CASCADE,
    "on_hand" numeric(16, 3) DEFAULT 0 NOT NULL,
    "unit_cost_minor" numeric(18, 6),
    "minimum" numeric(16, 3) DEFAULT 0 NOT NULL,
    "counted_at" timestamp with time zone,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "resto_ingredient_stock_pk" PRIMARY KEY ("ingredient_id", "location_id"),
    CONSTRAINT "resto_ingredient_stock_amounts_check" CHECK ("minimum" >= 0 AND ("unit_cost_minor" IS NULL OR "unit_cost_minor" >= 0))
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "resto_recipe_items" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "product_id" uuid NOT NULL REFERENCES "resto_products"("id") ON DELETE CASCADE,
    "option_id" uuid REFERENCES "resto_modifier_options"("id") ON DELETE CASCADE,
    "ingredient_id" uuid NOT NULL REFERENCES "resto_ingredients"("id") ON DELETE CASCADE,
    "quantity" numeric(16, 3) NOT NULL,
    "position" integer DEFAULT 0 NOT NULL,
    CONSTRAINT "resto_recipe_items_quantity_check" CHECK ("quantity" > 0)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_recipe_items_product_idx" ON "resto_recipe_items" ("product_id", "position");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_recipe_items_ingredient_idx" ON "resto_recipe_items" ("ingredient_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "resto_purchases" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "location_id" uuid NOT NULL REFERENCES "resto_locations"("id") ON DELETE CASCADE,
    "supplier" varchar(120),
    "document_number" varchar(40),
    "purchased_on" varchar(10) NOT NULL,
    "total_minor" integer NOT NULL,
    "lines" jsonb NOT NULL,
    "created_by_user_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "resto_purchases_total_check" CHECK ("total_minor" >= 0)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_purchases_location_idx" ON "resto_purchases" ("location_id", "purchased_on");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "resto_purchases_document_idx" ON "resto_purchases" ("location_id", lower("supplier"), "document_number") WHERE "supplier" IS NOT NULL AND "document_number" IS NOT NULL;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "resto_stock_movements" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "location_id" uuid NOT NULL REFERENCES "resto_locations"("id") ON DELETE CASCADE,
    "ingredient_id" uuid NOT NULL REFERENCES "resto_ingredients"("id") ON DELETE CASCADE,
    "kind" varchar(20) NOT NULL,
    "quantity" numeric(16, 3) NOT NULL,
    "balance" numeric(16, 3) NOT NULL,
    "unit_cost_minor" numeric(18, 6),
    "order_id" uuid REFERENCES "resto_orders"("id") ON DELETE CASCADE,
    "purchase_id" uuid REFERENCES "resto_purchases"("id") ON DELETE CASCADE,
    "reason" varchar(120),
    "created_by_user_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "resto_stock_movements_kind_check" CHECK ("kind" IN ('sale', 'sale_reversal', 'purchase', 'waste', 'count'))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_stock_movements_location_idx" ON "resto_stock_movements" ("location_id", "created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_stock_movements_ingredient_idx" ON "resto_stock_movements" ("ingredient_id", "location_id", "created_at");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "resto_stock_movements_order_idx" ON "resto_stock_movements" ("order_id", "ingredient_id", "kind") WHERE "order_id" IS NOT NULL;
--> statement-breakpoint
ALTER TABLE "resto_product_availability" ADD COLUMN IF NOT EXISTS "by_stock" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "resto_ai_runs" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "location_id" uuid NOT NULL REFERENCES "resto_locations"("id") ON DELETE CASCADE,
    "feature" varchar(40) NOT NULL,
    "status" varchar(20) DEFAULT 'running' NOT NULL,
    "output" jsonb,
    "created_by_user_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "decided_at" timestamp with time zone,
    CONSTRAINT "resto_ai_runs_status_check" CHECK ("status" IN ('running', 'suggested', 'accepted', 'edited', 'discarded', 'failed'))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_ai_runs_location_idx" ON "resto_ai_runs" ("location_id", "created_at");
