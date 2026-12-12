-- SimpleFans: la agencia pasa a ser una entidad propia (nombre, logo y equipo).
-- Una agencia pertenece a una persona (owner_user_id) y gestiona los perfiles cuyo
-- operator_user_id es esa persona. El equipo se define una vez a nivel agencia y
-- cada acceso por creador (fans_agency_memberships) queda vinculado a esa persona.

CREATE TABLE IF NOT EXISTS "fans_agencies" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "owner_user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "name" varchar(120) NOT NULL,
    "logo_url" varchar(500),
    "created_at" timestamp DEFAULT now() NOT NULL,
    "updated_at" timestamp DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "fans_agencies_owner_idx" ON "fans_agencies" ("owner_user_id");

CREATE TABLE IF NOT EXISTS "fans_agency_team" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "agency_id" uuid NOT NULL REFERENCES "fans_agencies"("id") ON DELETE CASCADE,
    "member_user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "role" varchar(25) DEFAULT 'chatter' NOT NULL,
    "split_pct" integer DEFAULT 0 NOT NULL,
    "status" varchar(20) DEFAULT 'active' NOT NULL,
    "created_at" timestamp DEFAULT now() NOT NULL,
    "updated_at" timestamp DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "fans_agency_team_member_idx" ON "fans_agency_team" ("agency_id", "member_user_id");

ALTER TABLE "fans_agency_memberships"
    ADD COLUMN IF NOT EXISTS "agency_team_id" uuid REFERENCES "fans_agency_team"("id") ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS "fans_agency_memberships_team_idx" ON "fans_agency_memberships" ("agency_team_id");

-- Datos existentes: una agencia por cada operador que ya tiene equipo.
INSERT INTO "fans_agencies" ("owner_user_id", "name")
SELECT DISTINCT p."operator_user_id", COALESCE(NULLIF(u."name", ''), 'Mi agencia')
FROM "fans_agency_memberships" m
JOIN "fans_creator_profiles" p ON p."id" = m."creator_profile_id"
JOIN "users" u ON u."id" = p."operator_user_id"
WHERE m."member_user_id" <> p."operator_user_id"
ON CONFLICT ("owner_user_id") DO NOTHING;

-- Cada persona del equipo queda una sola vez por agencia (rol y comisión del acceso más antiguo).
INSERT INTO "fans_agency_team" ("agency_id", "member_user_id", "role", "split_pct", "status")
SELECT DISTINCT ON (a."id", m."member_user_id") a."id", m."member_user_id", m."role", m."split_pct", m."status"
FROM "fans_agency_memberships" m
JOIN "fans_creator_profiles" p ON p."id" = m."creator_profile_id"
JOIN "fans_agencies" a ON a."owner_user_id" = p."operator_user_id"
WHERE m."member_user_id" <> p."operator_user_id"
ORDER BY a."id", m."member_user_id", m."created_at"
ON CONFLICT ("agency_id", "member_user_id") DO NOTHING;

UPDATE "fans_agency_memberships" m
SET "agency_team_id" = t."id"
FROM "fans_creator_profiles" p, "fans_agencies" a, "fans_agency_team" t
WHERE p."id" = m."creator_profile_id"
  AND a."owner_user_id" = p."operator_user_id"
  AND t."agency_id" = a."id"
  AND t."member_user_id" = m."member_user_id"
  AND m."agency_team_id" IS NULL;
