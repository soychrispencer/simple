-- SimpleResto (Fases 18 y 19): estaciones, tiempos, horarios, precios por horario, porciones y combos.
-- `resto_stations`: el negocio define sus puestos (cocina fría, barra); no cabe en una lista fija
-- y varias categorías comparten uno, por eso es tabla y no un texto en la categoría.
CREATE TABLE IF NOT EXISTS "resto_stations" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "name" varchar(40) NOT NULL,
    "position" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "resto_stations_account_name_idx" ON "resto_stations" ("account_id", lower("name"));
--> statement-breakpoint
-- `resto_price_rules`: el precio base (`resto_offers`) no cambia; la regla dice qué se rebaja, cuánto
-- y cuándo. Son varias por local y cada una apunta a varias categorías o productos.
CREATE TABLE IF NOT EXISTS "resto_price_rules" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "location_id" uuid NOT NULL REFERENCES "resto_locations"("id") ON DELETE CASCADE,
    "name" varchar(60) NOT NULL,
    "kind" varchar(10) NOT NULL,
    "value" integer NOT NULL,
    "category_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
    "product_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
    "schedule" jsonb NOT NULL,
    "active" boolean DEFAULT true NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "resto_price_rules_kind_check" CHECK ("kind" IN ('percent', 'amount', 'price')),
    CONSTRAINT "resto_price_rules_value_check" CHECK ("value" > 0 AND ("kind" <> 'percent' OR "value" <= 100))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_price_rules_location_idx" ON "resto_price_rules" ("location_id");
--> statement-breakpoint
ALTER TABLE "resto_categories" ADD COLUMN IF NOT EXISTS "station_id" uuid REFERENCES "resto_stations"("id") ON DELETE SET NULL;
--> statement-breakpoint
ALTER TABLE "resto_categories" ADD COLUMN IF NOT EXISTS "schedule" jsonb;
--> statement-breakpoint
ALTER TABLE "resto_modifier_options" ADD COLUMN IF NOT EXISTS "product_id" uuid REFERENCES "resto_products"("id") ON DELETE SET NULL;
--> statement-breakpoint
ALTER TABLE "resto_product_availability" ADD COLUMN IF NOT EXISTS "remaining" integer;
--> statement-breakpoint
ALTER TABLE "resto_product_availability" DROP CONSTRAINT IF EXISTS "resto_product_availability_remaining_check";
--> statement-breakpoint
ALTER TABLE "resto_product_availability" ADD CONSTRAINT "resto_product_availability_remaining_check" CHECK ("remaining" IS NULL OR "remaining" >= 0);
--> statement-breakpoint
-- Cada tiempo es un pedido de la misma mesa: así conserva su propio ciclo en cocina y la cuenta ya los junta.
ALTER TABLE "resto_orders" ADD COLUMN IF NOT EXISTS "course" smallint DEFAULT 1 NOT NULL;
--> statement-breakpoint
ALTER TABLE "resto_orders" ADD COLUMN IF NOT EXISTS "held" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "resto_orders" ADD COLUMN IF NOT EXISTS "fired_at" timestamp with time zone;
--> statement-breakpoint
-- Copia de la estación al pedir, sin llave foránea: borrar una estación no debe tocar pedidos en curso.
ALTER TABLE "resto_order_items" ADD COLUMN IF NOT EXISTS "station_id" uuid;
--> statement-breakpoint
ALTER TABLE "resto_order_items" ADD COLUMN IF NOT EXISTS "prep" jsonb;
