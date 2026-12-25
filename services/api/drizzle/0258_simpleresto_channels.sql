-- SimpleResto (Fase 16): pedidos de Uber Eats y Rappi en la misma pantalla.
-- `resto_channel_accounts`: la tienda de cada local en cada app y sus credenciales
-- cifradas; no cabe en `resto_uber_direct_accounts`, que es una por negocio y solo reparte.
-- `resto_channel_orders`: lo que la app sabe de un pedido nuestro (su número, en qué
-- estado lo tiene y qué falta avisarle). El pedido sigue siendo uno solo, en `resto_orders`.
CREATE TABLE IF NOT EXISTS "resto_channel_accounts" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "location_id" uuid NOT NULL REFERENCES "resto_locations"("id") ON DELETE CASCADE,
    "provider" varchar(20) NOT NULL,
    "store_id" varchar(80) NOT NULL,
    "store_name" varchar(160),
    "client_id" varchar(160) NOT NULL,
    "client_secret" text NOT NULL,
    "webhook_secret" text,
    "access_token" text,
    "access_token_expires_at" timestamp with time zone,
    "auto_accept" boolean DEFAULT false NOT NULL,
    "prep_minutes" integer DEFAULT 20 NOT NULL,
    "last_order_at" timestamp with time zone,
    "last_error" varchar(200),
    "next_poll_at" timestamp with time zone,
    "connected_by_user_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
    "connected_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "resto_channel_accounts_provider_check" CHECK ("provider" IN ('uber_eats', 'rappi')),
    CONSTRAINT "resto_channel_accounts_prep_check" CHECK ("prep_minutes" BETWEEN 5 AND 120)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "resto_channel_accounts_location_idx" ON "resto_channel_accounts" ("location_id", "provider");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_channel_accounts_store_idx" ON "resto_channel_accounts" ("provider", "store_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_channel_accounts_poll_idx" ON "resto_channel_accounts" ("next_poll_at") WHERE "next_poll_at" IS NOT NULL;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "resto_channel_orders" (
    "order_id" uuid PRIMARY KEY REFERENCES "resto_orders"("id") ON DELETE CASCADE,
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "location_id" uuid NOT NULL REFERENCES "resto_locations"("id") ON DELETE CASCADE,
    "provider" varchar(20) NOT NULL,
    "external_id" varchar(120) NOT NULL,
    "display_id" varchar(40) NOT NULL,
    "state" varchar(20) DEFAULT 'new' NOT NULL,
    "wanted" varchar(20),
    "accept_by" timestamp with time zone NOT NULL,
    "next_attempt_at" timestamp with time zone,
    "attempts" integer DEFAULT 0 NOT NULL,
    "last_error" varchar(200),
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "resto_channel_orders_state_check" CHECK ("state" IN ('new', 'accepted', 'ready', 'cancelled')),
    CONSTRAINT "resto_channel_orders_wanted_check" CHECK ("wanted" IS NULL OR "wanted" IN ('accepted', 'ready', 'cancelled'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "resto_channel_orders_external_idx" ON "resto_channel_orders" ("location_id", "provider", "external_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_channel_orders_attempt_idx" ON "resto_channel_orders" ("next_attempt_at") WHERE "next_attempt_at" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_channel_orders_new_idx" ON "resto_channel_orders" ("accept_by") WHERE "state" = 'new';
--> statement-breakpoint
ALTER TABLE "resto_payments" DROP CONSTRAINT IF EXISTS "resto_payments_method_check";
--> statement-breakpoint
ALTER TABLE "resto_payments" ADD CONSTRAINT "resto_payments_method_check" CHECK ("method" IN ('cash', 'card_manual', 'mercadopago', 'other', 'gift_card', 'platform'));
