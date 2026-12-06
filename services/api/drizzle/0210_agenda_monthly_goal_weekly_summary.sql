-- Meta del mes (ingresos o citas) y resumen semanal por correo para el profesional.
ALTER TABLE "agenda_professional_profiles"
  ADD COLUMN IF NOT EXISTS "monthly_goal_kind" varchar(12),
  ADD COLUMN IF NOT EXISTS "monthly_goal_target" integer,
  ADD COLUMN IF NOT EXISTS "weekly_summary_enabled" boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "weekly_summary_sent_at" timestamp;
