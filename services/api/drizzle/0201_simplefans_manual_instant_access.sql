-- Acceso provisional: el fan accede apenas sube su comprobante; si el creador
-- rechaza el pago, el acceso se retira. Opcional por creador.
ALTER TABLE "fans_creator_profiles" ADD COLUMN IF NOT EXISTS "manual_instant_access" boolean DEFAULT false NOT NULL;
