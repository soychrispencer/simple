-- Sala fija de videollamada y plantillas de notas propias del profesional.
ALTER TABLE "agenda_professional_profiles"
  ADD COLUMN IF NOT EXISTS "default_meeting_url" varchar(500),
  ADD COLUMN IF NOT EXISTS "note_templates" jsonb NOT NULL DEFAULT '[]'::jsonb;

-- Consentimiento informado por servicio (null = no se pide).
ALTER TABLE "agenda_services"
  ADD COLUMN IF NOT EXISTS "consent_text" text;

-- Consentimientos firmados en línea (o pendientes de firma por enlace).
CREATE TABLE IF NOT EXISTS "agenda_consent_signatures" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "professional_id" uuid NOT NULL REFERENCES "agenda_professional_profiles"("id"),
  "client_id" uuid REFERENCES "agenda_clients"("id") ON DELETE SET NULL,
  "appointment_id" uuid REFERENCES "agenda_appointments"("id") ON DELETE SET NULL,
  "service_id" uuid REFERENCES "agenda_services"("id") ON DELETE SET NULL,
  "title" varchar(200) NOT NULL,
  "body" text NOT NULL,
  "status" varchar(20) NOT NULL DEFAULT 'pending',
  "token" varchar(64) NOT NULL,
  "signer_name" varchar(160),
  "signer_rut" varchar(20),
  "signed_at" timestamp,
  "ip_address" varchar(60),
  "user_agent" varchar(500),
  "created_at" timestamp NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS "agenda_consent_signatures_token_idx"
  ON "agenda_consent_signatures" ("token");
CREATE INDEX IF NOT EXISTS "agenda_consent_signatures_client_idx"
  ON "agenda_consent_signatures" ("professional_id", "client_id");
