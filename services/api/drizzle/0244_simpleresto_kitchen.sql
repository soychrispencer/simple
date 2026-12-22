-- SimpleResto Fase 4 — cocina. No crea tablas: la cocina es una vista del pedido
-- (docs/SIMPLERESTO_ARCHITECTURE.md). Solo faltaban las horas de "listo" y "servido".
ALTER TABLE "resto_orders" ADD COLUMN IF NOT EXISTS "ready_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "resto_orders" ADD COLUMN IF NOT EXISTS "served_at" timestamp with time zone;
