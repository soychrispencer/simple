-- Cómo llegó el cliente y su previsión de salud (Fonasa / Isapre / Particular).
ALTER TABLE "agenda_clients"
  ADD COLUMN IF NOT EXISTS "acquisition_source" varchar(30),
  ADD COLUMN IF NOT EXISTS "health_insurance" varchar(20);

-- Lista de espera: personas que quieren una hora si se libera un cupo.
CREATE TABLE IF NOT EXISTS "agenda_waitlist_entries" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "professional_id" uuid NOT NULL REFERENCES "agenda_professional_profiles"("id"),
  "client_id" uuid REFERENCES "agenda_clients"("id") ON DELETE SET NULL,
  "client_name" varchar(160) NOT NULL,
  "client_phone" varchar(30),
  "service_id" uuid REFERENCES "agenda_services"("id") ON DELETE SET NULL,
  "preferred_days" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "preferred_time" varchar(20) NOT NULL DEFAULT 'any',
  "notes" varchar(280),
  "status" varchar(20) NOT NULL DEFAULT 'waiting',
  "contacted_at" timestamp,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "agenda_waitlist_professional_status_idx"
  ON "agenda_waitlist_entries" ("professional_id", "status");
