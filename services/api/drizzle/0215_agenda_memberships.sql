-- Membresías mensuales: un pack que renueva sus sesiones cada mes y deja el cobro del mes en «Por cobrar».
ALTER TABLE "agenda_packs"
  ADD COLUMN IF NOT EXISTS "kind" varchar(12) NOT NULL DEFAULT 'pack';
ALTER TABLE "agenda_client_packs"
  ADD COLUMN IF NOT EXISTS "kind" varchar(12) NOT NULL DEFAULT 'pack',
  ADD COLUMN IF NOT EXISTS "monthly_price" numeric(10, 2),
  ADD COLUMN IF NOT EXISTS "period_started_at" timestamp,
  ADD COLUMN IF NOT EXISTS "renews_at" timestamp;
CREATE INDEX IF NOT EXISTS "agenda_client_packs_renews_idx" ON "agenda_client_packs" ("renews_at") WHERE "kind" = 'membership';
