-- Avisos automáticos: el profesional elige qué recordatorios salen, la encuesta
-- después de la cita y mensajes por segmento (cumpleaños, sin volver, fin de pack).
ALTER TABLE "agenda_professional_profiles"
  ADD COLUMN IF NOT EXISTS "reminder_24h_enabled" boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "reminder_30min_enabled" boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "survey_auto_enabled" boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "survey_delay_hours" integer NOT NULL DEFAULT 2,
  -- { birthday: { enabled, text }, winback: { enabled, days, text }, packEnding: { enabled, text } }
  ADD COLUMN IF NOT EXISTS "auto_messages" jsonb NOT NULL DEFAULT '{}'::jsonb;

-- Cuándo salió la encuesta de la cita (null = todavía no).
ALTER TABLE "agenda_appointments"
  ADD COLUMN IF NOT EXISTS "survey_sent_at" timestamp;

-- Las citas que ya tienen encuesta creada no vuelven a recibirla.
UPDATE "agenda_appointments" a
  SET "survey_sent_at" = n."created_at"
  FROM "agenda_nps_responses" n
  WHERE n."appointment_id" = a."id" AND a."survey_sent_at" IS NULL;

-- El cliente pidió no recibir más mensajes automáticos de este profesional.
ALTER TABLE "agenda_clients"
  ADD COLUMN IF NOT EXISTS "auto_messages_opt_out_at" timestamp;

-- Un mensaje automático por cliente y motivo (ref_key: año del cumpleaños, cita o pack).
CREATE TABLE IF NOT EXISTS "agenda_auto_message_sends" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "professional_id" uuid NOT NULL REFERENCES "agenda_professional_profiles"("id") ON DELETE CASCADE,
  "client_id" uuid NOT NULL REFERENCES "agenda_clients"("id") ON DELETE CASCADE,
  "kind" varchar(20) NOT NULL,
  "ref_key" varchar(64) NOT NULL,
  "channel" varchar(20) NOT NULL DEFAULT 'email',
  "status" varchar(20) NOT NULL DEFAULT 'sent',
  "sent_at" timestamp NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS "agenda_auto_message_sends_unique_idx"
  ON "agenda_auto_message_sends" ("professional_id", "client_id", "kind", "ref_key");
CREATE INDEX IF NOT EXISTS "agenda_auto_message_sends_professional_idx"
  ON "agenda_auto_message_sends" ("professional_id", "sent_at");
