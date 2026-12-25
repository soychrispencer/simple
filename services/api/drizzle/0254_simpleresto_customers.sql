-- SimpleResto Fase 13 — clientes que vuelven.
--
-- El Core no tiene una ficha de cliente común: Agenda y Serenatas llevan la suya, atada a citas y
-- servicios. Aquí el cliente se reconoce por teléfono, sin cuenta, y solo existe si dio su permiso.
--  * `resto_customers`: ficha del negocio (vale en todos sus locales), con la fecha del consentimiento.
--  * `resto_loyalty_entries`: libro de puntos o visitas. El saldo de la ficha siempre se puede explicar.
--  * `resto_coupons` y `resto_coupon_redemptions`: el código y dónde se usó; el descuento va en el pedido.
--  * `resto_gift_cards` y `resto_gift_card_movements`: dinero ya recibido que se debe en comida. No es
--    una venta hasta usarla: por eso no es un pedido ni un cobro.
--  * `resto_reservations`: reservas y lista de espera; la espera es una reserva sin hora.
--  * `resto_feedback`: una opinión por pedido, privada para el local.
-- Además, el pedido recuerda a su cliente y `gift_card` se suma a los medios de pago.

CREATE TABLE IF NOT EXISTS "resto_customers" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "name" varchar(80) NOT NULL,
    "phone" varchar(20) NOT NULL,
    "email" varchar(160),
    "notes" varchar(500),
    "points" integer DEFAULT 0 NOT NULL,
    "consent_at" timestamp with time zone NOT NULL,
    "consent_source" varchar(20) NOT NULL,
    "marketing_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "resto_customers_points_check" CHECK ("points" >= 0),
    CONSTRAINT "resto_customers_source_check" CHECK ("consent_source" IN ('guest', 'staff', 'whatsapp'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "resto_customers_account_phone_idx" ON "resto_customers" ("account_id", "phone");
--> statement-breakpoint
ALTER TABLE "resto_orders" ADD COLUMN IF NOT EXISTS "customer_id" uuid REFERENCES "resto_customers"("id") ON DELETE SET NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_orders_customer_idx" ON "resto_orders" ("customer_id", "placed_at") WHERE "customer_id" IS NOT NULL;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "resto_loyalty_entries" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "customer_id" uuid NOT NULL REFERENCES "resto_customers"("id") ON DELETE CASCADE,
    "location_id" uuid NOT NULL REFERENCES "resto_locations"("id") ON DELETE CASCADE,
    "order_id" uuid REFERENCES "resto_orders"("id") ON DELETE SET NULL,
    "kind" varchar(10) NOT NULL,
    "points" integer NOT NULL,
    "reason" varchar(120),
    "created_by_user_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "resto_loyalty_entries_kind_check" CHECK ("kind" IN ('earn', 'redeem', 'adjust')),
    CONSTRAINT "resto_loyalty_entries_points_check" CHECK ("points" <> 0)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_loyalty_entries_customer_idx" ON "resto_loyalty_entries" ("customer_id", "created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_loyalty_entries_order_idx" ON "resto_loyalty_entries" ("order_id") WHERE "order_id" IS NOT NULL;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "resto_coupons" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "location_id" uuid NOT NULL REFERENCES "resto_locations"("id") ON DELETE CASCADE,
    "code" varchar(20) NOT NULL,
    "kind" varchar(10) NOT NULL,
    "value" integer NOT NULL,
    "min_subtotal_minor" integer DEFAULT 0 NOT NULL,
    "starts_on" date,
    "ends_on" date,
    "max_uses" integer,
    "used_count" integer DEFAULT 0 NOT NULL,
    "active" boolean DEFAULT true NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "resto_coupons_kind_check" CHECK ("kind" IN ('percent', 'amount')),
    CONSTRAINT "resto_coupons_value_check" CHECK ("value" > 0 AND ("kind" <> 'percent' OR "value" <= 100) AND "min_subtotal_minor" >= 0 AND "used_count" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "resto_coupons_location_code_idx" ON "resto_coupons" ("location_id", "code");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "resto_coupon_redemptions" (
    "order_id" uuid PRIMARY KEY REFERENCES "resto_orders"("id") ON DELETE CASCADE,
    "coupon_id" uuid NOT NULL REFERENCES "resto_coupons"("id") ON DELETE CASCADE,
    "amount_minor" integer NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_coupon_redemptions_coupon_idx" ON "resto_coupon_redemptions" ("coupon_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "resto_gift_cards" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "location_id" uuid NOT NULL REFERENCES "resto_locations"("id") ON DELETE CASCADE,
    "code" varchar(20) NOT NULL,
    "initial_minor" integer NOT NULL,
    "balance_minor" integer NOT NULL,
    "currency" varchar(3) NOT NULL,
    "sale_method" varchar(20) NOT NULL,
    "recipient_name" varchar(80),
    "message" varchar(200),
    "status" varchar(10) DEFAULT 'active' NOT NULL,
    "created_by_user_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "resto_gift_cards_status_check" CHECK ("status" IN ('active', 'void')),
    CONSTRAINT "resto_gift_cards_balance_check" CHECK ("initial_minor" > 0 AND "balance_minor" >= 0 AND "balance_minor" <= "initial_minor")
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "resto_gift_cards_code_idx" ON "resto_gift_cards" ("code");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_gift_cards_account_idx" ON "resto_gift_cards" ("account_id", "created_at");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "resto_gift_card_movements" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "gift_card_id" uuid NOT NULL REFERENCES "resto_gift_cards"("id") ON DELETE CASCADE,
    "payment_id" uuid REFERENCES "resto_payments"("id") ON DELETE SET NULL,
    "kind" varchar(10) NOT NULL,
    "amount_minor" integer NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "resto_gift_card_movements_kind_check" CHECK ("kind" IN ('issue', 'redeem', 'refund', 'void'))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_gift_card_movements_card_idx" ON "resto_gift_card_movements" ("gift_card_id", "created_at");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "resto_gift_card_movements_payment_idx" ON "resto_gift_card_movements" ("payment_id", "kind") WHERE "payment_id" IS NOT NULL;
--> statement-breakpoint
ALTER TABLE "resto_payments" DROP CONSTRAINT IF EXISTS "resto_payments_method_check";
--> statement-breakpoint
ALTER TABLE "resto_payments" ADD CONSTRAINT "resto_payments_method_check" CHECK ("method" IN ('cash', 'card_manual', 'mercadopago', 'other', 'gift_card'));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "resto_reservations" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "location_id" uuid NOT NULL REFERENCES "resto_locations"("id") ON DELETE CASCADE,
    "customer_id" uuid REFERENCES "resto_customers"("id") ON DELETE SET NULL,
    "table_id" uuid REFERENCES "resto_tables"("id") ON DELETE SET NULL,
    "kind" varchar(12) NOT NULL,
    "status" varchar(12) NOT NULL,
    "source" varchar(12) NOT NULL,
    "public_token" varchar(32) NOT NULL,
    "name" varchar(80) NOT NULL,
    "phone" varchar(20) NOT NULL,
    "email" varchar(160),
    "party_size" integer NOT NULL,
    "starts_at" timestamp with time zone NOT NULL,
    "ends_at" timestamp with time zone NOT NULL,
    "note" varchar(280),
    "notified_at" timestamp with time zone,
    "seated_at" timestamp with time zone,
    "finished_at" timestamp with time zone,
    "created_by_user_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "resto_reservations_kind_check" CHECK ("kind" IN ('booking', 'waitlist')),
    CONSTRAINT "resto_reservations_status_check" CHECK ("status" IN ('pending', 'confirmed', 'seated', 'completed', 'cancelled', 'no_show')),
    CONSTRAINT "resto_reservations_source_check" CHECK ("source" IN ('guest', 'staff', 'whatsapp')),
    CONSTRAINT "resto_reservations_values_check" CHECK ("party_size" BETWEEN 1 AND 99 AND "ends_at" > "starts_at")
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "resto_reservations_token_idx" ON "resto_reservations" ("public_token");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_reservations_location_idx" ON "resto_reservations" ("location_id", "starts_at");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "resto_feedback" (
    "order_id" uuid PRIMARY KEY REFERENCES "resto_orders"("id") ON DELETE CASCADE,
    "location_id" uuid NOT NULL REFERENCES "resto_locations"("id") ON DELETE CASCADE,
    "rating" integer NOT NULL,
    "comment" varchar(1000),
    "reviewed_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "resto_feedback_rating_check" CHECK ("rating" BETWEEN 1 AND 5)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_feedback_location_idx" ON "resto_feedback" ("location_id", "created_at");
