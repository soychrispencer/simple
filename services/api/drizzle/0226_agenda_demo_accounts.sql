-- Cuentas demo para presentaciones: se pueden recargar y no cuentan en las métricas.
ALTER TABLE "agenda_professional_profiles"
  ADD COLUMN IF NOT EXISTS "is_demo" boolean DEFAULT false NOT NULL;
