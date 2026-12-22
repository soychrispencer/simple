-- SimpleResto Fase 5 — cobro y caja (docs/SIMPLERESTO_DOMAIN.md §5).
--
-- Por qué tablas propias y no las del Core:
--  * `payment_orders` exige `user_id` y registra lo que un negocio le paga a Simple
--    (suscripción, boost, publicidad). Aquí paga un comensal anónimo al restaurante.
--  * `agenda_payments` cuelga de una cita y de un profesional; no admite varios
--    pedidos, turno de caja ni efectivo recibido.
-- La integración con Mercado Pago sí es la del Core (`modules/mercadopago`).

-- Cuenta de Mercado Pago del negocio. Va aparte de `resto_locations` para que las
-- credenciales nunca viajen en la lectura habitual de un local, y es una por
-- negocio porque la conexión del Core se hace por espacio de trabajo.
CREATE TABLE IF NOT EXISTS "resto_mercadopago_accounts" (
    "account_id" uuid PRIMARY KEY REFERENCES "accounts"("id") ON DELETE CASCADE,
    "mp_access_token" text NOT NULL,
    "mp_public_key" text,
    "mp_user_id" varchar(80),
    "mp_refresh_token" text,
    "connected_by_user_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
    "connected_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
-- Turno de caja: a qué cajón físico pertenece cada cobro y contra qué se cuadra.
CREATE TABLE IF NOT EXISTS "resto_shifts" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "location_id" uuid NOT NULL REFERENCES "resto_locations"("id") ON DELETE CASCADE,
    "status" varchar(20) DEFAULT 'open' NOT NULL,
    "currency" varchar(3) NOT NULL,
    "opening_float_minor" integer NOT NULL,
    "expected_cash_minor" integer,
    "counted_cash_minor" integer,
    "closing_note" varchar(280),
    "opened_by_user_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
    "opened_at" timestamp with time zone DEFAULT now() NOT NULL,
    "closed_by_user_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
    "closed_at" timestamp with time zone,
    CONSTRAINT "resto_shifts_status_check" CHECK ("status" IN ('open', 'closed')),
    CONSTRAINT "resto_shifts_amounts_check" CHECK ("opening_float_minor" >= 0 AND ("counted_cash_minor" IS NULL OR "counted_cash_minor" >= 0)),
    CONSTRAINT "resto_shifts_closed_check" CHECK ("status" = 'open' OR ("closed_at" IS NOT NULL AND "expected_cash_minor" IS NOT NULL AND "counted_cash_minor" IS NOT NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "resto_shifts_one_open_idx" ON "resto_shifts" ("location_id") WHERE "status" = 'open';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_shifts_location_idx" ON "resto_shifts" ("location_id", "opened_at");
--> statement-breakpoint
-- Cobro. Un cobro puede cubrir varios pedidos (la cuenta de una mesa).
CREATE TABLE IF NOT EXISTS "resto_payments" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "location_id" uuid NOT NULL REFERENCES "resto_locations"("id") ON DELETE CASCADE,
    "shift_id" uuid REFERENCES "resto_shifts"("id") ON DELETE SET NULL,
    "refund_shift_id" uuid REFERENCES "resto_shifts"("id") ON DELETE SET NULL,
    "table_name" varchar(40),
    "method" varchar(20) NOT NULL,
    "status" varchar(20) NOT NULL,
    "amount_minor" integer NOT NULL,
    "currency" varchar(3) NOT NULL,
    "received_minor" integer,
    "provider_ref" varchar(80),
    "preference_id" varchar(120),
    "checkout_url" text,
    "expires_at" timestamp with time zone,
    "needs_review" boolean DEFAULT false NOT NULL,
    "created_by_user_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
    "captured_at" timestamp with time zone,
    "refunded_by_user_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
    "refunded_at" timestamp with time zone,
    "refund_reason" varchar(200),
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "resto_payments_method_check" CHECK ("method" IN ('cash', 'card_manual', 'mercadopago', 'other')),
    CONSTRAINT "resto_payments_status_check" CHECK ("status" IN ('pending', 'captured', 'refunded', 'failed', 'cancelled')),
    CONSTRAINT "resto_payments_amount_check" CHECK ("amount_minor" > 0 AND ("received_minor" IS NULL OR "received_minor" >= "amount_minor")),
    CONSTRAINT "resto_payments_captured_check" CHECK ("status" NOT IN ('captured', 'refunded') OR "captured_at" IS NOT NULL)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "resto_payments_provider_ref_idx" ON "resto_payments" ("method", "provider_ref") WHERE "provider_ref" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_payments_shift_idx" ON "resto_payments" ("shift_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_payments_refund_shift_idx" ON "resto_payments" ("refund_shift_id") WHERE "refund_shift_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_payments_location_idx" ON "resto_payments" ("location_id", "status", "created_at");
--> statement-breakpoint
-- Qué pedidos cubre cada cobro y cuánto de cada uno.
CREATE TABLE IF NOT EXISTS "resto_payment_orders" (
    "payment_id" uuid NOT NULL REFERENCES "resto_payments"("id") ON DELETE CASCADE,
    "order_id" uuid NOT NULL REFERENCES "resto_orders"("id") ON DELETE CASCADE,
    "amount_minor" integer NOT NULL,
    PRIMARY KEY ("payment_id", "order_id"),
    CONSTRAINT "resto_payment_orders_amount_check" CHECK ("amount_minor" >= 0)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_payment_orders_order_idx" ON "resto_payment_orders" ("order_id");
--> statement-breakpoint
-- Entradas y retiros de efectivo que no son ventas; sin ellos la caja no cuadra.
CREATE TABLE IF NOT EXISTS "resto_cash_movements" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "location_id" uuid NOT NULL REFERENCES "resto_locations"("id") ON DELETE CASCADE,
    "shift_id" uuid NOT NULL REFERENCES "resto_shifts"("id") ON DELETE CASCADE,
    "kind" varchar(10) NOT NULL,
    "amount_minor" integer NOT NULL,
    "reason" varchar(120) NOT NULL,
    "created_by_user_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "resto_cash_movements_kind_check" CHECK ("kind" IN ('in', 'out')),
    CONSTRAINT "resto_cash_movements_amount_check" CHECK ("amount_minor" > 0)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_cash_movements_shift_idx" ON "resto_cash_movements" ("shift_id", "created_at");
--> statement-breakpoint
-- Pagar no cambia el estado del pedido (ADR-017): un pedido puede estar pagado y en cocina.
ALTER TABLE "resto_orders" ADD COLUMN IF NOT EXISTS "paid_at" timestamp with time zone;
