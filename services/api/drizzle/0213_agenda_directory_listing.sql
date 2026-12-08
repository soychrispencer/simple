-- Mi página › Compartir: el profesional elige si su página aparece en el directorio de SimpleAgenda.
ALTER TABLE "agenda_professional_profiles"
  ADD COLUMN IF NOT EXISTS "listed_in_directory" boolean NOT NULL DEFAULT true;
