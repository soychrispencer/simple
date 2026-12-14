-- Novedades que se publican desde SimpleAdmin y ven los usuarios de cada app.
CREATE TABLE IF NOT EXISTS "platform_news" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "app" varchar(20) DEFAULT 'agenda' NOT NULL,
  "title" varchar(120) NOT NULL,
  "body" text NOT NULL,
  "link_href" varchar(300),
  "link_label" varchar(40),
  "published_at" timestamp,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "platform_news_app_published_idx" ON "platform_news" ("app", "published_at");
--> statement-breakpoint
INSERT INTO "platform_news" ("id", "app", "title", "body", "link_href", "link_label", "published_at") VALUES
  ('a1d0c5e2-0001-4b7a-9c11-000000000001', 'agenda', 'Abre o cierra tu agenda cuando quieras', 'Si la cierras, tus clientes pueden anotarse en una lista de espera y te avisamos por correo.', '/panel/disponibilidad', 'Verlo', now()),
  ('a1d0c5e2-0002-4b7a-9c11-000000000002', 'agenda', 'Reglas de reserva más fáciles de entender', 'Rediseñamos la sección para que definas con cuánta anticipación reservan, confirman y cancelan tus clientes.', '/panel/disponibilidad/reservas', 'Revisar mis reglas', now()),
  ('a1d0c5e2-0003-4b7a-9c11-000000000003', 'agenda', 'Publicidad para conseguir más clientes', 'Pide una campaña para promocionar tu agenda desde tu panel.', '/panel/publicidad', 'Conocer Publicidad', NULL)
ON CONFLICT ("id") DO NOTHING;
