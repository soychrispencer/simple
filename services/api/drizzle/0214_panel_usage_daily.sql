-- Medición de uso del panel: visitas por sección, día y usuario (sin datos del contenido).
CREATE TABLE IF NOT EXISTS "panel_usage_daily" (
  "day" varchar(10) NOT NULL,
  "vertical" varchar(20) NOT NULL,
  "section" varchar(120) NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "views" integer NOT NULL DEFAULT 0,
  "last_seen_at" timestamp NOT NULL DEFAULT now(),
  CONSTRAINT "panel_usage_daily_pk" PRIMARY KEY ("day", "vertical", "section", "user_id")
);
CREATE INDEX IF NOT EXISTS "panel_usage_daily_vertical_day_idx" ON "panel_usage_daily" ("vertical", "day");
