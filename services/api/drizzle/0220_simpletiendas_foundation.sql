-- SimpleTiendas foundation schema (0220)
-- 0% platform commission + mandatory authenticated buyer traceability for anti-fraud security.

CREATE TABLE IF NOT EXISTS "tienda_plan_limits" (
    "plan_id" varchar(40) PRIMARY KEY NOT NULL,
    "display_name" varchar(120) NOT NULL,
    "description" text NOT NULL,
    "price_monthly_clp" integer DEFAULT 0 NOT NULL,
    "max_active_products" integer,
    "max_images_per_product" integer DEFAULT 5 NOT NULL,
    "variants_enabled" boolean DEFAULT false NOT NULL,
    "coupons_enabled" boolean DEFAULT false NOT NULL,
    "csv_import_enabled" boolean DEFAULT false NOT NULL,
    "analytics_enabled" boolean DEFAULT false NOT NULL,
    "verified_badge_eligible" boolean DEFAULT false NOT NULL,
    "free_boosts_per_month" integer DEFAULT 0,
    "features" jsonb DEFAULT '[]'::jsonb NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint

INSERT INTO "tienda_plan_limits" (
    "plan_id", "display_name", "description", "price_monthly_clp",
    "max_active_products", "max_images_per_product", "variants_enabled",
    "coupons_enabled", "csv_import_enabled", "analytics_enabled",
    "verified_badge_eligible", "free_boosts_per_month", "features"
) VALUES
(
    'free',
    'Gratis',
    'Para personas que venden artículos propios o prueban su primera vitrina.',
    0,
    10,
    5,
    false,
    false,
    false,
    false,
    false,
    0,
    '["Hasta 10 productos activos","5 fotos por producto","0% comisión por venta","Cobro directo por Mercado Pago o transferencia"]'::jsonb
),
(
    'pro',
    'Pro',
    'Para emprendedores y pymes con catálogo activo, variantes y promociones.',
    19990,
    150,
    12,
    true,
    true,
    true,
    true,
    true,
    2,
    '["Hasta 150 productos activos","12 fotos por producto","Variantes (talla, color) y cupones","Estadísticas + importación CSV","2 impulsos gratis al mes","Elegible para sello Tienda Verificada"]'::jsonb
),
(
    'enterprise',
    'Negocios',
    'Para tiendas consolidadas y equipos con catálogo ilimitado.',
    49990,
    NULL,
    20,
    true,
    true,
    true,
    true,
    true,
    10,
    '["Productos activos ilimitados","20 fotos + video por producto","Variantes, colecciones y cupones ilimitados","Equipo multiusuario e importación masiva","10 impulsos gratis al mes","Prioridad de verificación y soporte"]'::jsonb
)
ON CONFLICT ("plan_id") DO NOTHING;
--> statement-breakpoint

INSERT INTO "subscription_plans" (
    "vertical", "plan_id", "name", "description", "price_monthly", "price_yearly",
    "currency", "max_listings", "max_images_per_listing", "analytics_enabled",
    "priority_support", "custom_branding", "api_access", "is_active", "is_default", "features"
) VALUES
(
    'tiendas', 'free', 'Gratis',
    'Para personas que venden artículos propios o prueban su primera vitrina.',
    '0.00', '0.00', 'CLP', 10, 5, false, false, false, false, true, true,
    '["Hasta 10 productos activos","5 fotos por producto","0% comisión por venta"]'::jsonb
),
(
    'tiendas', 'pro', 'Pro',
    'Para emprendedores y pymes con catálogo activo, variantes y promociones.',
    '19990.00', '199900.00', 'CLP', 150, 12, true, false, true, false, true, false,
    '["Hasta 150 productos activos","12 fotos por producto","Variantes y cupones","Estadísticas e importación CSV","2 impulsos gratis/mes"]'::jsonb
),
(
    'tiendas', 'enterprise', 'Negocios',
    'Para tiendas consolidadas y equipos con catálogo ilimitado.',
    '49990.00', '499900.00', 'CLP', -1, 20, true, true, true, true, true, false,
    '["Productos activos ilimitados","20 fotos + video por producto","Equipo multiusuario","10 impulsos gratis/mes"]'::jsonb
)
ON CONFLICT ("vertical", "plan_id") DO NOTHING;
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "tienda_categories" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "slug" varchar(100) NOT NULL,
    "name" varchar(140) NOT NULL,
    "description" text,
    "icon_name" varchar(80),
    "sort_order" integer DEFAULT 0 NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "tienda_categories_slug_unique_idx" ON "tienda_categories" ("slug");
--> statement-breakpoint

INSERT INTO "tienda_categories" ("slug", "name", "description", "icon_name", "sort_order") VALUES
('tecnologia', 'Tecnología', 'Celulares, computadores, audio y accesorios', 'devices', 10),
('hogar-y-deco', 'Hogar y Deco', 'Muebles, cocina, iluminación y organización', 'home', 20),
('moda-y-calzado', 'Moda y Calzado', 'Vestuario, zapatillas, bolsos y accesorios', 'shirt', 30),
('belleza-y-cuidado', 'Belleza y Cuidado', 'Skincare, perfumería y bienestar personal', 'sparkles', 40),
('deportes-y-outdoor', 'Deportes y Outdoor', 'Fitness, ciclismo, camping y aire libre', 'bike', 50),
('infantil-y-juguetes', 'Infantil y Juguetes', 'Bebés, juguetes, cochecitos y escolar', 'mood-kid', 60),
('mascotas', 'Mascotas', 'Alimentos, camas, paseo y cuidado animal', 'paw', 70),
('gourmet-y-despensa', 'Gourmet y Despensa', 'Café, especialidad, dulces y productos locales', 'coffee', 80),
('herramientas-y-jardin', 'Herramientas y Jardín', 'Ferretería, terraza, plantas y taller', 'tools', 90),
('libros-y-hobbies', 'Libros y Hobbies', 'Lectura, música, coleccionables y juegos', 'book', 100)
ON CONFLICT ("slug") DO NOTHING;
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "tienda_stores" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "slug" varchar(100) NOT NULL,
    "display_name" varchar(160) NOT NULL,
    "bio" text,
    "logo_url" varchar(500),
    "banner_url" varchar(500),
    "contact_email" varchar(255),
    "contact_phone" varchar(40),
    "whatsapp" varchar(40),
    "legal_name" varchar(200),
    "tax_id" varchar(24),
    "commune_id" varchar(60),
    "commune_name" varchar(120),
    "region_id" varchar(60),
    "region_name" varchar(120),
    "is_default" boolean DEFAULT true NOT NULL,
    "is_published" boolean DEFAULT true NOT NULL,
    "is_verified" boolean DEFAULT false NOT NULL,
    "verification_status" varchar(30) DEFAULT 'none' NOT NULL,
    "is_suspended" boolean DEFAULT false NOT NULL,
    "suspended_reason" text,
    "mp_access_token" text,
    "mp_public_key" varchar(255),
    "mp_user_id" varchar(100),
    "mp_refresh_token" text,
    "mp_token_expires_at" timestamp with time zone,
    "mp_connected_at" timestamp with time zone,
    "accepts_bank_transfer" boolean DEFAULT false NOT NULL,
    "bank_transfer_details" jsonb,
    "accepts_cash_on_pickup" boolean DEFAULT false NOT NULL,
    "shipping_config" jsonb DEFAULT '{"pickupEnabled":true,"shippingEnabled":true,"localRateClp":3990,"nationalRateClp":5990,"freeShippingOverClp":49990}'::jsonb NOT NULL,
    "rating_avg" numeric(3, 2) DEFAULT '0.00' NOT NULL,
    "rating_count" integer DEFAULT 0 NOT NULL,
    "completed_orders_count" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "tienda_stores_slug_unique_idx" ON "tienda_stores" ("slug");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tienda_stores_account_idx" ON "tienda_stores" ("account_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "tienda_stores_default_account_idx" ON "tienda_stores" ("account_id") WHERE "is_default";
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "tienda_collections" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "store_id" uuid NOT NULL REFERENCES "tienda_stores"("id") ON DELETE CASCADE,
    "slug" varchar(100) NOT NULL,
    "name" varchar(140) NOT NULL,
    "description" text,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "tienda_collections_store_slug_idx" ON "tienda_collections" ("store_id", "slug");
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "tienda_products" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "store_id" uuid NOT NULL REFERENCES "tienda_stores"("id") ON DELETE CASCADE,
    "account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE CASCADE,
    "category_id" uuid REFERENCES "tienda_categories"("id") ON DELETE SET NULL,
    "collection_id" uuid REFERENCES "tienda_collections"("id") ON DELETE SET NULL,
    "created_by_user_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
    "slug" varchar(180) NOT NULL,
    "title" varchar(200) NOT NULL,
    "description" text DEFAULT '' NOT NULL,
    "condition" varchar(20) DEFAULT 'new' NOT NULL,
    "status" varchar(20) DEFAULT 'active' NOT NULL,
    "price_clp" integer NOT NULL CONSTRAINT "tienda_products_price_non_negative" CHECK ("price_clp" >= 0),
    "compare_at_price_clp" integer,
    "stock" integer DEFAULT 1 NOT NULL CONSTRAINT "tienda_products_stock_non_negative" CHECK ("stock" >= 0),
    "sku" varchar(80),
    "has_variants" boolean DEFAULT false NOT NULL,
    "images" jsonb DEFAULT '[]'::jsonb NOT NULL,
    "video_url" varchar(500),
    "attributes" jsonb DEFAULT '{}'::jsonb NOT NULL,
    "views_count" integer DEFAULT 0 NOT NULL,
    "sales_count" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "tienda_products_slug_unique_idx" ON "tienda_products" ("slug");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tienda_products_store_status_idx" ON "tienda_products" ("store_id", "status");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tienda_products_category_status_idx" ON "tienda_products" ("category_id", "status");
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "tienda_product_variants" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "product_id" uuid NOT NULL REFERENCES "tienda_products"("id") ON DELETE CASCADE,
    "title" varchar(140) NOT NULL,
    "options" jsonb DEFAULT '{}'::jsonb NOT NULL,
    "sku" varchar(80),
    "price_clp" integer,
    "stock" integer DEFAULT 0 NOT NULL CONSTRAINT "tienda_product_variants_stock_non_negative" CHECK ("stock" >= 0),
    "image_url" varchar(500),
    "is_active" boolean DEFAULT true NOT NULL,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tienda_product_variants_product_idx" ON "tienda_product_variants" ("product_id");
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "tienda_coupons" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "store_id" uuid NOT NULL REFERENCES "tienda_stores"("id") ON DELETE CASCADE,
    "code" varchar(40) NOT NULL,
    "discount_type" varchar(20) DEFAULT 'percent' NOT NULL,
    "discount_value" integer NOT NULL,
    "min_order_clp" integer DEFAULT 0 NOT NULL,
    "max_uses" integer,
    "used_count" integer DEFAULT 0 NOT NULL,
    "starts_at" timestamp with time zone,
    "ends_at" timestamp with time zone,
    "is_active" boolean DEFAULT true NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "tienda_coupons_store_code_idx" ON "tienda_coupons" ("store_id", "code");
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "tienda_orders" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "order_number" varchar(40) NOT NULL,
    "store_id" uuid NOT NULL REFERENCES "tienda_stores"("id") ON DELETE RESTRICT,
    "buyer_user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT,
    "buyer_name" varchar(160) NOT NULL,
    "buyer_email" varchar(255) NOT NULL,
    "buyer_phone" varchar(40),
    "buyer_tax_id" varchar(24),
    "status" varchar(32) DEFAULT 'pending_payment' NOT NULL,
    "payment_method" varchar(24) NOT NULL,
    "payment_status" varchar(24) DEFAULT 'pending' NOT NULL,
    "mp_preference_id" varchar(140),
    "mp_payment_id" varchar(140),
    "mp_checkout_url" text,
    "bank_transfer_snapshot" jsonb,
    "transfer_reference" varchar(140),
    "transfer_receipt_url" text,
    "delivery_method" varchar(20) NOT NULL,
    "shipping_address" jsonb,
    "pickup_snapshot" jsonb,
    "courier_name" varchar(80),
    "tracking_code" varchar(120),
    "tracking_url" varchar(500),
    "subtotal_clp" integer NOT NULL,
    "discount_clp" integer DEFAULT 0 NOT NULL,
    "shipping_cost_clp" integer DEFAULT 0 NOT NULL,
    "platform_fee_clp" integer DEFAULT 0 NOT NULL CONSTRAINT "tienda_orders_zero_platform_fee" CHECK ("platform_fee_clp" = 0),
    "total_clp" integer NOT NULL CONSTRAINT "tienda_orders_total_non_negative" CHECK ("total_clp" >= 0),
    "coupon_id" uuid REFERENCES "tienda_coupons"("id") ON DELETE SET NULL,
    "coupon_code" varchar(40),
    "buyer_notes" text,
    "seller_notes" text,
    "paid_at" timestamp with time zone,
    "shipped_at" timestamp with time zone,
    "delivered_at" timestamp with time zone,
    "cancelled_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "tienda_orders_order_number_idx" ON "tienda_orders" ("order_number");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tienda_orders_store_status_idx" ON "tienda_orders" ("store_id", "status");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tienda_orders_buyer_idx" ON "tienda_orders" ("buyer_user_id");
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "tienda_order_items" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "order_id" uuid NOT NULL REFERENCES "tienda_orders"("id") ON DELETE CASCADE,
    "product_id" uuid REFERENCES "tienda_products"("id") ON DELETE SET NULL,
    "variant_id" uuid REFERENCES "tienda_product_variants"("id") ON DELETE SET NULL,
    "product_slug" varchar(180),
    "title_snapshot" varchar(200) NOT NULL,
    "variant_snapshot" varchar(140),
    "image_snapshot" varchar(500),
    "unit_price_clp" integer NOT NULL,
    "quantity" integer NOT NULL CONSTRAINT "tienda_order_items_qty_positive" CHECK ("quantity" > 0),
    "line_total_clp" integer NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tienda_order_items_order_idx" ON "tienda_order_items" ("order_id");
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "tienda_product_questions" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "product_id" uuid NOT NULL REFERENCES "tienda_products"("id") ON DELETE CASCADE,
    "store_id" uuid NOT NULL REFERENCES "tienda_stores"("id") ON DELETE CASCADE,
    "author_user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "question" text NOT NULL,
    "answer" text,
    "answered_at" timestamp with time zone,
    "is_hidden" boolean DEFAULT false NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tienda_product_questions_product_idx" ON "tienda_product_questions" ("product_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tienda_product_questions_store_idx" ON "tienda_product_questions" ("store_id");
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "tienda_reviews" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "order_id" uuid NOT NULL REFERENCES "tienda_orders"("id") ON DELETE CASCADE,
    "store_id" uuid NOT NULL REFERENCES "tienda_stores"("id") ON DELETE CASCADE,
    "buyer_user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "rating" integer NOT NULL CONSTRAINT "tienda_reviews_rating_range" CHECK ("rating" >= 1 AND "rating" <= 5),
    "comment" text,
    "seller_reply" text,
    "replied_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "tienda_reviews_order_unique_idx" ON "tienda_reviews" ("order_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tienda_reviews_store_idx" ON "tienda_reviews" ("store_id");
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "tienda_favorites" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "product_id" uuid NOT NULL REFERENCES "tienda_products"("id") ON DELETE CASCADE,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "tienda_favorites_user_product_idx" ON "tienda_favorites" ("user_id", "product_id");
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "tienda_reports" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "reporter_user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "target_type" varchar(20) NOT NULL,
    "store_id" uuid REFERENCES "tienda_stores"("id") ON DELETE SET NULL,
    "product_id" uuid REFERENCES "tienda_products"("id") ON DELETE SET NULL,
    "order_id" uuid REFERENCES "tienda_orders"("id") ON DELETE SET NULL,
    "reason" varchar(80) NOT NULL,
    "details" text,
    "status" varchar(20) DEFAULT 'open' NOT NULL,
    "resolution_notes" text,
    "resolved_by_user_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
    "resolved_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tienda_reports_status_idx" ON "tienda_reports" ("status");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tienda_reports_store_idx" ON "tienda_reports" ("store_id");
