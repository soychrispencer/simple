-- Cada app recuerda con qué cuenta trabaja la persona. Sin elección vale su cuenta personal.
CREATE TABLE IF NOT EXISTS "user_app_accounts" (
	"user_id" uuid NOT NULL,
	"app" varchar(20) NOT NULL,
	"account_id" uuid NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "user_app_accounts_pk" PRIMARY KEY ("user_id", "app"),
	CONSTRAINT "user_app_accounts_membership_fk" FOREIGN KEY ("account_id", "user_id")
		REFERENCES "account_users" ("account_id", "user_id") ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "user_app_accounts_membership_fk_idx" ON "user_app_accounts" ("account_id", "user_id");
--> statement-breakpoint
-- Apps en que sirve la membresía. Vacío: todas (dueños).
ALTER TABLE "account_users" ADD COLUMN IF NOT EXISTS "apps" text[];
--> statement-breakpoint
UPDATE "account_users" m SET "apps" = evidence.apps
FROM (
	SELECT source.account_id, source.user_id, array_agg(DISTINCT source.app) AS apps
	FROM (
		SELECT i.account_id, u.id AS user_id, unnest(CASE WHEN i.vertical = 'propiedades' THEN ARRAY['propiedades', 'agenda'] ELSE ARRAY[i.vertical::text] END) AS app
		FROM "account_invitations" i JOIN "users" u ON lower(u.email) = lower(i.email)
		WHERE i.accepted_at IS NOT NULL
		UNION ALL
		SELECT s.account_id, s.user_id, 'tickets' FROM "ticket_staff_assignments" s
	) source
	GROUP BY source.account_id, source.user_id
) evidence
WHERE m.account_id = evidence.account_id AND m.user_id = evidence.user_id AND m.role <> 'owner' AND m.apps IS NULL;
--> statement-breakpoint
-- Quien trabajaba con un negocio lo conserva solo en las apps donde ese negocio tiene algo.
INSERT INTO "user_app_accounts" ("user_id", "app", "account_id")
SELECT m.user_id, used.app, m.account_id
FROM "account_users" m
JOIN "accounts" a ON a.id = m.account_id AND NOT a.is_personal
CROSS JOIN LATERAL (
	SELECT v.vertical AS app FROM "account_vertical_settings" v
		WHERE v.account_id = m.account_id AND v.account_kind = 'company' AND v.vertical IN ('autos', 'propiedades')
	UNION SELECT 'resto' WHERE EXISTS (SELECT 1 FROM "resto_locations" r WHERE r.account_id = m.account_id)
	UNION SELECT 'tickets' WHERE EXISTS (SELECT 1 FROM "ticket_organizers" o WHERE o.account_id = m.account_id)
	UNION SELECT 'tiendas' WHERE EXISTS (
		SELECT 1 FROM "tienda_stores" t WHERE t.account_id = m.account_id AND (
			EXISTS (SELECT 1 FROM "tienda_products" p WHERE p.store_id = t.id)
			OR NOT EXISTS (
				SELECT 1 FROM "tienda_stores" own JOIN "accounts" oa ON oa.id = own.account_id
				WHERE oa.is_personal AND oa.owner_user_id = m.user_id)))
	-- Agenda ya volvía sola a la cuenta personal: solo pasa al centro con plan o al equipo invitado.
	UNION SELECT 'agenda' WHERE m.role <> 'owner' AND EXISTS (
			SELECT 1 FROM "account_vertical_settings" v WHERE v.account_id = m.account_id AND v.vertical = 'agenda')
		OR EXISTS (
			SELECT 1 FROM "subscriptions" s WHERE s.account_id = m.account_id AND s.vertical = 'agenda' AND s.status = 'active')
) used
WHERE m.is_default AND (m.apps IS NULL OR used.app = ANY (m.apps))
ON CONFLICT ("user_id", "app") DO NOTHING;
--> statement-breakpoint
-- La cuenta de base de cada persona es siempre la personal.
UPDATE "account_users" m SET "is_default" = false
FROM "accounts" a
WHERE a.id = m.account_id AND m.is_default AND NOT a.is_personal
	AND EXISTS (
		SELECT 1 FROM "account_users" p JOIN "accounts" pa ON pa.id = p.account_id
		WHERE p.user_id = m.user_id AND pa.is_personal AND pa.owner_user_id = m.user_id);
--> statement-breakpoint
UPDATE "account_users" m SET "is_default" = true
FROM "accounts" a
WHERE a.id = m.account_id AND a.is_personal AND a.owner_user_id = m.user_id AND NOT m.is_default
	AND NOT EXISTS (SELECT 1 FROM "account_users" d WHERE d.user_id = m.user_id AND d.is_default);
