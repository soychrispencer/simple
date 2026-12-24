-- Índices para las relaciones de SimpleSerenatas que no tenían uno.
-- Sin ellos, borrar o buscar por la fila relacionada recorre la tabla completa.
-- Si una tabla está ocupada, falla pronto y se puede reintentar, en vez de frenar a la app en marcha.
SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "serenata_group_invites_invited_by_user_fk_idx" ON "serenata_group_invites" ("invited_by_user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "serenata_group_invites_musician_fk_idx" ON "serenata_group_invites" ("musician_id") WHERE "musician_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "serenata_musician_payouts_musician_fk_idx" ON "serenata_musician_payouts" ("musician_id") WHERE "musician_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "serenata_provider_group_applications_provider_group_fk_idx" ON "serenata_provider_group_applications" ("provider_group_id") WHERE "provider_group_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "serenata_provider_group_member_invites_invited_by_user_fk_idx" ON "serenata_provider_group_member_invites" ("invited_by_user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "serenata_provider_group_member_invites_musician_fk_idx" ON "serenata_provider_group_member_invites" ("musician_id") WHERE "musician_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "serenata_provider_group_members_invited_by_user_fk_idx" ON "serenata_provider_group_members" ("invited_by_user_id") WHERE "invited_by_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "serenata_repertoire_songs_catalog_song_fk_idx" ON "serenata_repertoire_songs" ("catalog_song_id") WHERE "catalog_song_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "serenata_saved_provider_groups_provider_group_fk_idx" ON "serenata_saved_provider_groups" ("provider_group_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "serenata_service_songs_repertoire_song_fk_idx" ON "serenata_service_songs" ("repertoire_song_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "serenata_song_catalog_created_by_user_fk_idx" ON "serenata_song_catalog" ("created_by_user_id") WHERE "created_by_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "serenata_song_selections_repertoire_song_fk_idx" ON "serenata_song_selections" ("repertoire_song_id") WHERE "repertoire_song_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "serenatas_cancelled_by_fk_idx" ON "serenatas" ("cancelled_by") WHERE "cancelled_by" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "serenatas_completed_by_fk_idx" ON "serenatas" ("completed_by") WHERE "completed_by" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "serenatas_selected_service_fk_idx" ON "serenatas" ("selected_service_id") WHERE "selected_service_id" IS NOT NULL;
