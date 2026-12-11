-- Publicidad en Meta: IVA incluido en lo que se cobra al profesional.
ALTER TABLE "meta_ad_campaigns"
  ADD COLUMN IF NOT EXISTS "vat_percent" integer,
  ADD COLUMN IF NOT EXISTS "vat_clp" integer DEFAULT 0 NOT NULL;
