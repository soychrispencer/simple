-- SimpleResto Fase 6 — delivery con Uber Direct (docs/SIMPLERESTO_DOMAIN.md §5).
--
-- Por qué tablas propias y no las del Core:
--  * No existe en el Core ninguna cuenta de reparto ni un despacho a domicilio.
--  * `resto_mercadopago_accounts` guarda otra credencial (OAuth con renovación);
--    mezclar proveedores en una fila obligaría a columnas nulas y a leer secretos de más.

-- Cuenta de Uber Direct del negocio. Aparte de `resto_locations` para que las
-- credenciales nunca viajen al leer un local. Una por negocio, como en Uber.
CREATE TABLE IF NOT EXISTS "resto_uber_direct_accounts" (
    "account_id" uuid PRIMARY KEY REFERENCES "accounts"("id") ON DELETE CASCADE,
    "customer_id" varchar(80) NOT NULL,
    "client_id" varchar(120) NOT NULL,
    "client_secret" text NOT NULL,
    "webhook_signing_key" text,
    "test_mode" boolean DEFAULT false NOT NULL,
    "access_token" text,
    "access_token_expires_at" timestamp with time zone,
    "connected_by_user_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
    "connected_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
-- Despacho: pedido ↔ entrega de Uber Direct. Nace como cotización (sin pedido) para
-- que el costo que se cobra sea el que guardó el servidor y no uno del navegador.
-- Los datos del destinatario viven aquí y no en `resto_orders`: solo existen con
-- delivery, y las cotizaciones que nadie confirmó se borran con ellos.
CREATE TABLE IF NOT EXISTS "resto_delivery_dispatch" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "location_id" uuid NOT NULL REFERENCES "resto_locations"("id") ON DELETE CASCADE,
    "order_id" uuid REFERENCES "resto_orders"("id") ON DELETE CASCADE,
    "status" varchar(20) DEFAULT 'quoted' NOT NULL,
    "recipient_name" varchar(60) NOT NULL,
    "recipient_phone" varchar(20) NOT NULL,
    "address" jsonb NOT NULL,
    "notes" varchar(280),
    "currency" varchar(3) NOT NULL,
    "fee_minor" integer NOT NULL,
    "provider_fee_minor" integer NOT NULL,
    "quote_id" varchar(120) NOT NULL,
    "quote_expires_at" timestamp with time zone NOT NULL,
    "eta_minutes" integer,
    "attempt" integer DEFAULT 0 NOT NULL,
    "delivery_id" varchar(120),
    "tracking_url" text,
    "courier" jsonb,
    "dropoff_eta" timestamp with time zone,
    "live_mode" boolean,
    "provider_updated_at" timestamp with time zone,
    "last_error" varchar(280),
    "requested_by_user_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
    "requested_at" timestamp with time zone,
    "delivered_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "resto_delivery_dispatch_status_check" CHECK ("status" IN ('quoted', 'waiting', 'requesting', 'pending', 'pickup', 'pickup_complete', 'dropoff', 'delivered', 'canceled', 'returned')),
    CONSTRAINT "resto_delivery_dispatch_order_check" CHECK (("status" = 'quoted') = ("order_id" IS NULL)),
    CONSTRAINT "resto_delivery_dispatch_amounts_check" CHECK ("fee_minor" >= 0 AND "provider_fee_minor" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "resto_delivery_dispatch_order_idx" ON "resto_delivery_dispatch" ("order_id") WHERE "order_id" IS NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "resto_delivery_dispatch_delivery_idx" ON "resto_delivery_dispatch" ("delivery_id") WHERE "delivery_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_delivery_dispatch_location_idx" ON "resto_delivery_dispatch" ("location_id", "status", "created_at");
--> statement-breakpoint
-- El reparto va aparte del subtotal y del impuesto: `total = productos + reparto`.
ALTER TABLE "resto_orders" ADD COLUMN IF NOT EXISTS "delivery_fee_minor" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE "resto_orders" DROP CONSTRAINT IF EXISTS "resto_orders_channel_check";
--> statement-breakpoint
ALTER TABLE "resto_orders" ADD CONSTRAINT "resto_orders_channel_check" CHECK ("channel" IN ('table', 'delivery'));
--> statement-breakpoint
ALTER TABLE "resto_orders" DROP CONSTRAINT IF EXISTS "resto_orders_delivery_fee_check";
--> statement-breakpoint
ALTER TABLE "resto_orders" ADD CONSTRAINT "resto_orders_delivery_fee_check" CHECK ("delivery_fee_minor" >= 0 AND ("channel" = 'delivery' OR "delivery_fee_minor" = 0));
