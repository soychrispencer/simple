-- Pago anticipado por paciente: 'required' (siempre pedir), 'exempt' (no pedir) o NULL (regla general del profesional).
ALTER TABLE "agenda_clients"
  ADD COLUMN IF NOT EXISTS "advance_payment" varchar(12);

-- Efectivo en la consulta como medio de pago visible al reservar.
ALTER TABLE "agenda_professional_profiles"
  ADD COLUMN IF NOT EXISTS "accepts_cash" boolean NOT NULL DEFAULT false;
