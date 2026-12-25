-- SimpleResto Fase 10 — el teléfono del cliente.
--
-- Dos tablas nuevas:
--  * `resto_table_calls`: un llamado al garzón nace, espera y se atiende. No es un pedido ni un
--    estado de la mesa (una mesa sin pedidos también puede llamar), y hay que saber cuánto esperó.
--  * `resto_push_devices`: el Core guarda avisos por usuario, sin distinguir app ni local; usar esa
--    tabla haría llegar avisos de SimpleAgenda al equipo del restaurante y al revés.

ALTER TABLE "resto_products" ADD COLUMN IF NOT EXISTS "allergens" jsonb;
--> statement-breakpoint
ALTER TABLE "resto_products" ADD COLUMN IF NOT EXISTS "diets" jsonb DEFAULT '[]'::jsonb NOT NULL;
--> statement-breakpoint
ALTER TABLE "resto_products" ADD COLUMN IF NOT EXISTS "translations" jsonb DEFAULT '{}'::jsonb NOT NULL;
--> statement-breakpoint
ALTER TABLE "resto_categories" ADD COLUMN IF NOT EXISTS "translations" jsonb DEFAULT '{}'::jsonb NOT NULL;
--> statement-breakpoint
ALTER TABLE "resto_orders" ADD COLUMN IF NOT EXISTS "scheduled_for" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "resto_orders" ADD COLUMN IF NOT EXISTS "customer_phone" varchar(20);
--> statement-breakpoint
-- Quién pidió el enlace desde su teléfono: en una mesa pueden pagar varios a la vez, cada uno lo suyo.
ALTER TABLE "resto_payments" ADD COLUMN IF NOT EXISTS "guest_key" varchar(40);
--> statement-breakpoint
ALTER TABLE "resto_payments" ADD COLUMN IF NOT EXISTS "return_order_id" uuid REFERENCES "resto_orders"("id") ON DELETE SET NULL;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "resto_table_calls" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "location_id" uuid NOT NULL REFERENCES "resto_locations"("id") ON DELETE CASCADE,
    "table_id" uuid NOT NULL REFERENCES "resto_tables"("id") ON DELETE CASCADE,
    "kind" varchar(20) NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "attended_at" timestamp with time zone,
    "attended_by_user_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
    CONSTRAINT "resto_table_calls_kind_check" CHECK ("kind" IN ('waiter', 'bill'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "resto_table_calls_open_idx" ON "resto_table_calls" ("table_id", "kind") WHERE "attended_at" IS NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_table_calls_location_idx" ON "resto_table_calls" ("location_id", "created_at");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "resto_push_devices" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "location_id" uuid NOT NULL REFERENCES "resto_locations"("id") ON DELETE CASCADE,
    "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "endpoint" text NOT NULL,
    "p256dh" text NOT NULL,
    "auth" text NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "resto_push_devices_endpoint_idx" ON "resto_push_devices" ("endpoint");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_push_devices_location_idx" ON "resto_push_devices" ("location_id");
