-- SimpleResto (Fase 16): cobro en terminales Mercado Pago Point.
-- Sin tablas nuevas: es el mismo cobro de Mercado Pago, que en vez de un enlace
-- tiene una orden enviada a una terminal. El tótem puede tener su propia terminal.
ALTER TABLE "resto_payments" ADD COLUMN IF NOT EXISTS "terminal_id" varchar(80);
--> statement-breakpoint
ALTER TABLE "resto_payments" ADD COLUMN IF NOT EXISTS "provider_order_id" varchar(80);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "resto_payments_provider_order_idx" ON "resto_payments" ("provider_order_id") WHERE "provider_order_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_payments_terminal_pending_idx" ON "resto_payments" ("created_at") WHERE "status" = 'pending' AND "provider_order_id" IS NOT NULL;
--> statement-breakpoint
ALTER TABLE "resto_kiosks" ADD COLUMN IF NOT EXISTS "terminal_id" varchar(80);
