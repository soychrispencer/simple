-- Índices para las relaciones de Plataforma, Autos y Propiedades que no tenían uno.
-- Sin ellos, borrar o buscar por la fila relacionada recorre la tabla completa.
-- Si una tabla está ocupada, falla pronto y se puede reintentar, en vez de frenar a la app en marcha.
SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "account_invitations_invited_by_user_fk_idx" ON "account_invitations" ("invited_by_user_id") WHERE "invited_by_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "account_listing_assignments_assigned_by_user_fk_idx" ON "account_listing_assignments" ("assigned_by_user_id") WHERE "assigned_by_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "account_listing_assignments_assigned_user_fk_idx" ON "account_listing_assignments" ("assigned_user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "account_listing_assignments_listing_fk_idx" ON "account_listing_assignments" ("listing_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "account_relationship_assignments_assigned_by_user_fk_idx" ON "account_relationship_assignments" ("assigned_by_user_id") WHERE "assigned_by_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "account_relationship_assignments_assigned_user_fk_idx" ON "account_relationship_assignments" ("assigned_user_id") WHERE "assigned_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "account_relationship_tasks_assigned_user_fk_idx" ON "account_relationship_tasks" ("assigned_user_id") WHERE "assigned_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "account_relationship_tasks_created_by_user_fk_idx" ON "account_relationship_tasks" ("created_by_user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "accounts_billing_address_fk_idx" ON "accounts" ("billing_address_id") WHERE "billing_address_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ad_campaigns_user_fk_idx" ON "ad_campaigns" ("user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "boost_orders_user_fk_idx" ON "boost_orders" ("user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "email_verification_tokens_user_fk_idx" ON "email_verification_tokens" ("user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "follows_followee_fk_idx" ON "follows" ("followee_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "google_ads_accounts_linked_by_fk_idx" ON "google_ads_accounts" ("linked_by") WHERE "linked_by" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "instagram_accounts_user_fk_idx" ON "instagram_accounts" ("user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "instagram_publications_instagram_account_fk_idx" ON "instagram_publications" ("instagram_account_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "instagram_publications_user_fk_idx" ON "instagram_publications" ("user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "listing_drafts_account_fk_idx" ON "listing_drafts" ("account_id") WHERE "account_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "listing_drafts_user_fk_idx" ON "listing_drafts" ("user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "message_entries_sender_user_fk_idx" ON "message_entries" ("sender_user_id") WHERE "sender_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "message_entries_thread_fk_idx" ON "message_entries" ("thread_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "message_threads_buyer_user_fk_idx" ON "message_threads" ("buyer_user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "message_threads_owner_user_fk_idx" ON "message_threads" ("owner_user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "meta_ad_campaigns_user_fk_idx" ON "meta_ad_campaigns" ("user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "mortgage_rates_updated_by_fk_idx" ON "mortgage_rates" ("updated_by") WHERE "updated_by" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "panel_usage_daily_user_fk_idx" ON "panel_usage_daily" ("user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "password_reset_tokens_user_fk_idx" ON "password_reset_tokens" ("user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "public_profiles_primary_address_fk_idx" ON "public_profiles" ("primary_address_id") WHERE "primary_address_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "public_profiles_user_fk_idx" ON "public_profiles" ("user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "relationship_notes_author_user_fk_idx" ON "relationship_notes" ("author_user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "saved_listings_listing_fk_idx" ON "saved_listings" ("listing_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_publications_account_fk_idx" ON "social_publications" ("account_id") WHERE "account_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "subscriptions_plan_fk_idx" ON "subscriptions" ("plan_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tiktok_accounts_user_fk_idx" ON "tiktok_accounts" ("user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "youtube_accounts_user_fk_idx" ON "youtube_accounts" ("user_id");
