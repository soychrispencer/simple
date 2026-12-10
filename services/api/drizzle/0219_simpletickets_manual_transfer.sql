ALTER TABLE ticket_organizers
    ADD COLUMN IF NOT EXISTS accepts_bank_transfer boolean NOT NULL DEFAULT false;
--> statement-breakpoint
ALTER TABLE ticket_organizers
    ADD COLUMN IF NOT EXISTS bank_transfer_instructions text;
--> statement-breakpoint
ALTER TABLE ticket_orders
    ADD COLUMN IF NOT EXISTS payment_method varchar(30) NOT NULL DEFAULT 'mercadopago';
--> statement-breakpoint
ALTER TABLE ticket_orders
    ADD COLUMN IF NOT EXISTS transfer_reference varchar(160);
