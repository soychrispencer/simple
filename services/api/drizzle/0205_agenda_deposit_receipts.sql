-- Seña al reservar: en vez del pago anticipado completo, el profesional puede pedir
-- solo una parte (porcentaje o monto fijo). El resto se paga en la cita.
ALTER TABLE "agenda_professional_profiles"
  ADD COLUMN IF NOT EXISTS "advance_payment_mode" varchar(10) NOT NULL DEFAULT 'full',
  ADD COLUMN IF NOT EXISTS "deposit_type" varchar(10) NOT NULL DEFAULT 'percent',
  ADD COLUMN IF NOT EXISTS "deposit_value" integer NOT NULL DEFAULT 30,
  ADD COLUMN IF NOT EXISTS "deposit_no_show_policy" varchar(12) NOT NULL DEFAULT 'forfeit',
  -- RUT del profesional para certificados y comprobantes de reembolso.
  ADD COLUMN IF NOT EXISTS "professional_rut" varchar(20);

-- Monto de la seña pedida al reservar (null = se pidió el total o no se pidió pago).
ALTER TABLE "agenda_appointments"
  ADD COLUMN IF NOT EXISTS "deposit_amount" decimal(10, 2);
