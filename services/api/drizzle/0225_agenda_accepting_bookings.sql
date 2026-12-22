-- Agenda abierta o cerrada: cerrada no recibe reservas nuevas y ofrece lista de espera.
ALTER TABLE "agenda_professional_profiles"
  ADD COLUMN IF NOT EXISTS "accepting_bookings" boolean DEFAULT true NOT NULL;
