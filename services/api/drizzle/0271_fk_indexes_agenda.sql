-- Índices para las relaciones de SimpleAgenda que no tenían uno.
-- Sin ellos, borrar o buscar por la fila relacionada recorre la tabla completa.
-- Si una tabla está ocupada, falla pronto y se puede reintentar, en vez de frenar a la app en marcha.
SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "agenda_account_trials_started_by_user_fk_idx" ON "agenda_account_trials" ("started_by_user_id") WHERE "started_by_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "agenda_account_visits_contact_user_fk_idx" ON "agenda_account_visits" ("contact_user_id") WHERE "contact_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "agenda_account_visits_created_by_user_fk_idx" ON "agenda_account_visits" ("created_by_user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "agenda_account_visits_google_calendar_owner_user_fk_idx" ON "agenda_account_visits" ("google_calendar_owner_user_id") WHERE "google_calendar_owner_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "agenda_account_visits_listing_fk_idx" ON "agenda_account_visits" ("listing_id") WHERE "listing_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "agenda_appointments_service_fk_idx" ON "agenda_appointments" ("service_id") WHERE "service_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "agenda_auto_message_sends_client_fk_idx" ON "agenda_auto_message_sends" ("client_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "agenda_client_tag_assignments_client_fk_idx" ON "agenda_client_tag_assignments" ("client_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "agenda_consent_signatures_appointment_fk_idx" ON "agenda_consent_signatures" ("appointment_id") WHERE "appointment_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "agenda_consent_signatures_client_fk_idx" ON "agenda_consent_signatures" ("client_id") WHERE "client_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "agenda_consent_signatures_service_fk_idx" ON "agenda_consent_signatures" ("service_id") WHERE "service_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "agenda_nps_responses_client_fk_idx" ON "agenda_nps_responses" ("client_id") WHERE "client_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "agenda_payments_client_fk_idx" ON "agenda_payments" ("client_id") WHERE "client_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "agenda_professional_profiles_user_fk_idx" ON "agenda_professional_profiles" ("user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "agenda_reception_assignments_professional_fk_idx" ON "agenda_reception_assignments" ("professional_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "agenda_referrals_referee_client_fk_idx" ON "agenda_referrals" ("referee_client_id") WHERE "referee_client_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "agenda_session_notes_client_fk_idx" ON "agenda_session_notes" ("client_id") WHERE "client_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "agenda_waitlist_entries_client_fk_idx" ON "agenda_waitlist_entries" ("client_id") WHERE "client_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "agenda_waitlist_entries_service_fk_idx" ON "agenda_waitlist_entries" ("service_id") WHERE "service_id" IS NOT NULL;
