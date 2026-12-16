-- Modalidad por día del horario semanal: 'both' (por defecto), 'online' o 'presential'.
ALTER TABLE "agenda_availability_rules"
  ADD COLUMN IF NOT EXISTS "modality" varchar(12) DEFAULT 'both' NOT NULL;
