-- Sesiones grupales reservables: una o varias fechas (con repetición semanal) por servicio.
ALTER TABLE "agenda_services"
  ADD COLUMN IF NOT EXISTS "session_dates" jsonb;
--> statement-breakpoint
ALTER TABLE "agenda_services"
  ADD COLUMN IF NOT EXISTS "session_repeat_weekly" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "agenda_group_attendees"
  ADD COLUMN IF NOT EXISTS "session_starts_at" timestamp;
