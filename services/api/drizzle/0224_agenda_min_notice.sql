-- Anticipación mínima (en horas) con la que un cliente puede reservar. 0 = sin mínimo.
ALTER TABLE "agenda_professional_profiles"
  ADD COLUMN IF NOT EXISTS "min_notice_hours" integer DEFAULT 0 NOT NULL;
