-- SimpleResto T0–T2 + Core de dominio (outbox, eventos procesados, idempotencia).
CREATE TABLE IF NOT EXISTS "platform_outbox" (
  "seq" bigserial PRIMARY KEY NOT NULL,
  "event_id" uuid NOT NULL,
  "type" varchar(120) NOT NULL,
  "version" integer NOT NULL,
  "occurred_at" timestamp with time zone NOT NULL,
  "vertical" varchar(40) NOT NULL,
  "business_id" uuid NOT NULL,
  "location_id" uuid,
  "aggregate_type" varchar(60) NOT NULL,
  "aggregate_id" uuid NOT NULL,
  "actor_type" varchar(20) NOT NULL,
  "actor_id" uuid,
  "correlation_id" uuid NOT NULL,
  "causation_id" uuid,
  "payload" jsonb NOT NULL,
  "published_at" timestamp with time zone,
  "attempts" integer DEFAULT 0 NOT NULL,
  "last_error" text,
  "next_attempt_at" timestamp with time zone
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "platform_outbox_event_id_idx" ON "platform_outbox" ("event_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "platform_outbox_pending_idx" ON "platform_outbox" ("seq") WHERE "published_at" IS NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "platform_outbox_aggregate_idx" ON "platform_outbox" ("aggregate_type", "aggregate_id", "seq");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "platform_outbox_business_idx" ON "platform_outbox" ("business_id", "occurred_at");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "platform_processed_events" (
  "event_id" uuid NOT NULL,
  "handler_name" varchar(120) NOT NULL,
  "processed_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "platform_processed_events_pk" PRIMARY KEY ("event_id", "handler_name")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "platform_idempotency_keys" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "scope" varchar(200) NOT NULL,
  "key" varchar(200) NOT NULL,
  "request_hash" varchar(64) NOT NULL,
  "response_status" integer NOT NULL,
  "response_body" jsonb NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "platform_idempotency_keys_scope_key_idx" ON "platform_idempotency_keys" ("scope", "key");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "platform_idempotency_keys_created_idx" ON "platform_idempotency_keys" ("created_at");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "resto_locations" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE cascade,
  "name" varchar(120) NOT NULL,
  "business_type" varchar(40) NOT NULL,
  "country_code" varchar(2) NOT NULL,
  "currency" varchar(3) NOT NULL,
  "timezone" varchar(64) NOT NULL,
  "address_line" varchar(200),
  "phone" varchar(40),
  "settings" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "status" varchar(20) DEFAULT 'active' NOT NULL,
  "version" integer DEFAULT 1 NOT NULL,
  "created_by_user_id" uuid REFERENCES "users"("id") ON DELETE set null,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "notes" text,
  CONSTRAINT "resto_locations_status_check" CHECK ("status" IN ('active', 'archived')),
  CONSTRAINT "resto_locations_currency_check" CHECK ("currency" ~ '^[A-Z]{3}$')
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_locations_account_idx" ON "resto_locations" ("account_id", "created_at");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "resto_locations_account_name_idx" ON "resto_locations" ("account_id", lower("name")) WHERE "status" = 'active';
