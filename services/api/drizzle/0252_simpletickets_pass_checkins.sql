-- Un abono entra una vez a cada evento, no una sola vez en total.
DROP INDEX IF EXISTS "ticket_checkins_single_admitted_idx";
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "ticket_checkins_event_admitted_idx" ON "ticket_checkins" ("ticket_id", "event_id") WHERE "result" = 'admitted' AND "ticket_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_orders_parent_idx" ON "ticket_orders" (("buyer_extra_data"->>'parentOrderId')) WHERE "channel" = 'addons';
