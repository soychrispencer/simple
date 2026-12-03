UPDATE fans_saas_plan_configs
SET max_profiles = 1,
    max_agency_members = 1,
    updated_at = now()
WHERE id = 'creator';
