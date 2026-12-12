-- Boleta de honorarios v1: el profesional la emite en el SII y la marca como emitida
-- en SimpleAgenda (con el número de folio, si quiere guardarlo).
ALTER TABLE "agenda_payments"
  ADD COLUMN IF NOT EXISTS "boleta_issued_at" timestamp,
  ADD COLUMN IF NOT EXISTS "boleta_number" varchar(30);
