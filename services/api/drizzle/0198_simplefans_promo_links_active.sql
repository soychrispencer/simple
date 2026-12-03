ALTER TABLE "fans_promo_links" ADD COLUMN IF NOT EXISTS "is_active" boolean DEFAULT true NOT NULL;
--> statement-breakpoint
UPDATE "fans_vip_passes"
SET "code" = 'PASE24EXCL', "label" = 'Pase exclusivo 24h de bienvenida'
WHERE "code" = 'PASE24VIP'
  AND NOT EXISTS (SELECT 1 FROM "fans_vip_passes" WHERE "code" = 'PASE24EXCL');
--> statement-breakpoint
UPDATE "fans_vip_passes"
SET "label" = 'Pase exclusivo 24h de bienvenida'
WHERE "label" = 'Pase VIP 24h de bienvenida';
