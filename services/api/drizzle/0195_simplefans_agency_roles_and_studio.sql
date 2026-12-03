ALTER TABLE fans_creator_profiles ADD COLUMN IF NOT EXISTS extra_profile_slots integer NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE fans_messages ADD COLUMN IF NOT EXISTS sent_by_user_id uuid REFERENCES users(id) ON DELETE SET NULL;
--> statement-breakpoint
ALTER TABLE fans_messages ADD COLUMN IF NOT EXISTS sent_by_name varchar(120);
--> statement-breakpoint
ALTER TABLE fans_ledger_entries ADD COLUMN IF NOT EXISTS attributed_user_id uuid REFERENCES users(id) ON DELETE SET NULL;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS fans_studio_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  creator_profile_id uuid NOT NULL REFERENCES fans_creator_profiles(id) ON DELETE CASCADE,
  actor_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  actor_name varchar(120) NOT NULL,
  actor_role varchar(25) NOT NULL,
  action varchar(60) NOT NULL,
  summary varchar(240) NOT NULL,
  created_at timestamp NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fans_studio_audit_logs_creator_idx ON fans_studio_audit_logs(creator_profile_id, created_at);
