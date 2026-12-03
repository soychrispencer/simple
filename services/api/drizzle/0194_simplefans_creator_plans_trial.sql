ALTER TABLE fans_creator_profiles ALTER COLUMN saas_plan SET DEFAULT 'starter';
--> statement-breakpoint
ALTER TABLE fans_creator_profiles ALTER COLUMN saas_status SET DEFAULT 'pending_verification';
--> statement-breakpoint
ALTER TABLE fans_creator_profiles ALTER COLUMN saas_status TYPE varchar(25);
--> statement-breakpoint
ALTER TABLE fans_creator_profiles ALTER COLUMN storage_quota_bytes SET DEFAULT 26843545600;
--> statement-breakpoint
ALTER TABLE fans_creator_profiles ADD COLUMN IF NOT EXISTS saas_trial_started_at timestamp;
--> statement-breakpoint
ALTER TABLE fans_creator_profiles ADD COLUMN IF NOT EXISTS saas_trial_ends_at timestamp;
--> statement-breakpoint
ALTER TABLE fans_creator_profiles ADD COLUMN IF NOT EXISTS saas_trial_consumed boolean NOT NULL DEFAULT false;
--> statement-breakpoint
ALTER TABLE fans_creator_profiles ADD COLUMN IF NOT EXISTS saas_grace_ends_at timestamp;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS fans_saas_plan_configs (
  id varchar(30) PRIMARY KEY,
  name varchar(80) NOT NULL,
  price_monthly_usd integer NOT NULL,
  storage_quota_gb integer NOT NULL,
  max_file_size_mb integer NOT NULL,
  max_profiles integer NOT NULL,
  max_collabs_per_post integer NOT NULL,
  max_agency_members integer NOT NULL,
  trial_days integer NOT NULL DEFAULT 14,
  grace_days integer NOT NULL DEFAULT 5,
  custom_domain_allowed boolean NOT NULL DEFAULT false,
  co_streaming_allowed boolean NOT NULL DEFAULT false,
  updated_at timestamp NOT NULL DEFAULT now()
);
--> statement-breakpoint
INSERT INTO fans_saas_plan_configs (
  id, name, price_monthly_usd, storage_quota_gb, max_file_size_mb,
  max_profiles, max_collabs_per_post, max_agency_members,
  trial_days, grace_days, custom_domain_allowed, co_streaming_allowed
)
VALUES
  ('starter', 'Inicial', 9, 25, 100, 1, 2, 1, 14, 5, false, false),
  ('creator', 'Creador', 19, 100, 250, 3, 4, 5, 14, 5, true, true),
  ('studio', 'Estudio / Agencia', 79, 500, 500, 5, 6, 15, 14, 5, true, true)
ON CONFLICT (id) DO NOTHING;
--> statement-breakpoint
UPDATE fans_creator_profiles
SET saas_plan = 'starter',
    storage_quota_bytes = GREATEST(storage_quota_bytes, 26843545600)
WHERE saas_plan IN ('free', 'impulse');
--> statement-breakpoint
UPDATE fans_creator_profiles
SET saas_plan = 'creator',
    storage_quota_bytes = GREATEST(storage_quota_bytes, 107374182400)
WHERE saas_plan = 'pro';
--> statement-breakpoint
UPDATE fans_creator_profiles
SET saas_expires_at = COALESCE(saas_expires_at, NOW() + INTERVAL '30 days'),
    saas_grace_ends_at = COALESCE(saas_grace_ends_at, NOW() + INTERVAL '35 days')
WHERE verification_status = 'verified' AND saas_status = 'active';
