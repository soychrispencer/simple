-- SimpleTickets foundation schema (0208)
-- Isolated relational domain linked to Simple Core users and accounts.

CREATE TABLE IF NOT EXISTS "ticket_organizers" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "slug" varchar(100) NOT NULL,
    "display_name" varchar(160) NOT NULL,
    "bio" text,
    "logo_url" varchar(500),
    "contact_email" varchar(255),
    "support_email" varchar(255),
    "contact_phone" varchar(40),
    "whatsapp" varchar(40),
    "legal_name" varchar(200),
    "tax_id" varchar(20),
    "timezone" varchar(50) DEFAULT 'America/Santiago' NOT NULL,
    "is_default" boolean DEFAULT true NOT NULL,
    "is_published" boolean DEFAULT true NOT NULL,
    "mp_access_token" text,
    "mp_public_key" varchar(255),
    "mp_user_id" varchar(100),
    "mp_refresh_token" text,
    "mp_token_expires_at" timestamp with time zone,
    "mp_connected_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "ticket_organizers_slug_unique_idx" ON "ticket_organizers" ("slug");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_organizers_account_idx" ON "ticket_organizers" ("account_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "ticket_organizers_default_account_idx" ON "ticket_organizers" ("account_id") WHERE "is_default";
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "ticket_venues" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "name" varchar(180) NOT NULL,
    "address_line" varchar(255) NOT NULL,
    "commune_id" varchar(60),
    "commune_name" varchar(120),
    "region_id" varchar(60),
    "region_name" varchar(120),
    "country_code" varchar(3) DEFAULT 'CL' NOT NULL,
    "latitude" numeric(10, 7),
    "longitude" numeric(10, 7),
    "capacity" integer,
    "access_notes" text,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_venues_account_idx" ON "ticket_venues" ("account_id");
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "ticket_events" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "organizer_id" uuid NOT NULL REFERENCES "ticket_organizers"("id") ON DELETE RESTRICT,
    "venue_id" uuid REFERENCES "ticket_venues"("id") ON DELETE SET NULL,
    "created_by_user_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
    "slug" varchar(160) NOT NULL,
    "title" varchar(200) NOT NULL,
    "description" text,
    "attendee_info" text,
    "refund_policy_text" text,
    "cover_image_url" varchar(500),
    "secondary_image_url" varchar(500),
    "gallery_image_urls" jsonb DEFAULT '[]'::jsonb NOT NULL,
    "category" varchar(60) DEFAULT 'music' NOT NULL,
    "categories" jsonb DEFAULT '["music"]'::jsonb NOT NULL,
    "modality" varchar(20) DEFAULT 'in_person' NOT NULL,
    "online_access_mode" varchar(30),
    "online_access_url" varchar(500),
    "starts_at" timestamp with time zone NOT NULL,
    "ends_at" timestamp with time zone NOT NULL,
    "timezone" varchar(50) DEFAULT 'America/Santiago' NOT NULL,
    "sales_start_at" timestamp with time zone,
    "sales_end_at" timestamp with time zone,
    "venue_name" varchar(180) NOT NULL,
    "venue_address" varchar(255) NOT NULL,
    "venue_commune" varchar(120),
    "venue_region" varchar(120),
    "total_capacity" integer,
    "max_tickets_per_order" integer DEFAULT 10 NOT NULL,
    "min_age" integer,
    "visibility" varchar(20) DEFAULT 'public' NOT NULL,
    "invite_code_hash" varchar(128),
    "currency" varchar(10) DEFAULT 'CLP' NOT NULL,
    "legal_organizer_snapshot" jsonb,
    "status" varchar(25) DEFAULT 'draft' NOT NULL,
    "published_at" timestamp with time zone,
    "cancelled_at" timestamp with time zone,
    "cancellation_reason" text,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "ticket_events_status_check" CHECK ("status" IN ('draft', 'scheduled', 'published', 'sales_paused', 'sold_out', 'completed', 'cancelled')),
    CONSTRAINT "ticket_events_visibility_check" CHECK ("visibility" IN ('public', 'private', 'invite_only')),
    CONSTRAINT "ticket_events_modality_check" CHECK ("modality" IN ('in_person', 'online', 'hybrid'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "ticket_events_slug_unique_idx" ON "ticket_events" ("slug");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_events_account_status_idx" ON "ticket_events" ("account_id", "status", "starts_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_events_public_discovery_idx" ON "ticket_events" ("status", "visibility", "starts_at");
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "ticket_types" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "event_id" uuid NOT NULL REFERENCES "ticket_events"("id") ON DELETE CASCADE,
    "name" varchar(120) NOT NULL,
    "description" text DEFAULT '' NOT NULL,
    "kind" varchar(20) DEFAULT 'paid' NOT NULL,
    "price_amount" integer DEFAULT 0 NOT NULL,
    "currency" varchar(10) DEFAULT 'CLP' NOT NULL,
    "quota" integer NOT NULL,
    "sold_count" integer DEFAULT 0 NOT NULL,
    "reserved_count" integer DEFAULT 0 NOT NULL,
    "min_per_order" integer DEFAULT 1 NOT NULL,
    "max_per_order" integer DEFAULT 10 NOT NULL,
    "sales_start_at" timestamp with time zone,
    "sales_end_at" timestamp with time zone,
    "visibility" varchar(20) DEFAULT 'public' NOT NULL,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "ticket_types_price_nonneg_check" CHECK ("price_amount" >= 0),
    CONSTRAINT "ticket_types_inventory_invariant_check" CHECK ("quota" >= 0 AND "sold_count" >= 0 AND "reserved_count" >= 0 AND ("sold_count" + "reserved_count") <= "quota"),
    CONSTRAINT "ticket_types_kind_check" CHECK ("kind" IN ('paid', 'free', 'invitation', 'courtesy'))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_types_event_sort_idx" ON "ticket_types" ("event_id", "sort_order");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_types_account_idx" ON "ticket_types" ("account_id");
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "ticket_coupons" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "event_id" uuid REFERENCES "ticket_events"("id") ON DELETE CASCADE,
    "code" varchar(64) NOT NULL,
    "description" text,
    "discount_type" varchar(20) DEFAULT 'percent' NOT NULL,
    "discount_value" integer NOT NULL,
    "max_uses" integer,
    "used_count" integer DEFAULT 0 NOT NULL,
    "min_order_amount" integer DEFAULT 0 NOT NULL,
    "applicable_ticket_type_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
    "starts_at" timestamp with time zone,
    "ends_at" timestamp with time zone,
    "is_active" boolean DEFAULT true NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "ticket_coupons_account_code_unique_idx" ON "ticket_coupons" ("account_id", lower("code"));
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_coupons_event_idx" ON "ticket_coupons" ("event_id");
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "ticket_promotions" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "event_id" uuid NOT NULL REFERENCES "ticket_events"("id") ON DELETE CASCADE,
    "name" varchar(140) NOT NULL,
    "kind" varchar(30) DEFAULT 'discount' NOT NULL,
    "config" jsonb DEFAULT '{}'::jsonb NOT NULL,
    "starts_at" timestamp with time zone,
    "ends_at" timestamp with time zone,
    "is_active" boolean DEFAULT true NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "ticket_promoters" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "event_id" uuid NOT NULL REFERENCES "ticket_events"("id") ON DELETE CASCADE,
    "user_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
    "name" varchar(140) NOT NULL,
    "email" varchar(255),
    "code" varchar(64) NOT NULL,
    "notes" text,
    "is_active" boolean DEFAULT true NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "ticket_promoters_event_code_unique_idx" ON "ticket_promoters" ("event_id", lower("code"));
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "ticket_orders" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "public_id" varchar(32) NOT NULL,
    "access_token_hash" varchar(64) NOT NULL,
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "event_id" uuid NOT NULL REFERENCES "ticket_events"("id") ON DELETE RESTRICT,
    "buyer_user_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
    "buyer_first_name" varchar(120) NOT NULL,
    "buyer_last_name" varchar(120) NOT NULL,
    "buyer_email" varchar(255) NOT NULL,
    "buyer_phone" varchar(40),
    "buyer_extra_data" jsonb DEFAULT '{}'::jsonb NOT NULL,
    "marketing_opt_in" boolean DEFAULT false NOT NULL,
    "privacy_accepted_at" timestamp with time zone DEFAULT now() NOT NULL,
    "coupon_id" uuid REFERENCES "ticket_coupons"("id") ON DELETE SET NULL,
    "promoter_id" uuid REFERENCES "ticket_promoters"("id") ON DELETE SET NULL,
    "subtotal_amount" integer NOT NULL,
    "discount_amount" integer DEFAULT 0 NOT NULL,
    "platform_fee_amount" integer DEFAULT 0 NOT NULL,
    "total_amount" integer NOT NULL,
    "currency" varchar(10) DEFAULT 'CLP' NOT NULL,
    "status" varchar(30) DEFAULT 'pending' NOT NULL,
    "idempotency_key" varchar(120) NOT NULL,
    "expires_at" timestamp with time zone,
    "paid_at" timestamp with time zone,
    "refunded_at" timestamp with time zone,
    "cancelled_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "ticket_orders_zero_platform_fee_check" CHECK ("platform_fee_amount" = 0),
    CONSTRAINT "ticket_orders_status_check" CHECK ("status" IN ('pending', 'awaiting_payment', 'paid', 'payment_pending', 'payment_review', 'refund_pending', 'failed', 'expired', 'partially_refunded', 'refunded', 'cancelled'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "ticket_orders_public_id_unique_idx" ON "ticket_orders" ("public_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "ticket_orders_event_idempotency_unique_idx" ON "ticket_orders" ("event_id", "idempotency_key");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_orders_account_created_idx" ON "ticket_orders" ("account_id", "created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_orders_event_status_idx" ON "ticket_orders" ("event_id", "status");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_orders_buyer_email_idx" ON "ticket_orders" ("buyer_email");
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "ticket_order_items" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "order_id" uuid NOT NULL REFERENCES "ticket_orders"("id") ON DELETE CASCADE,
    "ticket_type_id" uuid NOT NULL REFERENCES "ticket_types"("id") ON DELETE RESTRICT,
    "ticket_type_name_snapshot" varchar(120) NOT NULL,
    "quantity" integer NOT NULL,
    "unit_price" integer NOT NULL,
    "discount_amount" integer DEFAULT 0 NOT NULL,
    "subtotal_amount" integer NOT NULL,
    CONSTRAINT "ticket_order_items_qty_check" CHECK ("quantity" > 0)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_order_items_order_idx" ON "ticket_order_items" ("order_id");
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "ticket_inventory_reservations" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "order_id" uuid NOT NULL REFERENCES "ticket_orders"("id") ON DELETE CASCADE,
    "ticket_type_id" uuid NOT NULL REFERENCES "ticket_types"("id") ON DELETE CASCADE,
    "quantity" integer NOT NULL,
    "status" varchar(20) DEFAULT 'active' NOT NULL,
    "expires_at" timestamp with time zone NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "released_at" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_inventory_reservations_order_idx" ON "ticket_inventory_reservations" ("order_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_inventory_reservations_active_expiry_idx" ON "ticket_inventory_reservations" ("status", "expires_at") WHERE "status" = 'active';
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "ticket_payments" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "order_id" uuid NOT NULL REFERENCES "ticket_orders"("id") ON DELETE CASCADE,
    "provider" varchar(30) NOT NULL,
    "provider_preference_id" varchar(255),
    "provider_payment_id" varchar(255),
    "provider_merchant_order_id" varchar(255),
    "checkout_url" text,
    "amount" integer NOT NULL,
    "provider_fee_amount" integer,
    "net_received_amount" integer,
    "currency" varchar(10) DEFAULT 'CLP' NOT NULL,
    "status" varchar(30) DEFAULT 'created' NOT NULL,
    "provider_status_detail" varchar(120),
    "confirmed_via" varchar(30),
    "raw_response" jsonb,
    "confirmed_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "ticket_payments_status_check" CHECK ("status" IN ('created', 'pending', 'approved', 'rejected', 'voided', 'refunded', 'in_dispute'))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_payments_order_idx" ON "ticket_payments" ("order_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "ticket_payments_provider_payment_unique_idx" ON "ticket_payments" ("provider", "provider_payment_id") WHERE "provider_payment_id" IS NOT NULL;
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "ticket_payment_webhook_events" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "provider" varchar(30) NOT NULL,
    "external_event_id" varchar(255),
    "topic" varchar(80),
    "signature_valid" boolean DEFAULT false NOT NULL,
    "order_id" uuid REFERENCES "ticket_orders"("id") ON DELETE SET NULL,
    "payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
    "processing_status" varchar(25) DEFAULT 'received' NOT NULL,
    "error_message" text,
    "received_at" timestamp with time zone DEFAULT now() NOT NULL,
    "processed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "ticket_payment_webhook_events_provider_event_idx" ON "ticket_payment_webhook_events" ("provider", "external_event_id") WHERE "external_event_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_payment_webhook_events_order_idx" ON "ticket_payment_webhook_events" ("order_id");
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "ticket_attendees" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "event_id" uuid NOT NULL REFERENCES "ticket_events"("id") ON DELETE CASCADE,
    "order_id" uuid NOT NULL REFERENCES "ticket_orders"("id") ON DELETE CASCADE,
    "first_name" varchar(120) NOT NULL,
    "last_name" varchar(120) NOT NULL,
    "email" varchar(255) NOT NULL,
    "phone" varchar(40),
    "extra_fields" jsonb DEFAULT '{}'::jsonb NOT NULL,
    "marketing_opt_in" boolean DEFAULT false NOT NULL,
    "privacy_accepted_at" timestamp with time zone DEFAULT now() NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_attendees_event_email_idx" ON "ticket_attendees" ("event_id", "email");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_attendees_order_idx" ON "ticket_attendees" ("order_id");
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "tickets" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "public_code" varchar(32) NOT NULL,
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "event_id" uuid NOT NULL REFERENCES "ticket_events"("id") ON DELETE CASCADE,
    "order_id" uuid NOT NULL REFERENCES "ticket_orders"("id") ON DELETE CASCADE,
    "order_item_id" uuid NOT NULL REFERENCES "ticket_order_items"("id") ON DELETE CASCADE,
    "ticket_type_id" uuid NOT NULL REFERENCES "ticket_types"("id") ON DELETE RESTRICT,
    "attendee_id" uuid NOT NULL REFERENCES "ticket_attendees"("id") ON DELETE CASCADE,
    "status" varchar(20) DEFAULT 'valid' NOT NULL,
    "issued_at" timestamp with time zone DEFAULT now() NOT NULL,
    "checked_in_at" timestamp with time zone,
    "voided_at" timestamp with time zone,
    "void_reason" text,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "tickets_status_check" CHECK ("status" IN ('valid', 'used', 'voided', 'refunded', 'transferred'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "tickets_public_code_unique_idx" ON "tickets" ("public_code");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tickets_event_status_idx" ON "tickets" ("event_id", "status");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tickets_order_idx" ON "tickets" ("order_id");
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "ticket_tokens" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "ticket_id" uuid NOT NULL REFERENCES "tickets"("id") ON DELETE CASCADE,
    "token_hash" varchar(64) NOT NULL,
    "token_encrypted" text,
    "status" varchar(20) DEFAULT 'active' NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "rotated_at" timestamp with time zone
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "ticket_tokens_token_hash_unique_idx" ON "ticket_tokens" ("token_hash");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_tokens_ticket_idx" ON "ticket_tokens" ("ticket_id");
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "ticket_access_points" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "event_id" uuid NOT NULL REFERENCES "ticket_events"("id") ON DELETE CASCADE,
    "name" varchar(120) NOT NULL,
    "status" varchar(20) DEFAULT 'active' NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_access_points_event_idx" ON "ticket_access_points" ("event_id");
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "ticket_checkins" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "event_id" uuid NOT NULL REFERENCES "ticket_events"("id") ON DELETE CASCADE,
    "ticket_id" uuid REFERENCES "tickets"("id") ON DELETE SET NULL,
    "access_point_id" uuid REFERENCES "ticket_access_points"("id") ON DELETE SET NULL,
    "operator_user_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
    "device_id" varchar(120) NOT NULL,
    "idempotency_key" varchar(120) NOT NULL,
    "result" varchar(25) NOT NULL,
    "source" varchar(25) DEFAULT 'camera' NOT NULL,
    "scanned_at" timestamp with time zone NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "ticket_checkins_event_idempotency_idx" ON "ticket_checkins" ("event_id", "idempotency_key");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "ticket_checkins_single_admitted_idx" ON "ticket_checkins" ("ticket_id") WHERE "result" = 'admitted' AND "ticket_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_checkins_event_created_idx" ON "ticket_checkins" ("event_id", "created_at");
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "ticket_refunds" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "order_id" uuid NOT NULL REFERENCES "ticket_orders"("id") ON DELETE CASCADE,
    "payment_id" uuid NOT NULL REFERENCES "ticket_payments"("id") ON DELETE RESTRICT,
    "requested_by_user_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
    "amount" integer NOT NULL,
    "currency" varchar(10) DEFAULT 'CLP' NOT NULL,
    "reason" text NOT NULL,
    "status" varchar(20) DEFAULT 'processing' NOT NULL,
    "provider_refund_id" varchar(255),
    "attempts" integer DEFAULT 1 NOT NULL,
    "last_error" text,
    "idempotency_key" varchar(120) NOT NULL,
    "requested_at" timestamp with time zone DEFAULT now() NOT NULL,
    "completed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "ticket_refunds_idempotency_unique_idx" ON "ticket_refunds" ("idempotency_key");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_refunds_order_idx" ON "ticket_refunds" ("order_id");
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "ticket_staff_assignments" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "event_id" uuid REFERENCES "ticket_events"("id") ON DELETE CASCADE,
    "role" varchar(30) NOT NULL,
    "granted_by_user_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "ticket_staff_assignments_role_check" CHECK ("role" IN ('organizer_admin', 'producer', 'finance', 'access', 'marketing'))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_staff_assignments_account_user_idx" ON "ticket_staff_assignments" ("account_id", "user_id");
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "ticket_deliveries" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "order_id" uuid NOT NULL REFERENCES "ticket_orders"("id") ON DELETE CASCADE,
    "recipient_email" varchar(255) NOT NULL,
    "kind" varchar(40) NOT NULL,
    "status" varchar(20) DEFAULT 'queued' NOT NULL,
    "attempts" integer DEFAULT 0 NOT NULL,
    "next_retry_at" timestamp with time zone DEFAULT now() NOT NULL,
    "provider_message_id" varchar(255),
    "error_message" text,
    "payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "sent_at" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_deliveries_retry_queue_idx" ON "ticket_deliveries" ("status", "next_retry_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_deliveries_order_idx" ON "ticket_deliveries" ("order_id");
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "ticket_audit_logs" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "account_id" uuid REFERENCES "accounts"("id") ON DELETE CASCADE,
    "event_id" uuid REFERENCES "ticket_events"("id") ON DELETE SET NULL,
    "actor_user_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
    "entity_type" varchar(60) NOT NULL,
    "entity_id" varchar(120) NOT NULL,
    "action" varchar(80) NOT NULL,
    "metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
    "ip_address" varchar(64),
    "user_agent" varchar(500),
    "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_audit_logs_account_created_idx" ON "ticket_audit_logs" ("account_id", "created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_audit_logs_entity_idx" ON "ticket_audit_logs" ("entity_type", "entity_id");
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "ticket_plan_configs" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "plan_id" varchar(40) NOT NULL,
    "name" varchar(120) NOT NULL,
    "billing_mode" varchar(25) NOT NULL,
    "price_clp" integer DEFAULT 0 NOT NULL,
    "currency" varchar(10) DEFAULT 'CLP' NOT NULL,
    "is_hypothesis" boolean DEFAULT true NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "limits" jsonb NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "ticket_plan_configs_plan_id_unique_idx" ON "ticket_plan_configs" ("plan_id");
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "ticket_event_licenses" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "event_id" uuid REFERENCES "ticket_events"("id") ON DELETE SET NULL,
    "plan_id" varchar(40) NOT NULL,
    "payment_order_id" uuid,
    "status" varchar(25) DEFAULT 'active' NOT NULL,
    "granted_at" timestamp with time zone DEFAULT now() NOT NULL,
    "expires_at" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_event_licenses_account_idx" ON "ticket_event_licenses" ("account_id", "status");
--> statement-breakpoint

INSERT INTO "ticket_plan_configs" ("plan_id", "name", "billing_mode", "price_clp", "currency", "is_hypothesis", "is_active", "limits")
VALUES
    ('free', 'Free', 'free', 0, 'CLP', true, true, '{"maxActiveEvents":1,"maxTicketsPerEvent":200,"maxAccessPointsPerEvent":1,"maxOrganizersPerAccount":1,"couponsEnabled":false,"promotersEnabled":false,"teamEnabled":false,"csvExportEnabled":false,"customBrandingEnabled":false,"prioritySupport":false}'::jsonb),
    ('event', 'Evento', 'per_event', 9990, 'CLP', true, true, '{"maxActiveEvents":1,"maxTicketsPerEvent":null,"maxAccessPointsPerEvent":2,"maxOrganizersPerAccount":1,"couponsEnabled":true,"promotersEnabled":false,"teamEnabled":false,"csvExportEnabled":true,"customBrandingEnabled":false,"prioritySupport":false}'::jsonb),
    ('pro', 'Pro', 'monthly', 19990, 'CLP', true, true, '{"maxActiveEvents":10,"maxTicketsPerEvent":null,"maxAccessPointsPerEvent":5,"maxOrganizersPerAccount":1,"couponsEnabled":true,"promotersEnabled":false,"teamEnabled":true,"csvExportEnabled":true,"customBrandingEnabled":true,"prioritySupport":false}'::jsonb),
    ('producer', 'Productora', 'monthly', 39990, 'CLP', true, true, '{"maxActiveEvents":null,"maxTicketsPerEvent":null,"maxAccessPointsPerEvent":null,"maxOrganizersPerAccount":10,"couponsEnabled":true,"promotersEnabled":true,"teamEnabled":true,"csvExportEnabled":true,"customBrandingEnabled":true,"prioritySupport":true}'::jsonb)
ON CONFLICT ("plan_id") DO NOTHING;
