-- SimpleResto Fase 11 — boleta electrónica.
--
-- Dos tablas nuevas:
--  * `resto_fiscal_accounts`: el emisor autorizado es el negocio, no el local, y su llave (cifrada)
--    no debe viajar al leer un local. Sigue el patrón de Mercado Pago y Uber Direct.
--  * `resto_fiscal_documents`: un documento tributario tiene vida propia: se emite, se reintenta, el
--    SII lo acepta o lo rechaza, y su nota de crédito apunta a él. No cabe en el cobro, que puede
--    existir sin documento y tener más de uno.

CREATE TABLE IF NOT EXISTS "resto_fiscal_accounts" (
    "account_id" uuid PRIMARY KEY REFERENCES "accounts"("id") ON DELETE CASCADE,
    "provider" varchar(20) DEFAULT 'openfactura' NOT NULL,
    "test_mode" boolean DEFAULT true NOT NULL,
    "api_key" text NOT NULL,
    "issuer" jsonb NOT NULL,
    "auto_methods" jsonb DEFAULT '[]'::jsonb NOT NULL,
    "connected_by_user_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
    "connected_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "resto_fiscal_accounts_provider_check" CHECK ("provider" IN ('openfactura'))
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "resto_fiscal_documents" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "location_id" uuid NOT NULL REFERENCES "resto_locations"("id") ON DELETE CASCADE,
    "payment_id" uuid NOT NULL REFERENCES "resto_payments"("id"),
    "kind" varchar(20) NOT NULL,
    "dte_type" integer NOT NULL,
    "status" varchar(20) DEFAULT 'pending' NOT NULL,
    "reference_id" uuid REFERENCES "resto_fiscal_documents"("id"),
    "test_mode" boolean NOT NULL,
    "public_token" varchar(40) NOT NULL,
    "issued_on" varchar(10) NOT NULL,
    "net_minor" integer NOT NULL,
    "tax_minor" integer NOT NULL,
    "exempt_minor" integer NOT NULL,
    "total_minor" integer NOT NULL,
    "lines" jsonb NOT NULL,
    "folio" integer,
    "provider_token" varchar(120),
    "attempts" integer DEFAULT 0 NOT NULL,
    "first_attempt_at" timestamp with time zone,
    "uncertain" boolean DEFAULT false NOT NULL,
    "next_attempt_at" timestamp with time zone DEFAULT now(),
    "last_error" varchar(300),
    "issued_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "resto_fiscal_documents_kind_check" CHECK ("kind" IN ('receipt', 'credit_note')),
    CONSTRAINT "resto_fiscal_documents_status_check" CHECK ("status" IN ('pending', 'issued', 'accepted', 'rejected', 'failed', 'cancelled')),
    CONSTRAINT "resto_fiscal_documents_amounts_check" CHECK ("total_minor" > 0 AND "net_minor" >= 0 AND "tax_minor" >= 0 AND "exempt_minor" >= 0 AND "total_minor" = "net_minor" + "tax_minor" + "exempt_minor"),
    CONSTRAINT "resto_fiscal_documents_reference_check" CHECK (("kind" = 'credit_note') = ("reference_id" IS NOT NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "resto_fiscal_documents_payment_idx" ON "resto_fiscal_documents" ("payment_id", "kind");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "resto_fiscal_documents_token_idx" ON "resto_fiscal_documents" ("public_token");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_fiscal_documents_due_idx" ON "resto_fiscal_documents" ("next_attempt_at") WHERE "next_attempt_at" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resto_fiscal_documents_location_idx" ON "resto_fiscal_documents" ("location_id", "created_at");
