-- Ayudas automáticas de verificación (lectura del documento, comparación de caras, fotos reutilizadas).
ALTER TABLE "fans_creator_verifications"
  ADD COLUMN IF NOT EXISTS "auto_checks_json" jsonb;
