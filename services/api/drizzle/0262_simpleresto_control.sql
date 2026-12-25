-- SimpleResto (Fase 21): clave para autorizar y plano del salón.
-- `resto_approval_pins`: quien administra autoriza una anulación o un descuento en el equipo de otra persona,
-- sin cerrar esa sesión. No es la contraseña del Core (no abre sesión ni sirve en otra app) y necesita su propio
-- freno de intentos fallidos por persona, que ninguna tabla actual guarda. Sin clave propia (`pin_hash` nulo)
-- la fila solo lleva esos intentos.
CREATE TABLE IF NOT EXISTS "resto_approval_pins" (
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "pin_hash" varchar(120),
    "failed_count" integer DEFAULT 0 NOT NULL,
    "locked_until" timestamp with time zone,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "resto_approval_pins_pk" PRIMARY KEY ("account_id", "user_id"),
    CONSTRAINT "resto_approval_pins_failed_check" CHECK ("failed_count" >= 0)
);
--> statement-breakpoint
-- Plano: posición y tamaño en una cuadrícula de 24 columnas. Sin posición, la mesa se acomoda sola.
ALTER TABLE "resto_tables" ADD COLUMN IF NOT EXISTS "floor_x" integer;
--> statement-breakpoint
ALTER TABLE "resto_tables" ADD COLUMN IF NOT EXISTS "floor_y" integer;
--> statement-breakpoint
ALTER TABLE "resto_tables" ADD COLUMN IF NOT EXISTS "floor_w" integer DEFAULT 4 NOT NULL;
--> statement-breakpoint
ALTER TABLE "resto_tables" ADD COLUMN IF NOT EXISTS "floor_h" integer DEFAULT 4 NOT NULL;
--> statement-breakpoint
ALTER TABLE "resto_tables" ADD COLUMN IF NOT EXISTS "shape" varchar(10) DEFAULT 'square' NOT NULL;
--> statement-breakpoint
ALTER TABLE "resto_tables" DROP CONSTRAINT IF EXISTS "resto_tables_floor_check";
--> statement-breakpoint
ALTER TABLE "resto_tables" ADD CONSTRAINT "resto_tables_floor_check" CHECK (("floor_x" IS NULL) = ("floor_y" IS NULL) AND "floor_w" BETWEEN 3 AND 12 AND "floor_h" BETWEEN 3 AND 12 AND ("floor_x" IS NULL OR ("floor_x" >= 0 AND "floor_y" >= 0 AND "floor_x" + "floor_w" <= 24 AND "floor_y" + "floor_h" <= 60)) AND "shape" IN ('square', 'round'));
