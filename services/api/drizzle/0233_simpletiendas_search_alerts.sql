-- Mejoras avanzadas SimpleTiendas: búsqueda sin tildes / tolerante a errores (unaccent + pg_trgm) y alertas reales en Guardados
CREATE EXTENSION IF NOT EXISTS unaccent;
--> statement-breakpoint

CREATE EXTENSION IF NOT EXISTS pg_trgm;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION simple_immutable_unaccent(text)
RETURNS text
LANGUAGE sql
IMMUTABLE PARALLEL SAFE
AS $$
    SELECT public.unaccent('public.unaccent', COALESCE($1, ''));
$$;
--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "tienda_products_search_trgm_idx"
    ON "tienda_products"
    USING gin (simple_immutable_unaccent(lower("title" || ' ' || COALESCE("description", ''))) gin_trgm_ops);
--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "tienda_stores_search_trgm_idx"
    ON "tienda_stores"
    USING gin (simple_immutable_unaccent(lower("display_name" || ' ' || COALESCE("bio", ''))) gin_trgm_ops);
--> statement-breakpoint

ALTER TABLE "tienda_favorites"
    ADD COLUMN IF NOT EXISTS "saved_price_clp" integer;
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "tienda_favorite_alerts" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "product_id" uuid NOT NULL REFERENCES "tienda_products"("id") ON DELETE CASCADE,
    "alert_type" varchar(24) NOT NULL,
    "old_price_clp" integer,
    "new_price_clp" integer,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "tienda_favorite_alerts_user_created_idx"
    ON "tienda_favorite_alerts" ("user_id", "created_at" DESC);
