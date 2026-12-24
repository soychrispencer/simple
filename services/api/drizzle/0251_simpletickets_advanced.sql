-- SimpleTickets: abonos, tarjetas de regalo, donaciones, precio libre, referidos,
-- solicitudes de acceso y billetera sin efectivo.

ALTER TABLE "ticket_types" ADD COLUMN IF NOT EXISTS "flexible_price" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "ticket_types" ADD COLUMN IF NOT EXISTS "requires_approval" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "ticket_types" ADD COLUMN IF NOT EXISTS "pass_event_ids" jsonb DEFAULT '[]'::jsonb NOT NULL;
--> statement-breakpoint
ALTER TABLE "ticket_addons" ADD COLUMN IF NOT EXISTS "ticket_type_ids" jsonb DEFAULT '[]'::jsonb NOT NULL;
--> statement-breakpoint
ALTER TABLE "ticket_orders" ADD COLUMN IF NOT EXISTS "donation_amount" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE "ticket_orders" ADD COLUMN IF NOT EXISTS "addons_amount" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE "ticket_orders" ADD COLUMN IF NOT EXISTS "gift_card_id" uuid;
--> statement-breakpoint
ALTER TABLE "ticket_orders" ADD COLUMN IF NOT EXISTS "gift_card_amount" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE "ticket_orders" ADD COLUMN IF NOT EXISTS "referral_code" varchar(16);
--> statement-breakpoint
ALTER TABLE "ticket_orders" ADD COLUMN IF NOT EXISTS "referred_by_order_id" uuid;
--> statement-breakpoint
ALTER TABLE "ticket_orders" ADD COLUMN IF NOT EXISTS "recovery_sent_at" timestamp with time zone;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "ticket_orders_referral_code_idx" ON "ticket_orders" ("referral_code") WHERE "referral_code" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_orders_referred_by_idx" ON "ticket_orders" ("referred_by_order_id") WHERE "referred_by_order_id" IS NOT NULL;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "ticket_gift_cards" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "code" varchar(40) NOT NULL,
    "initial_amount" integer NOT NULL,
    "balance" integer NOT NULL,
    "recipient_name" varchar(160),
    "recipient_email" varchar(255),
    "note" text,
    "source" varchar(20) DEFAULT 'manual' NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "expires_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "ticket_gift_cards_balance_check" CHECK ("balance" >= 0 AND "balance" <= "initial_amount")
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "ticket_gift_cards_code_idx" ON "ticket_gift_cards" ("account_id", lower("code"));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "ticket_pass_admissions" (
    "ticket_id" uuid NOT NULL REFERENCES "tickets"("id") ON DELETE CASCADE,
    "event_id" uuid NOT NULL REFERENCES "ticket_events"("id") ON DELETE CASCADE,
    "is_inside" boolean DEFAULT true NOT NULL,
    "admitted_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "ticket_pass_admissions_pk" PRIMARY KEY ("ticket_id", "event_id")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "ticket_wallet_movements" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "event_id" uuid NOT NULL REFERENCES "ticket_events"("id") ON DELETE CASCADE,
    "ticket_id" uuid NOT NULL REFERENCES "tickets"("id") ON DELETE CASCADE,
    "kind" varchar(20) NOT NULL,
    "amount" integer NOT NULL,
    "method" varchar(20),
    "description" varchar(200) DEFAULT '' NOT NULL,
    "operator_user_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
    "idempotency_key" varchar(120) NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "ticket_wallet_movements_kind_check" CHECK (("kind" = 'load' AND "amount" > 0) OR ("kind" IN ('charge', 'refund') AND "amount" < 0))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "ticket_wallet_idempotency_idx" ON "ticket_wallet_movements" ("event_id", "idempotency_key");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_wallet_ticket_idx" ON "ticket_wallet_movements" ("ticket_id", "created_at");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "ticket_access_requests" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "event_id" uuid NOT NULL REFERENCES "ticket_events"("id") ON DELETE CASCADE,
    "ticket_type_id" uuid NOT NULL REFERENCES "ticket_types"("id") ON DELETE CASCADE,
    "full_name" varchar(160) NOT NULL,
    "email" varchar(255) NOT NULL,
    "message" text DEFAULT '' NOT NULL,
    "quantity" integer DEFAULT 1 NOT NULL,
    "status" varchar(20) DEFAULT 'pending' NOT NULL,
    "access_nonce" varchar(64) NOT NULL,
    "order_id" uuid REFERENCES "ticket_orders"("id") ON DELETE SET NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "resolved_at" timestamp with time zone,
    CONSTRAINT "ticket_access_requests_status_check" CHECK ("status" IN ('pending', 'approved', 'rejected', 'used'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "ticket_access_requests_open_idx" ON "ticket_access_requests" ("ticket_type_id", lower("email")) WHERE "status" IN ('pending', 'approved');
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_access_requests_event_idx" ON "ticket_access_requests" ("event_id", "status", "created_at");
