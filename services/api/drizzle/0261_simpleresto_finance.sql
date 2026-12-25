-- SimpleResto (Fase 20): finanzas.
-- `resto_expenses`: arriendo, sueldos o servicios no son compras de ingredientes ni movimientos de caja
-- (se pagan por transferencia, vencen y pueden quedar pendientes), así que ninguna tabla actual los guarda.
-- Una compra de inventario también crea aquí su cuenta por pagar (`purchase_id`): el vencimiento y el pago
-- viven en un solo lugar y el estado de resultados no la suma dos veces.
CREATE TABLE IF NOT EXISTS "resto_expenses" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "location_id" uuid NOT NULL REFERENCES "resto_locations"("id") ON DELETE CASCADE,
    "purchase_id" uuid REFERENCES "resto_purchases"("id") ON DELETE CASCADE,
    "category" varchar(20) NOT NULL,
    "supplier" varchar(120),
    "description" varchar(160),
    "document_number" varchar(40),
    "currency" varchar(3) NOT NULL,
    "amount_minor" integer NOT NULL,
    "tax_minor" integer DEFAULT 0 NOT NULL,
    "incurred_on" varchar(10) NOT NULL,
    "due_on" varchar(10),
    "paid_on" varchar(10),
    "paid_from" varchar(10),
    "repeats" boolean DEFAULT false NOT NULL,
    "created_by_user_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "resto_expenses_category_check" CHECK ("category" IN ('purchases', 'payroll', 'rent', 'utilities', 'supplies', 'marketing', 'maintenance', 'fees', 'taxes', 'other')),
    CONSTRAINT "resto_expenses_amount_check" CHECK ("amount_minor" >= 0 AND "tax_minor" >= 0 AND "tax_minor" <= "amount_minor"),
    CONSTRAINT "resto_expenses_paid_check" CHECK (("paid_on" IS NULL) = ("paid_from" IS NULL)),
    CONSTRAINT "resto_expenses_from_check" CHECK ("paid_from" IS NULL OR "paid_from" IN ('till', 'cash', 'transfer', 'card'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "resto_expenses_purchase_idx" ON "resto_expenses" ("purchase_id") WHERE "purchase_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_expenses_incurred_idx" ON "resto_expenses" ("location_id", "incurred_on");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_expenses_paid_idx" ON "resto_expenses" ("location_id", "paid_on");
--> statement-breakpoint
-- Las compras ya ingresadas se dan por pagadas el día de la compra: antes no se preguntaba.
INSERT INTO "resto_expenses" ("account_id", "location_id", "purchase_id", "category", "supplier", "document_number", "currency", "amount_minor", "incurred_on", "paid_on", "paid_from", "created_by_user_id", "created_at")
SELECT p."account_id", p."location_id", p."id", 'purchases', p."supplier", p."document_number", l."currency", p."total_minor", p."purchased_on", p."purchased_on", 'transfer', p."created_by_user_id", p."created_at"
FROM "resto_purchases" p JOIN "resto_locations" l ON l."id" = p."location_id"
ON CONFLICT DO NOTHING;
--> statement-breakpoint
-- Cuenta corriente: el cliente consume hoy y paga después. El saldo vive en su ficha para poder bloquearlo al cobrar.
ALTER TABLE "resto_customers" ADD COLUMN IF NOT EXISTS "credit_limit_minor" integer;
--> statement-breakpoint
ALTER TABLE "resto_customers" ADD COLUMN IF NOT EXISTS "credit_balance_minor" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE "resto_customers" ADD COLUMN IF NOT EXISTS "credit_currency" varchar(3);
--> statement-breakpoint
-- `resto_credit_entries`: cada cargo y cada abono, para que el saldo se pueda explicar. No sirve
-- `resto_payments`: un abono no paga un pedido, paga deuda de varios.
CREATE TABLE IF NOT EXISTS "resto_credit_entries" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "location_id" uuid NOT NULL REFERENCES "resto_locations"("id") ON DELETE CASCADE,
    "customer_id" uuid REFERENCES "resto_customers"("id") ON DELETE SET NULL,
    "payment_id" uuid REFERENCES "resto_payments"("id") ON DELETE SET NULL,
    "kind" varchar(10) NOT NULL,
    "amount_minor" integer NOT NULL,
    "currency" varchar(3) NOT NULL,
    "method" varchar(10),
    "voided_at" timestamp with time zone,
    "created_by_user_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "resto_credit_entries_kind_check" CHECK ("kind" IN ('charge', 'refund', 'payment')),
    CONSTRAINT "resto_credit_entries_method_check" CHECK (("kind" = 'payment') = ("method" IS NOT NULL) AND ("method" IS NULL OR "method" IN ('cash', 'card', 'transfer'))),
    CONSTRAINT "resto_credit_entries_amount_check" CHECK ("amount_minor" > 0)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_credit_entries_customer_idx" ON "resto_credit_entries" ("customer_id", "created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_credit_entries_location_idx" ON "resto_credit_entries" ("location_id", "kind", "created_at");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "resto_credit_entries_payment_idx" ON "resto_credit_entries" ("payment_id", "kind") WHERE "payment_id" IS NOT NULL;
--> statement-breakpoint
ALTER TABLE "resto_payments" DROP CONSTRAINT IF EXISTS "resto_payments_method_check";
--> statement-breakpoint
ALTER TABLE "resto_payments" ADD CONSTRAINT "resto_payments_method_check" CHECK ("method" IN ('cash', 'card_manual', 'mercadopago', 'other', 'gift_card', 'platform', 'customer_credit'));
--> statement-breakpoint
-- La auditoría lee los eventos que ya se guardan, sin tabla nueva; se buscan por local porque el negocio
-- cambia de cuenta al pasar a un espacio de empresa y el local no.
CREATE INDEX IF NOT EXISTS "platform_outbox_location_idx" ON "platform_outbox" ("location_id", "seq") WHERE "location_id" IS NOT NULL;
