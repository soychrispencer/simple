-- Índices para las relaciones de SimpleTiendas que no tenían uno.
-- Sin ellos, borrar o buscar por la fila relacionada recorre la tabla completa.
-- Si una tabla está ocupada, falla pronto y se puede reintentar, en vez de frenar a la app en marcha.
SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tienda_boost_logs_activated_by_user_fk_idx" ON "tienda_boost_logs" ("activated_by_user_id") WHERE "activated_by_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tienda_boost_logs_product_fk_idx" ON "tienda_boost_logs" ("product_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tienda_favorite_alerts_product_fk_idx" ON "tienda_favorite_alerts" ("product_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tienda_favorites_product_fk_idx" ON "tienda_favorites" ("product_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tienda_order_items_product_fk_idx" ON "tienda_order_items" ("product_id") WHERE "product_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tienda_order_items_variant_fk_idx" ON "tienda_order_items" ("variant_id") WHERE "variant_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tienda_order_messages_sender_user_fk_idx" ON "tienda_order_messages" ("sender_user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tienda_order_messages_store_fk_idx" ON "tienda_order_messages" ("store_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tienda_orders_coupon_fk_idx" ON "tienda_orders" ("coupon_id") WHERE "coupon_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tienda_product_questions_author_user_fk_idx" ON "tienda_product_questions" ("author_user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tienda_products_account_fk_idx" ON "tienda_products" ("account_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tienda_products_collection_fk_idx" ON "tienda_products" ("collection_id") WHERE "collection_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tienda_products_created_by_user_fk_idx" ON "tienda_products" ("created_by_user_id") WHERE "created_by_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tienda_reports_order_fk_idx" ON "tienda_reports" ("order_id") WHERE "order_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tienda_reports_product_fk_idx" ON "tienda_reports" ("product_id") WHERE "product_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tienda_reports_reporter_user_fk_idx" ON "tienda_reports" ("reporter_user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tienda_reports_resolved_by_user_fk_idx" ON "tienda_reports" ("resolved_by_user_id") WHERE "resolved_by_user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tienda_reviews_buyer_user_fk_idx" ON "tienda_reviews" ("buyer_user_id");
