-- SimpleResto (Fase 23): campañas por correo a clientes que aceptaron promociones.
-- `resto_campaigns`: qué se envió, a quién y cuándo. Las notificaciones del Core avisan a usuarios de Simple, y los
-- clientes de un restaurante no lo son.
-- `resto_campaign_recipients`: la cola de envío. Una fila por persona evita mandarle dos veces lo mismo, guarda su enlace
-- para darse de baja y permite saber quién volvió. No repite el correo: se lee de la ficha al enviar.
CREATE TABLE IF NOT EXISTS "resto_campaigns" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "location_id" uuid NOT NULL REFERENCES "resto_locations"("id") ON DELETE CASCADE,
    "segment" varchar(20) NOT NULL,
    "subject" varchar(90) NOT NULL,
    "body" varchar(1500) NOT NULL,
    "coupon_id" uuid REFERENCES "resto_coupons"("id") ON DELETE SET NULL,
    "status" varchar(20) DEFAULT 'queued' NOT NULL,
    "send_at" timestamp with time zone NOT NULL,
    "finished_at" timestamp with time zone,
    "created_by_user_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "resto_campaigns_status_check" CHECK ("status" IN ('queued', 'sent', 'cancelled')),
    CONSTRAINT "resto_campaigns_segment_check" CHECK ("segment" IN ('all', 'frequent', 'inactive', 'once'))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_campaigns_location_idx" ON "resto_campaigns" ("location_id", "created_at");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "resto_campaign_recipients" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "campaign_id" uuid NOT NULL REFERENCES "resto_campaigns"("id") ON DELETE CASCADE,
    "customer_id" uuid NOT NULL REFERENCES "resto_customers"("id") ON DELETE CASCADE,
    "token" varchar(40) NOT NULL,
    "status" varchar(20) DEFAULT 'queued' NOT NULL,
    "attempts" integer DEFAULT 0 NOT NULL,
    "next_attempt_at" timestamp with time zone,
    "sent_at" timestamp with time zone,
    "unsubscribed_at" timestamp with time zone,
    CONSTRAINT "resto_campaign_recipients_status_check" CHECK ("status" IN ('queued', 'sent', 'failed', 'skipped'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "resto_campaign_recipients_person_idx" ON "resto_campaign_recipients" ("campaign_id", "customer_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "resto_campaign_recipients_token_idx" ON "resto_campaign_recipients" ("token");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_campaign_recipients_customer_idx" ON "resto_campaign_recipients" ("customer_id", "sent_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_campaign_recipients_due_idx" ON "resto_campaign_recipients" ("next_attempt_at") WHERE "status" = 'queued';
