ALTER TABLE fans_creator_profiles
    ADD COLUMN IF NOT EXISTS featured_until timestamp;
-->statement-breakpoint
CREATE INDEX IF NOT EXISTS fans_creator_profiles_featured_idx ON fans_creator_profiles(featured_until);
