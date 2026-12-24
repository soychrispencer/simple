-- Índices para las relaciones de SimpleTickets que no tenían uno.
-- Sin ellos, borrar o buscar por la fila relacionada recorre la tabla completa.
-- Si una tabla está ocupada, falla pronto y se puede reintentar, en vez de frenar a la app en marcha.
SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_access_points_account_fk_idx" ON "ticket_access_points" ("account_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_access_requests_account_fk_idx" ON "ticket_access_requests" ("account_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_access_requests_order_fk_idx" ON "ticket_access_requests" ("order_id") WHERE "order_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_access_requests_ticket_type_fk_idx" ON "ticket_access_requests" ("ticket_type_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_addons_account_fk_idx" ON "ticket_addons" ("account_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_api_keys_created_by_user_fk_idx" ON "ticket_api_keys" ("created_by_user_id") WHERE "created_by_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_attendees_account_fk_idx" ON "ticket_attendees" ("account_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_audit_logs_actor_user_fk_idx" ON "ticket_audit_logs" ("actor_user_id") WHERE "actor_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_audit_logs_event_fk_idx" ON "ticket_audit_logs" ("event_id") WHERE "event_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_campaigns_created_by_user_fk_idx" ON "ticket_campaigns" ("created_by_user_id") WHERE "created_by_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_campaigns_event_fk_idx" ON "ticket_campaigns" ("event_id") WHERE "event_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_checkins_access_point_fk_idx" ON "ticket_checkins" ("access_point_id") WHERE "access_point_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_checkins_account_fk_idx" ON "ticket_checkins" ("account_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_checkins_operator_user_fk_idx" ON "ticket_checkins" ("operator_user_id") WHERE "operator_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_checkins_ticket_fk_idx" ON "ticket_checkins" ("ticket_id") WHERE "ticket_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_deliveries_account_fk_idx" ON "ticket_deliveries" ("account_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_event_licenses_event_fk_idx" ON "ticket_event_licenses" ("event_id") WHERE "event_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_events_created_by_user_fk_idx" ON "ticket_events" ("created_by_user_id") WHERE "created_by_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_events_organizer_fk_idx" ON "ticket_events" ("organizer_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_events_venue_fk_idx" ON "ticket_events" ("venue_id") WHERE "venue_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_favorites_event_fk_idx" ON "ticket_favorites" ("event_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_inventory_reservations_ticket_type_fk_idx" ON "ticket_inventory_reservations" ("ticket_type_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_order_addons_addon_fk_idx" ON "ticket_order_addons" ("addon_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_order_items_ticket_type_fk_idx" ON "ticket_order_items" ("ticket_type_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_orders_buyer_user_fk_idx" ON "ticket_orders" ("buyer_user_id") WHERE "buyer_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_orders_coupon_fk_idx" ON "ticket_orders" ("coupon_id") WHERE "coupon_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_orders_promoter_fk_idx" ON "ticket_orders" ("promoter_id") WHERE "promoter_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_pass_admissions_event_fk_idx" ON "ticket_pass_admissions" ("event_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_payments_account_fk_idx" ON "ticket_payments" ("account_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_promoters_account_fk_idx" ON "ticket_promoters" ("account_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_promoters_user_fk_idx" ON "ticket_promoters" ("user_id") WHERE "user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_promotions_account_fk_idx" ON "ticket_promotions" ("account_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_promotions_event_fk_idx" ON "ticket_promotions" ("event_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_refund_requests_event_fk_idx" ON "ticket_refund_requests" ("event_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_refund_requests_order_fk_idx" ON "ticket_refund_requests" ("order_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_refund_requests_resolved_by_user_fk_idx" ON "ticket_refund_requests" ("resolved_by_user_id") WHERE "resolved_by_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_refunds_account_fk_idx" ON "ticket_refunds" ("account_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_refunds_payment_fk_idx" ON "ticket_refunds" ("payment_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_refunds_requested_by_user_fk_idx" ON "ticket_refunds" ("requested_by_user_id") WHERE "requested_by_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_resale_listings_account_fk_idx" ON "ticket_resale_listings" ("account_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_resale_listings_buyer_order_fk_idx" ON "ticket_resale_listings" ("buyer_order_id") WHERE "buyer_order_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_resale_listings_seller_order_fk_idx" ON "ticket_resale_listings" ("seller_order_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_resale_listings_ticket_fk_idx" ON "ticket_resale_listings" ("ticket_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_reviews_account_fk_idx" ON "ticket_reviews" ("account_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_reviews_event_fk_idx" ON "ticket_reviews" ("event_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_seat_maps_account_fk_idx" ON "ticket_seat_maps" ("account_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_seat_maps_venue_fk_idx" ON "ticket_seat_maps" ("venue_id") WHERE "venue_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_seats_account_fk_idx" ON "ticket_seats" ("account_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_seats_order_fk_idx" ON "ticket_seats" ("order_id") WHERE "order_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_seats_seat_map_fk_idx" ON "ticket_seats" ("seat_map_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_seats_ticket_type_fk_idx" ON "ticket_seats" ("ticket_type_id") WHERE "ticket_type_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_staff_assignments_event_fk_idx" ON "ticket_staff_assignments" ("event_id") WHERE "event_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_staff_assignments_granted_by_user_fk_idx" ON "ticket_staff_assignments" ("granted_by_user_id") WHERE "granted_by_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_staff_assignments_user_fk_idx" ON "ticket_staff_assignments" ("user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_transfers_account_fk_idx" ON "ticket_transfers" ("account_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_transfers_event_fk_idx" ON "ticket_transfers" ("event_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_transfers_from_order_fk_idx" ON "ticket_transfers" ("from_order_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_waitlist_entries_account_fk_idx" ON "ticket_waitlist_entries" ("account_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_waitlist_entries_event_fk_idx" ON "ticket_waitlist_entries" ("event_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_waitlist_entries_ticket_type_fk_idx" ON "ticket_waitlist_entries" ("ticket_type_id") WHERE "ticket_type_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_wallet_movements_account_fk_idx" ON "ticket_wallet_movements" ("account_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_wallet_movements_operator_user_fk_idx" ON "ticket_wallet_movements" ("operator_user_id") WHERE "operator_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_webhook_deliveries_account_fk_idx" ON "ticket_webhook_deliveries" ("account_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tickets_account_fk_idx" ON "tickets" ("account_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tickets_attendee_fk_idx" ON "tickets" ("attendee_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tickets_order_item_fk_idx" ON "tickets" ("order_item_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tickets_seat_fk_idx" ON "tickets" ("seat_id") WHERE "seat_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tickets_ticket_type_fk_idx" ON "tickets" ("ticket_type_id");
