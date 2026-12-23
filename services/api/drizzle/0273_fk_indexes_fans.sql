-- Índices para las relaciones de SimpleFans que no tenían uno.
-- Sin ellos, borrar o buscar por la fila relacionada recorre la tabla completa.
-- Si una tabla está ocupada, falla pronto y se puede reintentar, en vez de frenar a la app en marcha.
SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fans_abuse_reports_reporter_user_fk_idx" ON "fans_abuse_reports" ("reporter_user_id") WHERE "reporter_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fans_abuse_reports_resolved_by_user_fk_idx" ON "fans_abuse_reports" ("resolved_by_user_id") WHERE "resolved_by_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fans_abuse_reports_target_post_fk_idx" ON "fans_abuse_reports" ("target_post_id") WHERE "target_post_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fans_abuse_reports_target_profile_fk_idx" ON "fans_abuse_reports" ("target_profile_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fans_agency_memberships_member_user_fk_idx" ON "fans_agency_memberships" ("member_user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fans_agency_team_member_user_fk_idx" ON "fans_agency_team" ("member_user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fans_bookmarks_post_fk_idx" ON "fans_bookmarks" ("post_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fans_checkout_orders_reviewed_by_user_fk_idx" ON "fans_checkout_orders" ("reviewed_by_user_id") WHERE "reviewed_by_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fans_collection_items_vault_item_fk_idx" ON "fans_collection_items" ("vault_item_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fans_collections_cover_vault_item_fk_idx" ON "fans_collections" ("cover_vault_item_id") WHERE "cover_vault_item_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fans_comment_likes_user_fk_idx" ON "fans_comment_likes" ("user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fans_content_unlocks_creator_profile_fk_idx" ON "fans_content_unlocks" ("creator_profile_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fans_content_unlocks_post_fk_idx" ON "fans_content_unlocks" ("post_id") WHERE "post_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fans_content_unlocks_vault_item_fk_idx" ON "fans_content_unlocks" ("vault_item_id") WHERE "vault_item_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fans_conversations_fan_user_fk_idx" ON "fans_conversations" ("fan_user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fans_creator_profiles_account_fk_idx" ON "fans_creator_profiles" ("account_id") WHERE "account_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fans_creator_profiles_twin_real_person_user_fk_idx" ON "fans_creator_profiles" ("twin_real_person_user_id") WHERE "twin_real_person_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fans_creator_verifications_applicant_user_fk_idx" ON "fans_creator_verifications" ("applicant_user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fans_creator_verifications_reviewed_by_user_fk_idx" ON "fans_creator_verifications" ("reviewed_by_user_id") WHERE "reviewed_by_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fans_custom_requests_delivered_vault_item_fk_idx" ON "fans_custom_requests" ("delivered_vault_item_id") WHERE "delivered_vault_item_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fans_custom_requests_fan_user_fk_idx" ON "fans_custom_requests" ("fan_user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fans_fan_notes_fan_user_fk_idx" ON "fans_fan_notes" ("fan_user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fans_follows_creator_profile_fk_idx" ON "fans_follows" ("creator_profile_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fans_ledger_entries_attributed_user_fk_idx" ON "fans_ledger_entries" ("attributed_user_id") WHERE "attributed_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fans_ledger_entries_beneficiary_user_fk_idx" ON "fans_ledger_entries" ("beneficiary_user_id") WHERE "beneficiary_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fans_ledger_entries_payer_user_fk_idx" ON "fans_ledger_entries" ("payer_user_id") WHERE "payer_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fans_live_messages_sender_user_fk_idx" ON "fans_live_messages" ("sender_user_id") WHERE "sender_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fans_live_rooms_co_host_profile_fk_idx" ON "fans_live_rooms" ("co_host_profile_id") WHERE "co_host_profile_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fans_live_rooms_co_host_user_fk_idx" ON "fans_live_rooms" ("co_host_user_id") WHERE "co_host_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fans_live_rooms_host_profile_fk_idx" ON "fans_live_rooms" ("host_profile_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fans_live_rooms_host_user_fk_idx" ON "fans_live_rooms" ("host_user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fans_messages_sender_user_fk_idx" ON "fans_messages" ("sender_user_id") WHERE "sender_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fans_messages_sent_by_user_fk_idx" ON "fans_messages" ("sent_by_user_id") WHERE "sent_by_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fans_messages_vault_item_fk_idx" ON "fans_messages" ("vault_item_id") WHERE "vault_item_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fans_payout_requests_creator_profile_fk_idx" ON "fans_payout_requests" ("creator_profile_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fans_payout_requests_requested_by_user_fk_idx" ON "fans_payout_requests" ("requested_by_user_id") WHERE "requested_by_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fans_post_collaborators_creator_profile_fk_idx" ON "fans_post_collaborators" ("creator_profile_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fans_post_comments_user_fk_idx" ON "fans_post_comments" ("user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fans_post_likes_user_fk_idx" ON "fans_post_likes" ("user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fans_post_media_vault_item_fk_idx" ON "fans_post_media" ("vault_item_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fans_posts_author_user_fk_idx" ON "fans_posts" ("author_user_id") WHERE "author_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fans_posts_min_tier_fk_idx" ON "fans_posts" ("min_tier_id") WHERE "min_tier_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fans_promo_links_creator_profile_fk_idx" ON "fans_promo_links" ("creator_profile_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fans_story_votes_user_fk_idx" ON "fans_story_votes" ("user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fans_studio_audit_logs_actor_user_fk_idx" ON "fans_studio_audit_logs" ("actor_user_id") WHERE "actor_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fans_subscriptions_tier_fk_idx" ON "fans_subscriptions" ("tier_id") WHERE "tier_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fans_tip_menu_items_creator_profile_fk_idx" ON "fans_tip_menu_items" ("creator_profile_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fans_user_blocks_blocked_profile_fk_idx" ON "fans_user_blocks" ("blocked_profile_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fans_vault_items_uploaded_by_user_fk_idx" ON "fans_vault_items" ("uploaded_by_user_id") WHERE "uploaded_by_user_id" IS NOT NULL;
