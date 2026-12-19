-- Fase 2 Operativa SimpleTiendas: Mensajería directa en pedidos e impulsos (Boosts) de productos
ALTER TABLE "tienda_products"
    ADD COLUMN IF NOT EXISTS "boosted_until" timestamp with time zone;
--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "tienda_products_boosted_until_idx"
    ON "tienda_products" ("boosted_until");
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "tienda_order_messages" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "order_id" uuid NOT NULL REFERENCES "tienda_orders"("id") ON DELETE CASCADE,
    "store_id" uuid NOT NULL REFERENCES "tienda_stores"("id") ON DELETE CASCADE,
    "sender_user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "sender_role" varchar(20) NOT NULL,
    "body" text NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "tienda_order_messages_order_idx"
    ON "tienda_order_messages" ("order_id", "created_at");
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "tienda_boost_logs" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "store_id" uuid NOT NULL REFERENCES "tienda_stores"("id") ON DELETE CASCADE,
    "product_id" uuid NOT NULL REFERENCES "tienda_products"("id") ON DELETE CASCADE,
    "activated_by_user_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
    "days" integer DEFAULT 7 NOT NULL,
    "expires_at" timestamp with time zone NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "tienda_boost_logs_store_created_idx"
    ON "tienda_boost_logs" ("store_id", "created_at");
