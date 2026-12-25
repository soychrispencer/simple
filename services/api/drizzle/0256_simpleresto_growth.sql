-- SimpleResto Fase 16 — Equipo y tótem.
--
-- Tres tablas nuevas:
--  * `resto_work_shifts`: el turno planificado de cada persona. No es `resto_shifts`, que es la caja.
--  * `resto_time_entries`: lo que de verdad trabajó. Va aparte del plan porque se puede marcar sin
--    turno, y lo planificado no debe cambiar cuando alguien llega tarde.
--  * `resto_kiosks`: cada pantalla de autoservicio. Su enlace es su credencial, y se puede renovar
--    sin tocar las demás.
--
-- `resto_orders.source` dice por dónde entró un pedido cuando el canal no basta (tótem, apps, API).

CREATE TABLE IF NOT EXISTS "resto_work_shifts" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "location_id" uuid NOT NULL REFERENCES "resto_locations"("id") ON DELETE CASCADE,
    "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "starts_at" timestamp with time zone NOT NULL,
    "ends_at" timestamp with time zone NOT NULL,
    "note" varchar(140),
    "created_by_user_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "resto_work_shifts_range_check" CHECK ("ends_at" > "starts_at" AND "ends_at" <= "starts_at" + interval '16 hours')
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_work_shifts_location_idx" ON "resto_work_shifts" ("location_id", "starts_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_work_shifts_user_idx" ON "resto_work_shifts" ("user_id", "starts_at");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "resto_time_entries" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "location_id" uuid NOT NULL REFERENCES "resto_locations"("id") ON DELETE CASCADE,
    "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "started_at" timestamp with time zone NOT NULL,
    "ended_at" timestamp with time zone,
    "break_started_at" timestamp with time zone,
    "break_minutes" integer DEFAULT 0 NOT NULL,
    "note" varchar(140),
    "edited_by_user_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
    "edited_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "resto_time_entries_range_check" CHECK (("ended_at" IS NULL OR "ended_at" >= "started_at") AND "break_minutes" >= 0),
    CONSTRAINT "resto_time_entries_break_check" CHECK ("break_started_at" IS NULL OR "ended_at" IS NULL)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "resto_time_entries_open_idx" ON "resto_time_entries" ("account_id", "user_id") WHERE "ended_at" IS NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_time_entries_location_idx" ON "resto_time_entries" ("location_id", "started_at");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "resto_kiosks" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "location_id" uuid NOT NULL REFERENCES "resto_locations"("id") ON DELETE CASCADE,
    "name" varchar(40) NOT NULL,
    "public_token" varchar(32) NOT NULL,
    "last_seen_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "resto_kiosks_token_idx" ON "resto_kiosks" ("public_token");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_kiosks_location_idx" ON "resto_kiosks" ("location_id");
--> statement-breakpoint
ALTER TABLE "resto_orders" ADD COLUMN IF NOT EXISTS "source" varchar(20);
--> statement-breakpoint
ALTER TABLE "resto_orders" DROP CONSTRAINT IF EXISTS "resto_orders_source_check";
--> statement-breakpoint
ALTER TABLE "resto_orders" ADD CONSTRAINT "resto_orders_source_check" CHECK ("source" IS NULL OR "source" IN ('kiosk', 'uber_eats', 'rappi', 'api'));
