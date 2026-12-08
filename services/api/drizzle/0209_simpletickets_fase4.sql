-- SimpleTickets Fase 4 — Mapas de asientos, lista de espera, transferencias, API pública y webhooks salientes
CREATE TABLE IF NOT EXISTS "ticket_seat_maps" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "venue_id" uuid REFERENCES "ticket_venues"("id") ON DELETE SET NULL,
    "event_id" uuid NOT NULL REFERENCES "ticket_events"("id") ON DELETE CASCADE,
    "name" varchar(140) NOT NULL,
    "layout" jsonb DEFAULT '{}'::jsonb NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "ticket_seat_maps_event_unique_idx" ON "ticket_seat_maps" ("event_id");
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "ticket_seats" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "event_id" uuid NOT NULL REFERENCES "ticket_events"("id") ON DELETE CASCADE,
    "seat_map_id" uuid NOT NULL REFERENCES "ticket_seat_maps"("id") ON DELETE CASCADE,
    "ticket_type_id" uuid REFERENCES "ticket_types"("id") ON DELETE SET NULL,
    "section" varchar(80) NOT NULL,
    "row_label" varchar(20) NOT NULL,
    "seat_number" varchar(20) NOT NULL,
    "label" varchar(80) NOT NULL,
    "pos_x" integer DEFAULT 0 NOT NULL,
    "pos_y" integer DEFAULT 0 NOT NULL,
    "status" varchar(20) DEFAULT 'available' NOT NULL,
    "order_id" uuid REFERENCES "ticket_orders"("id") ON DELETE SET NULL,
    "reserved_until" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "ticket_seats_status_check" CHECK ("status" IN ('available', 'reserved', 'sold', 'blocked'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "ticket_seats_event_label_unique_idx" ON "ticket_seats" ("event_id", lower("label"));
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_seats_event_status_idx" ON "ticket_seats" ("event_id", "status");
--> statement-breakpoint

ALTER TABLE "tickets" ADD COLUMN IF NOT EXISTS "seat_id" uuid REFERENCES "ticket_seats"("id") ON DELETE SET NULL;
--> statement-breakpoint
ALTER TABLE "tickets" ADD COLUMN IF NOT EXISTS "seat_label" varchar(80);
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "ticket_waitlist_entries" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "event_id" uuid NOT NULL REFERENCES "ticket_events"("id") ON DELETE CASCADE,
    "ticket_type_id" uuid REFERENCES "ticket_types"("id") ON DELETE SET NULL,
    "email" varchar(255) NOT NULL,
    "full_name" varchar(160) NOT NULL,
    "phone" varchar(40),
    "quantity" integer DEFAULT 1 NOT NULL,
    "status" varchar(20) DEFAULT 'waiting' NOT NULL,
    "notified_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "ticket_waitlist_status_check" CHECK ("status" IN ('waiting', 'notified', 'converted', 'cancelled'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "ticket_waitlist_event_email_waiting_idx" ON "ticket_waitlist_entries" ("event_id", lower("email")) WHERE "status" = 'waiting';
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "ticket_transfers" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "event_id" uuid NOT NULL REFERENCES "ticket_events"("id") ON DELETE CASCADE,
    "ticket_id" uuid NOT NULL REFERENCES "tickets"("id") ON DELETE CASCADE,
    "from_order_id" uuid NOT NULL REFERENCES "ticket_orders"("id") ON DELETE CASCADE,
    "from_email" varchar(255) NOT NULL,
    "from_name" varchar(160) NOT NULL,
    "to_email" varchar(255) NOT NULL,
    "to_name" varchar(160) NOT NULL,
    "status" varchar(20) DEFAULT 'completed' NOT NULL,
    "transferred_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_transfers_ticket_idx" ON "ticket_transfers" ("ticket_id", "transferred_at");
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "ticket_api_keys" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "name" varchar(120) NOT NULL,
    "key_prefix" varchar(24) NOT NULL,
    "key_hash" varchar(64) NOT NULL,
    "scopes" jsonb DEFAULT '["read:events","read:orders","read:attendees"]'::jsonb NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "last_used_at" timestamp with time zone,
    "created_by_user_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "ticket_api_keys_hash_unique_idx" ON "ticket_api_keys" ("key_hash");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_api_keys_account_idx" ON "ticket_api_keys" ("account_id", "is_active");
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "ticket_webhook_endpoints" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "url" text NOT NULL,
    "secret_encrypted" text NOT NULL,
    "events" jsonb DEFAULT '["order.paid","ticket.checked_in","ticket.transferred","event.cancelled"]'::jsonb NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "last_status_code" integer,
    "last_delivered_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_webhook_endpoints_account_idx" ON "ticket_webhook_endpoints" ("account_id", "is_active");
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "ticket_webhook_deliveries" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "endpoint_id" uuid NOT NULL REFERENCES "ticket_webhook_endpoints"("id") ON DELETE CASCADE,
    "event_name" varchar(60) NOT NULL,
    "payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
    "response_status" integer,
    "status" varchar(20) DEFAULT 'sent' NOT NULL,
    "error_message" text,
    "delivered_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_webhook_deliveries_endpoint_idx" ON "ticket_webhook_deliveries" ("endpoint_id", "delivered_at");
