-- SimpleResto (Fase 22): preparaciones y traslados entre locales.
-- Una preparación (salsa, masa) es un ingrediente que se hace en la cocina: tiene existencias, costo y mínimo como
-- cualquier otro, por eso no lleva tabla propia, solo cuánto rinde su receta.
-- `resto_preparation_items`: qué lleva esa receta. `resto_recipe_items` exige un producto de la carta y sus opciones;
-- una preparación no se vende ni las tiene.
-- `resto_stock_transfers`: mercadería que salió de un local y aún no llega al otro. Los movimientos de existencias
-- son de un solo local y no pueden guardar ese estado intermedio ni lo que se perdió en el camino.
ALTER TABLE "resto_ingredients" ADD COLUMN IF NOT EXISTS "yield_quantity" numeric(16, 3);
--> statement-breakpoint
ALTER TABLE "resto_ingredients" DROP CONSTRAINT IF EXISTS "resto_ingredients_yield_check";
--> statement-breakpoint
ALTER TABLE "resto_ingredients" ADD CONSTRAINT "resto_ingredients_yield_check" CHECK ("yield_quantity" IS NULL OR "yield_quantity" > 0);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "resto_preparation_items" (
    "preparation_id" uuid NOT NULL REFERENCES "resto_ingredients"("id") ON DELETE CASCADE,
    "ingredient_id" uuid NOT NULL REFERENCES "resto_ingredients"("id") ON DELETE CASCADE,
    "quantity" numeric(16, 3) NOT NULL,
    "position" integer DEFAULT 0 NOT NULL,
    CONSTRAINT "resto_preparation_items_pk" PRIMARY KEY ("preparation_id", "ingredient_id"),
    CONSTRAINT "resto_preparation_items_check" CHECK ("quantity" > 0 AND "preparation_id" <> "ingredient_id")
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_preparation_items_ingredient_idx" ON "resto_preparation_items" ("ingredient_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "resto_stock_transfers" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "from_location_id" uuid NOT NULL REFERENCES "resto_locations"("id") ON DELETE CASCADE,
    "to_location_id" uuid NOT NULL REFERENCES "resto_locations"("id") ON DELETE CASCADE,
    "status" varchar(20) DEFAULT 'sent' NOT NULL,
    "lines" jsonb NOT NULL,
    "note" varchar(200),
    "sent_by_user_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
    "sent_at" timestamp with time zone DEFAULT now() NOT NULL,
    "closed_by_user_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
    "closed_at" timestamp with time zone,
    CONSTRAINT "resto_stock_transfers_status_check" CHECK ("status" IN ('sent', 'received', 'cancelled')),
    CONSTRAINT "resto_stock_transfers_locations_check" CHECK ("from_location_id" <> "to_location_id")
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_stock_transfers_from_idx" ON "resto_stock_transfers" ("from_location_id", "sent_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_stock_transfers_to_idx" ON "resto_stock_transfers" ("to_location_id", "sent_at");
--> statement-breakpoint
ALTER TABLE "resto_stock_movements" DROP CONSTRAINT IF EXISTS "resto_stock_movements_kind_check";
--> statement-breakpoint
ALTER TABLE "resto_stock_movements" ADD CONSTRAINT "resto_stock_movements_kind_check" CHECK ("kind" IN ('sale', 'sale_reversal', 'purchase', 'waste', 'count', 'production', 'transfer_out', 'transfer_in'));
