-- Formación, registro sanitario, convenios de salud y galería de la página web del profesional.
ALTER TABLE "agenda_professional_profiles"
  ADD COLUMN IF NOT EXISTS "site_extras" jsonb NOT NULL DEFAULT '{}'::jsonb;
