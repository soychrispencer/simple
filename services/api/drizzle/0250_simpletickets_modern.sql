-- SimpleTickets: funciones modernas (preventas automáticas, packs, adicionales, taquilla,
-- devoluciones parciales, reventa oficial, fila virtual, campañas, reseñas y analítica).

ALTER TABLE "ticket_events" ADD COLUMN IF NOT EXISTS "settings" jsonb DEFAULT '{}'::jsonb NOT NULL;
--> statement-breakpoint
ALTER TABLE "ticket_events" ADD COLUMN IF NOT EXISTS "series_id" uuid;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_events_series_idx" ON "ticket_events" ("series_id", "starts_at") WHERE "series_id" IS NOT NULL;
--> statement-breakpoint
ALTER TABLE "ticket_types" ADD COLUMN IF NOT EXISTS "price_phases" jsonb DEFAULT '[]'::jsonb NOT NULL;
--> statement-breakpoint
ALTER TABLE "ticket_types" ADD COLUMN IF NOT EXISTS "admits_per_unit" integer DEFAULT 1 NOT NULL;
--> statement-breakpoint
ALTER TABLE "ticket_orders" ADD COLUMN IF NOT EXISTS "refunded_amount" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE "ticket_orders" ADD COLUMN IF NOT EXISTS "channel" varchar(20) DEFAULT 'online' NOT NULL;
--> statement-breakpoint
ALTER TABLE "ticket_orders" ADD COLUMN IF NOT EXISTS "traffic_source" varchar(60);
--> statement-breakpoint
UPDATE "ticket_orders" SET "refunded_amount" = "total_amount" WHERE "status" = 'refunded' AND "refunded_amount" = 0;
--> statement-breakpoint
ALTER TABLE "tickets" ADD COLUMN IF NOT EXISTS "is_inside" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "tickets" ADD COLUMN IF NOT EXISTS "last_movement_at" timestamp with time zone;
--> statement-breakpoint
UPDATE "tickets" SET "is_inside" = true, "last_movement_at" = "checked_in_at" WHERE "status" = 'used' AND "last_movement_at" IS NULL AND "checked_in_at" IS NOT NULL;
--> statement-breakpoint
ALTER TABLE "ticket_refunds" ADD COLUMN IF NOT EXISTS "ticket_ids" jsonb DEFAULT '[]'::jsonb NOT NULL;
--> statement-breakpoint
ALTER TABLE "ticket_organizers" ADD COLUMN IF NOT EXISTS "meta_pixel_id" varchar(40);
--> statement-breakpoint
ALTER TABLE "ticket_organizers" ADD COLUMN IF NOT EXISTS "ga_measurement_id" varchar(40);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "ticket_addons" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "event_id" uuid NOT NULL REFERENCES "ticket_events"("id") ON DELETE CASCADE,
    "name" varchar(120) NOT NULL,
    "description" text DEFAULT '' NOT NULL,
    "price_amount" integer DEFAULT 0 NOT NULL,
    "stock" integer,
    "sold_count" integer DEFAULT 0 NOT NULL,
    "reserved_count" integer DEFAULT 0 NOT NULL,
    "max_per_order" integer DEFAULT 10 NOT NULL,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "ticket_addons_inventory_check" CHECK ("price_amount" >= 0 AND "sold_count" >= 0 AND "reserved_count" >= 0 AND ("stock" IS NULL OR "sold_count" + "reserved_count" <= "stock"))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_addons_event_idx" ON "ticket_addons" ("event_id", "sort_order");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "ticket_order_addons" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "order_id" uuid NOT NULL REFERENCES "ticket_orders"("id") ON DELETE CASCADE,
    "addon_id" uuid NOT NULL REFERENCES "ticket_addons"("id") ON DELETE RESTRICT,
    "name_snapshot" varchar(120) NOT NULL,
    "quantity" integer NOT NULL,
    "redeemed_quantity" integer DEFAULT 0 NOT NULL,
    "unit_price" integer NOT NULL,
    "subtotal_amount" integer NOT NULL,
    "status" varchar(20) DEFAULT 'reserved' NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "ticket_order_addons_qty_check" CHECK ("quantity" > 0 AND "redeemed_quantity" >= 0 AND "redeemed_quantity" <= "quantity"),
    CONSTRAINT "ticket_order_addons_status_check" CHECK ("status" IN ('reserved', 'confirmed', 'released', 'refunded'))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_order_addons_order_idx" ON "ticket_order_addons" ("order_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "ticket_refund_requests" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "event_id" uuid NOT NULL REFERENCES "ticket_events"("id") ON DELETE CASCADE,
    "order_id" uuid NOT NULL REFERENCES "ticket_orders"("id") ON DELETE CASCADE,
    "ticket_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
    "reason" text NOT NULL,
    "status" varchar(20) DEFAULT 'pending' NOT NULL,
    "response_note" text,
    "resolved_by_user_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "resolved_at" timestamp with time zone,
    CONSTRAINT "ticket_refund_requests_status_check" CHECK ("status" IN ('pending', 'processing', 'approved', 'rejected'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "ticket_refund_requests_open_idx" ON "ticket_refund_requests" ("order_id") WHERE "status" IN ('pending', 'processing');
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_refund_requests_account_idx" ON "ticket_refund_requests" ("account_id", "status", "created_at");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "ticket_resale_listings" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "event_id" uuid NOT NULL REFERENCES "ticket_events"("id") ON DELETE CASCADE,
    "ticket_id" uuid NOT NULL REFERENCES "tickets"("id") ON DELETE CASCADE,
    "seller_order_id" uuid NOT NULL REFERENCES "ticket_orders"("id") ON DELETE CASCADE,
    "buyer_order_id" uuid REFERENCES "ticket_orders"("id") ON DELETE SET NULL,
    "price_amount" integer NOT NULL,
    "status" varchar(20) DEFAULT 'active' NOT NULL,
    "refund_status" varchar(20),
    "reserved_until" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "sold_at" timestamp with time zone,
    CONSTRAINT "ticket_resale_listings_status_check" CHECK ("status" IN ('active', 'reserved', 'sold', 'cancelled'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "ticket_resale_open_ticket_idx" ON "ticket_resale_listings" ("ticket_id") WHERE "status" IN ('active', 'reserved');
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_resale_event_idx" ON "ticket_resale_listings" ("event_id", "status");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "ticket_queue_entries" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "event_id" uuid NOT NULL REFERENCES "ticket_events"("id") ON DELETE CASCADE,
    "token_hash" varchar(64) NOT NULL,
    "position" bigserial NOT NULL,
    "status" varchar(20) DEFAULT 'waiting' NOT NULL,
    "last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
    "admitted_until" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "ticket_queue_entries_status_check" CHECK ("status" IN ('waiting', 'admitted', 'done'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "ticket_queue_token_idx" ON "ticket_queue_entries" ("token_hash");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_queue_event_idx" ON "ticket_queue_entries" ("event_id", "status", "position");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "ticket_campaigns" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "event_id" uuid REFERENCES "ticket_events"("id") ON DELETE CASCADE,
    "kind" varchar(20) DEFAULT 'attendees' NOT NULL,
    "audience" varchar(30) NOT NULL,
    "subject" varchar(160) NOT NULL,
    "body" text NOT NULL,
    "status" varchar(20) DEFAULT 'sending' NOT NULL,
    "created_by_user_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "finished_at" timestamp with time zone,
    CONSTRAINT "ticket_campaigns_kind_check" CHECK ("kind" IN ('attendees', 'marketing', 'new_event'))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_campaigns_account_idx" ON "ticket_campaigns" ("account_id", "created_at");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "ticket_campaign_recipients" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "campaign_id" uuid NOT NULL REFERENCES "ticket_campaigns"("id") ON DELETE CASCADE,
    "email" varchar(255) NOT NULL,
    "name" varchar(240) DEFAULT '' NOT NULL,
    "status" varchar(20) DEFAULT 'queued' NOT NULL,
    "error_message" text,
    "sent_at" timestamp with time zone
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "ticket_campaign_recipients_unique_idx" ON "ticket_campaign_recipients" ("campaign_id", lower("email"));
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_campaign_recipients_queue_idx" ON "ticket_campaign_recipients" ("status") WHERE "status" = 'queued';
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "ticket_email_optouts" (
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "email" varchar(255) NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "ticket_email_optouts_pk" PRIMARY KEY ("account_id", "email")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "ticket_follows" (
    "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "organizer_id" uuid NOT NULL REFERENCES "ticket_organizers"("id") ON DELETE CASCADE,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "ticket_follows_pk" PRIMARY KEY ("user_id", "organizer_id")
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_follows_organizer_idx" ON "ticket_follows" ("organizer_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "ticket_favorites" (
    "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "event_id" uuid NOT NULL REFERENCES "ticket_events"("id") ON DELETE CASCADE,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "ticket_favorites_pk" PRIMARY KEY ("user_id", "event_id")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "ticket_reviews" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "event_id" uuid NOT NULL REFERENCES "ticket_events"("id") ON DELETE CASCADE,
    "organizer_id" uuid NOT NULL REFERENCES "ticket_organizers"("id") ON DELETE CASCADE,
    "order_id" uuid NOT NULL REFERENCES "ticket_orders"("id") ON DELETE CASCADE,
    "author_name" varchar(140) NOT NULL,
    "rating" integer NOT NULL,
    "comment" text DEFAULT '' NOT NULL,
    "reply" text,
    "replied_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "ticket_reviews_rating_check" CHECK ("rating" BETWEEN 1 AND 5)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "ticket_reviews_order_idx" ON "ticket_reviews" ("order_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_reviews_organizer_idx" ON "ticket_reviews" ("organizer_id", "created_at");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "ticket_event_daily_stats" (
    "event_id" uuid NOT NULL REFERENCES "ticket_events"("id") ON DELETE CASCADE,
    "day" date NOT NULL,
    "source" varchar(60) DEFAULT 'directo' NOT NULL,
    "views" integer DEFAULT 0 NOT NULL,
    "checkout_starts" integer DEFAULT 0 NOT NULL,
    CONSTRAINT "ticket_event_daily_stats_pk" PRIMARY KEY ("event_id", "day", "source")
);
