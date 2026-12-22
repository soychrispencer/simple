-- SimpleResto (Fase 16): llaves para conectar otros sistemas y asistentes de IA.
-- `resto_api_keys`: el Core no tiene llaves de API; sus sesiones son de personas y
-- abren toda la cuenta. Aquí cada llave abre un solo local y solo lo que se eligió.
-- Se guarda su huella, no la llave.
CREATE TABLE IF NOT EXISTS "resto_api_keys" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "location_id" uuid NOT NULL REFERENCES "resto_locations"("id") ON DELETE CASCADE,
    "name" varchar(60) NOT NULL,
    "prefix" varchar(16) NOT NULL,
    "key_hash" varchar(64) NOT NULL,
    "scopes" jsonb DEFAULT '[]'::jsonb NOT NULL,
    "created_by_user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "last_used_at" timestamp with time zone,
    "revoked_at" timestamp with time zone
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "resto_api_keys_hash_idx" ON "resto_api_keys" ("key_hash");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_api_keys_location_idx" ON "resto_api_keys" ("location_id");
