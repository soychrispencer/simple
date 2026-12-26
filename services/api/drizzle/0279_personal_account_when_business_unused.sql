-- Un negocio propio que nunca se configuró en la app no queda como cuenta activa: se vuelve a la personal.
DELETE FROM "user_app_accounts" c
USING "accounts" a
WHERE a.id = c.account_id AND NOT a.is_personal AND a.owner_user_id = c.user_id
	AND (
		(c.app IN ('autos', 'propiedades')
			AND NOT EXISTS (
				SELECT 1 FROM "account_vertical_settings" v
				WHERE v.account_id = c.account_id AND v.vertical = c.app AND v.account_kind = 'company' AND v.onboarding_completed_at IS NOT NULL)
			AND NOT EXISTS (
				SELECT 1 FROM "listings" l WHERE l.account_id = c.account_id AND l.vertical::text = c.app))
		OR (c.app = 'agenda' AND NOT EXISTS (
			SELECT 1 FROM "subscriptions" s WHERE s.account_id = c.account_id AND s.vertical = 'agenda' AND s.status = 'active'))
	);
