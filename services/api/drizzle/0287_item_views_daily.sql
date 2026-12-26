-- Visitas por día a cada aviso o producto. Sin datos de quién mira: solo cuántas veces se abrió.
CREATE TABLE IF NOT EXISTS "item_views_daily" (
	"app" varchar(20) NOT NULL,
	"item_id" uuid NOT NULL,
	"day" varchar(10) NOT NULL,
	"views" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "item_views_daily_pk" PRIMARY KEY ("app", "item_id", "day")
);
