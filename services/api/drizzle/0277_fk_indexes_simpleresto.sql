-- Índices para las relaciones de SimpleResto que no tenían uno.
-- Sin ellos, borrar o buscar por la fila relacionada recorre la tabla completa.
-- Si una tabla está ocupada, falla pronto y se puede reintentar, en vez de frenar a la app en marcha.
SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_locations_created_by_user_fk_idx" ON "resto_locations" ("created_by_user_id") WHERE "created_by_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_price_rules_account_fk_idx" ON "resto_price_rules" ("account_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_categories_station_fk_idx" ON "resto_categories" ("station_id") WHERE "station_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_products_created_by_user_fk_idx" ON "resto_products" ("created_by_user_id") WHERE "created_by_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_offers_account_fk_idx" ON "resto_offers" ("account_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_product_availability_location_fk_idx" ON "resto_product_availability" ("location_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_modifier_groups_account_fk_idx" ON "resto_modifier_groups" ("account_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_modifier_options_product_fk_idx" ON "resto_modifier_options" ("product_id") WHERE "product_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_tables_account_fk_idx" ON "resto_tables" ("account_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_approval_pins_user_fk_idx" ON "resto_approval_pins" ("user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_table_calls_account_fk_idx" ON "resto_table_calls" ("account_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_table_calls_attended_by_user_fk_idx" ON "resto_table_calls" ("attended_by_user_id") WHERE "attended_by_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_push_devices_user_fk_idx" ON "resto_push_devices" ("user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_orders_account_fk_idx" ON "resto_orders" ("account_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_orders_customer_fk_idx" ON "resto_orders" ("customer_id") WHERE "customer_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_orders_discounted_by_user_fk_idx" ON "resto_orders" ("discounted_by_user_id") WHERE "discounted_by_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_orders_created_by_user_fk_idx" ON "resto_orders" ("created_by_user_id") WHERE "created_by_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_order_items_product_fk_idx" ON "resto_order_items" ("product_id") WHERE "product_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_mercadopago_accounts_connected_by_user_fk_idx" ON "resto_mercadopago_accounts" ("connected_by_user_id") WHERE "connected_by_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_shifts_account_fk_idx" ON "resto_shifts" ("account_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_shifts_opened_by_user_fk_idx" ON "resto_shifts" ("opened_by_user_id") WHERE "opened_by_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_shifts_closed_by_user_fk_idx" ON "resto_shifts" ("closed_by_user_id") WHERE "closed_by_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_payments_account_fk_idx" ON "resto_payments" ("account_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_payments_tip_user_fk_idx" ON "resto_payments" ("tip_user_id") WHERE "tip_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_payments_return_order_fk_idx" ON "resto_payments" ("return_order_id") WHERE "return_order_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_payments_created_by_user_fk_idx" ON "resto_payments" ("created_by_user_id") WHERE "created_by_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_payments_refunded_by_user_fk_idx" ON "resto_payments" ("refunded_by_user_id") WHERE "refunded_by_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_cash_movements_account_fk_idx" ON "resto_cash_movements" ("account_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_cash_movements_location_fk_idx" ON "resto_cash_movements" ("location_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_cash_movements_created_by_user_fk_idx" ON "resto_cash_movements" ("created_by_user_id") WHERE "created_by_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_uber_direct_accounts_connected_by_user_fk_idx" ON "resto_uber_direct_accounts" ("connected_by_user_id") WHERE "connected_by_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_delivery_dispatch_account_fk_idx" ON "resto_delivery_dispatch" ("account_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_delivery_dispatch_requested_by_user_fk_idx" ON "resto_delivery_dispatch" ("requested_by_user_id") WHERE "requested_by_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_fiscal_accounts_connected_by_user_fk_idx" ON "resto_fiscal_accounts" ("connected_by_user_id") WHERE "connected_by_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_fiscal_documents_account_fk_idx" ON "resto_fiscal_documents" ("account_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_stock_transfers_account_fk_idx" ON "resto_stock_transfers" ("account_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_stock_transfers_sent_by_user_fk_idx" ON "resto_stock_transfers" ("sent_by_user_id") WHERE "sent_by_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_stock_transfers_closed_by_user_fk_idx" ON "resto_stock_transfers" ("closed_by_user_id") WHERE "closed_by_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_ingredient_stock_location_fk_idx" ON "resto_ingredient_stock" ("location_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_recipe_items_option_fk_idx" ON "resto_recipe_items" ("option_id") WHERE "option_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_purchases_account_fk_idx" ON "resto_purchases" ("account_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_purchases_created_by_user_fk_idx" ON "resto_purchases" ("created_by_user_id") WHERE "created_by_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_stock_movements_purchase_fk_idx" ON "resto_stock_movements" ("purchase_id") WHERE "purchase_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_stock_movements_created_by_user_fk_idx" ON "resto_stock_movements" ("created_by_user_id") WHERE "created_by_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_ai_runs_account_fk_idx" ON "resto_ai_runs" ("account_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_ai_runs_created_by_user_fk_idx" ON "resto_ai_runs" ("created_by_user_id") WHERE "created_by_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_loyalty_entries_location_fk_idx" ON "resto_loyalty_entries" ("location_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_loyalty_entries_created_by_user_fk_idx" ON "resto_loyalty_entries" ("created_by_user_id") WHERE "created_by_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_coupons_account_fk_idx" ON "resto_coupons" ("account_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_campaigns_account_fk_idx" ON "resto_campaigns" ("account_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_campaigns_coupon_fk_idx" ON "resto_campaigns" ("coupon_id") WHERE "coupon_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_campaigns_created_by_user_fk_idx" ON "resto_campaigns" ("created_by_user_id") WHERE "created_by_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_gift_cards_location_fk_idx" ON "resto_gift_cards" ("location_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_gift_cards_created_by_user_fk_idx" ON "resto_gift_cards" ("created_by_user_id") WHERE "created_by_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_expenses_account_fk_idx" ON "resto_expenses" ("account_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_expenses_created_by_user_fk_idx" ON "resto_expenses" ("created_by_user_id") WHERE "created_by_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_credit_entries_account_fk_idx" ON "resto_credit_entries" ("account_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_credit_entries_created_by_user_fk_idx" ON "resto_credit_entries" ("created_by_user_id") WHERE "created_by_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_reservations_account_fk_idx" ON "resto_reservations" ("account_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_reservations_customer_fk_idx" ON "resto_reservations" ("customer_id") WHERE "customer_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_reservations_table_fk_idx" ON "resto_reservations" ("table_id") WHERE "table_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_reservations_created_by_user_fk_idx" ON "resto_reservations" ("created_by_user_id") WHERE "created_by_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_whatsapp_accounts_account_fk_idx" ON "resto_whatsapp_accounts" ("account_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_whatsapp_accounts_connected_by_user_fk_idx" ON "resto_whatsapp_accounts" ("connected_by_user_id") WHERE "connected_by_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_chats_account_fk_idx" ON "resto_chats" ("account_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_chats_last_order_fk_idx" ON "resto_chats" ("last_order_id") WHERE "last_order_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_chat_messages_sent_by_user_fk_idx" ON "resto_chat_messages" ("sent_by_user_id") WHERE "sent_by_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_work_shifts_account_fk_idx" ON "resto_work_shifts" ("account_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_work_shifts_created_by_user_fk_idx" ON "resto_work_shifts" ("created_by_user_id") WHERE "created_by_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_time_entries_user_fk_idx" ON "resto_time_entries" ("user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_time_entries_edited_by_user_fk_idx" ON "resto_time_entries" ("edited_by_user_id") WHERE "edited_by_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_kiosks_account_fk_idx" ON "resto_kiosks" ("account_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_channel_accounts_account_fk_idx" ON "resto_channel_accounts" ("account_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_channel_accounts_connected_by_user_fk_idx" ON "resto_channel_accounts" ("connected_by_user_id") WHERE "connected_by_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_channel_orders_account_fk_idx" ON "resto_channel_orders" ("account_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_api_keys_account_fk_idx" ON "resto_api_keys" ("account_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_api_keys_created_by_user_fk_idx" ON "resto_api_keys" ("created_by_user_id");
