-- SimpleResto Fase 14 — WhatsApp.
--
-- Tres tablas nuevas:
--  * `resto_whatsapp_accounts`: el número y sus llaves (cifradas) son de cada local. No van en los
--    ajustes del local para que nunca viajen al leerlo. Sigue el patrón de Uber Direct y OpenFactura.
--  * `resto_chats`: una conversación por teléfono y local. Guarda quién atiende (asistente o persona),
--    lo que espera confirmación y cuándo toca responder.
--  * `resto_chat_messages`: lo recibido y lo enviado. El identificador de Meta es único: un aviso
--    repetido no se atiende dos veces.

CREATE TABLE IF NOT EXISTS "resto_whatsapp_accounts" (
    "location_id" uuid PRIMARY KEY REFERENCES "resto_locations"("id") ON DELETE CASCADE,
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "phone_number_id" varchar(40) NOT NULL,
    "waba_id" varchar(40) NOT NULL,
    "display_phone" varchar(30) NOT NULL,
    "verified_name" varchar(160),
    "access_token" text NOT NULL,
    "app_secret" text NOT NULL,
    "webhook_token" varchar(40) NOT NULL,
    "last_webhook_at" timestamp with time zone,
    "connected_by_user_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
    "connected_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "resto_whatsapp_accounts_phone_idx" ON "resto_whatsapp_accounts" ("phone_number_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "resto_whatsapp_accounts_webhook_idx" ON "resto_whatsapp_accounts" ("webhook_token");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "resto_chats" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "location_id" uuid NOT NULL REFERENCES "resto_locations"("id") ON DELETE CASCADE,
    "phone" varchar(20) NOT NULL,
    "name" varchar(80),
    "mode" varchar(10) DEFAULT 'assistant' NOT NULL,
    "draft" jsonb,
    "last_order_id" uuid REFERENCES "resto_orders"("id") ON DELETE SET NULL,
    "last_inbound_at" timestamp with time zone,
    "last_message_at" timestamp with time zone DEFAULT now() NOT NULL,
    "unread" integer DEFAULT 0 NOT NULL,
    "due_at" timestamp with time zone,
    "attempts" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "resto_chats_mode_check" CHECK ("mode" IN ('assistant', 'person'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "resto_chats_phone_idx" ON "resto_chats" ("location_id", "phone");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_chats_recent_idx" ON "resto_chats" ("location_id", "last_message_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_chats_due_idx" ON "resto_chats" ("due_at") WHERE "due_at" IS NOT NULL;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "resto_chat_messages" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "chat_id" uuid NOT NULL REFERENCES "resto_chats"("id") ON DELETE CASCADE,
    "author" varchar(10) NOT NULL,
    "kind" varchar(10) DEFAULT 'text' NOT NULL,
    "body" text NOT NULL,
    "payload" jsonb,
    "status" varchar(10) NOT NULL,
    "provider_id" varchar(200),
    "error" varchar(300),
    "attempts" integer DEFAULT 0 NOT NULL,
    "next_attempt_at" timestamp with time zone,
    "sent_by_user_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "resto_chat_messages_author_check" CHECK ("author" IN ('customer', 'assistant', 'staff')),
    CONSTRAINT "resto_chat_messages_kind_check" CHECK ("kind" IN ('text', 'audio', 'button', 'other')),
    CONSTRAINT "resto_chat_messages_status_check" CHECK ("status" IN ('received', 'handled', 'queued', 'sent', 'delivered', 'read', 'failed'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "resto_chat_messages_provider_idx" ON "resto_chat_messages" ("provider_id") WHERE "provider_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_chat_messages_chat_idx" ON "resto_chat_messages" ("chat_id", "created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_chat_messages_queue_idx" ON "resto_chat_messages" ("next_attempt_at") WHERE "status" = 'queued';
