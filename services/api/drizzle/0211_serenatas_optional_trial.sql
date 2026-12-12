-- SimpleSerenatas: Gratis permanente + prueba Pro opcional de 14 días.
-- La prueba ya no empieza al crear el perfil: trial_ends_at queda vacío hasta que se active.
ALTER TABLE "serenata_musicians" ALTER COLUMN "trial_ends_at" DROP NOT NULL;
ALTER TABLE "serenata_musicians" ALTER COLUMN "trial_ends_at" DROP DEFAULT;
ALTER TABLE "serenata_owners" ALTER COLUMN "trial_ends_at" DROP NOT NULL;
