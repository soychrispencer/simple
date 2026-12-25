-- SimpleResto Fase 9 — venta del equipo, propina, cuenta dividida y descuentos.
--
-- Todo vive en columnas de los pedidos y cobros que ya existen, salvo una tabla:
-- `resto_payment_items` guarda qué productos cubrió cada cobro. `resto_payment_orders`
-- reparte montos por pedido, pero no puede decir "2 de las 3 cervezas ya se pagaron",
-- y sin eso el mismo producto podría cobrarse dos veces al dividir por productos.

ALTER TABLE "resto_orders" ADD COLUMN IF NOT EXISTS "discount_minor" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE "resto_orders" ADD COLUMN IF NOT EXISTS "discount_reason" varchar(120);
--> statement-breakpoint
ALTER TABLE "resto_orders" ADD COLUMN IF NOT EXISTS "discounted_by_user_id" uuid REFERENCES "users"("id") ON DELETE SET NULL;
--> statement-breakpoint
-- Suma de los cobros vigentes del pedido. La mantiene un solo punto (`refreshPaid`).
ALTER TABLE "resto_orders" ADD COLUMN IF NOT EXISTS "paid_minor" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
-- Quién del equipo tomó el pedido. NULL: lo hizo el cliente.
ALTER TABLE "resto_orders" ADD COLUMN IF NOT EXISTS "created_by_user_id" uuid REFERENCES "users"("id") ON DELETE SET NULL;
--> statement-breakpoint
UPDATE "resto_orders" SET "paid_minor" = "total_minor" WHERE "paid_at" IS NOT NULL AND "paid_minor" = 0;
--> statement-breakpoint
ALTER TABLE "resto_orders" DROP CONSTRAINT IF EXISTS "resto_orders_channel_check";
--> statement-breakpoint
ALTER TABLE "resto_orders" ADD CONSTRAINT "resto_orders_channel_check" CHECK ("channel" IN ('table', 'delivery', 'counter', 'takeaway'));
--> statement-breakpoint
ALTER TABLE "resto_orders" DROP CONSTRAINT IF EXISTS "resto_orders_discount_check";
--> statement-breakpoint
ALTER TABLE "resto_orders" ADD CONSTRAINT "resto_orders_discount_check" CHECK ("discount_minor" >= 0 AND "discount_minor" <= "subtotal_minor" AND "paid_minor" >= 0);
--> statement-breakpoint
-- La propina es del equipo: va aparte del monto de la venta.
ALTER TABLE "resto_payments" ADD COLUMN IF NOT EXISTS "tip_minor" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE "resto_payments" ADD COLUMN IF NOT EXISTS "tip_user_id" uuid REFERENCES "users"("id") ON DELETE SET NULL;
--> statement-breakpoint
ALTER TABLE "resto_payments" DROP CONSTRAINT IF EXISTS "resto_payments_tip_check";
--> statement-breakpoint
ALTER TABLE "resto_payments" ADD CONSTRAINT "resto_payments_tip_check" CHECK ("tip_minor" >= 0);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "resto_payment_items" (
    "payment_id" uuid NOT NULL REFERENCES "resto_payments"("id") ON DELETE CASCADE,
    "order_item_id" uuid NOT NULL REFERENCES "resto_order_items"("id") ON DELETE CASCADE,
    "quantity" integer NOT NULL,
    PRIMARY KEY ("payment_id", "order_item_id"),
    CONSTRAINT "resto_payment_items_quantity_check" CHECK ("quantity" >= 1)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_payment_items_item_idx" ON "resto_payment_items" ("order_item_id");
