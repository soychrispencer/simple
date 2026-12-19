-- Fase 3 SimpleTiendas: Documento tributario electrónico SII (Boleta / Factura) en órdenes
ALTER TABLE "tienda_orders"
    ADD COLUMN IF NOT EXISTS "billing_document" jsonb;
