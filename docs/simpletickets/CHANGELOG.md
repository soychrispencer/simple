# Changelog — SimpleTickets

## [2.0.0-local] — 2026-12-22 (sin publicar)

### Fase 5 — Funciones avanzadas
- **Migraciones `0250`, `0251` y `0252`:** 16 tablas nuevas y columnas adicionales, todas repetibles sin riesgo (`IF NOT EXISTS`).
- **Panel:** cada evento se maneja en una sola pantalla (resumen, edición, taquilla, invitados, adicionales, butacas, solicitudes, lista de espera, fechas). Secciones nuevas: devoluciones, mensajes, tarjetas de regalo y opiniones.
- **Comprador:** página de evento, compra, orden y entrada rediseñadas; la entrada abierta queda guardada en el teléfono y se muestra sin conexión.
- **Butacas:** la regla que evita dejar una butaca sola vive en `@simple/types` (`findOrphanSeat`) y la usan la API y la pantalla.
- **Devoluciones:** el comprador solo puede pedir la devolución de entradas vigentes que siguen a su nombre.
- **Verificación:** `pnpm --filter @simple/api run verify:tickets` recorre el ciclo completo contra la base local (117 comprobaciones).

## [1.0.0] — 2026-12-06

### Fase 4 — Diferenciación Operativa y Ecosistema Productoras
- **Migración `0209_simpletickets_fase4`:** Nuevas tablas `ticket_seat_maps`, `ticket_seats`, `ticket_waitlist_entries`, `ticket_transfers`, `ticket_api_keys`, `ticket_webhook_endpoints`, `ticket_webhook_deliveries` y columnas `seat_id` / `seat_label` en `tickets` (aplicada en PostgreSQL local).
- **Mapas de asientos numerados (`seatmaps-and-waitlist.ts` + `/panel/eventos/[eventId]` + checkout):** Constructor por sectores (filas × columnas) enlazables a tipos de entrada, reserva atómica concurrente por asiento (`FOR UPDATE`), liberación automática ante expiración/reembolso y etiqueta de asiento en orden/ticket.
- **Listas de espera (`seatmaps-and-waitlist.ts`):** Registro público sin fricción cuando un evento/tipo está agotado y envío de avisos por correo al liberarse cupos.
- **Transferencia controlada (`transfers-and-webhooks.ts` + `/orden/[publicId]`):** Cambio de titular por entrada individual creando un asistente propio y rotando el secreto criptográfico QR en `ticket_tokens` para invalidar capturas previas al instante.
- **API pública v1 y webhooks salientes (`/api/v1/tickets/*` + `/panel/desarrolladores`):** Autenticación Bearer `stk_live_...` y despacho firmado HMAC-SHA256 (`order.paid`, `ticket.checked_in`, `ticket.transferred`, `event.cancelled`).

## [0.4.0-saas] — 2026-12-06

### Fase 3 — Comercialización SaaS, Multi-marca, Promotores y Automatización
- **Planes configurables y billing SaaS (`billing.ts` + `/panel/planes`):** Resolución dinámica sobre `ticket_plan_configs` y `ticket_event_licenses` (`Free`, `Evento`, `Pro`, `Productora`), checkout vía Core `payment_orders` + Mercado Pago, webhook `/api/tickets/billing/webhook`, verificación S2S `/api/tickets/billing/verify` y enforcement configurable sin constantes rígidas (`isHypothesis` / `SIMPLE_TICKETS_ENFORCE_PLANS`).
- **Múltiples marcas organizadoras (`organizers.ts` + `/panel/configuracion` + `EventWizard`):** CRUD de marcas secundarias bajo el mismo espacio (`Productora`), selección de marca al crear/editar eventos y verificación por cuenta.
- **Promotores y atribución (`promotions.ts` + `/panel/promociones` + `/panel/reportes` + `?ref=`):** Gestión de promotores con código único por evento, cálculo de comisión informativa (`%` o fijo por entrada), captura automática en checkout público (`/evento/[slug]?ref=...`) y reporte de atribución.
- **Recordatorios automáticos (`deliveries.ts` + `cron.ts`):** Cola idempotente cada 5 minutos para envíos `event_reminder_24h` (24h antes) y `event_followup` (post-evento) a compradores pagados.
- **SimpleAdmin (`admin-router.ts` + `AdminTicketsDashboard`):** Toggle `Hipótesis` vs `Confirmado` en planes y otorgamiento directo de licencia piloto Pro (`30d`) por organizador.

## [0.3.0-pro] — 2026-12-06

### Fase 2 — Operación Profesional e Integración SimpleAdmin
- **Migración aplicada:** Ejecutada `0208_simpletickets_foundation` en PostgreSQL local (`db:apply:post-journal`).
- **Roles y equipo (`staff.ts` + `/panel/equipo`):** Permisos granulares por rol (`organizer_admin`, `producer`, `finance`, `access`, `marketing`) y alcance global o por evento, protegidos en `/api/tickets/*`.
- **Promociones y códigos (`promotions.ts` + `/panel/promociones`):** CRUD completo de cupones (% y CLP fijo, límites de uso, vigencia, monto mínimo y restricción por tipo de entrada), preview en vivo en checkout público y soporte `?code=` para desbloquear entradas `code_only`.
- **Cancelación masiva y reembolsos (`checkout-and-payments.ts` + `/panel/eventos/[eventId]`):** Registro explícito en `ticket_refunds` y flujo coordinado `POST /api/tickets/events/:eventId/cancel` que libera reservas, anula entradas gratuitas, reembolsa órdenes pagadas vía Mercado Pago y encola avisos `event_cancelled`.
- **Reportes y exportación CSV (`reports.ts` + `/panel/reportes`):** Agregación diaria, por tipo de entrada, cupones y tasa de ingreso; exportadores `/api/tickets/sales/export` y `/api/tickets/events/:eventId/attendees/export` con protección contra formula injection.
- **SimpleAdmin (`/api/admin/tickets/*` + `apps/simpleadmin/src/app/tickets`):** Panel de monitoreo de organizadores (sin exponer tokens OAuth), eventos, incidentes de webhooks/revisión/devoluciones, auditoría y ajuste de `ticket_plan_configs`.

## [0.2.0-mvp] — 2026-12-06

### Fase 1 — MVP Funcional Implementado (Pendiente DB migrate y validación pagada sandbox)
- **Esquema y migraciones (`E1.1`):**
  - Creado [tickets.ts](../../services/api/src/db/schema/tickets.ts) y migración [0208_simpletickets_foundation.sql](../../services/api/drizzle/0208_simpletickets_foundation.sql) registrada en `POST_JOURNAL_TAGS`.
  - Integrado `'tickets'` en OAuth Mercado Pago (`oauth-state.ts`, `operator-oauth.ts`, `operator-store.ts`, `integration-router.ts`), `refundPayment` con token de organizador, `cors.ts` y `email-brand.ts`.
  - Ampliado `@simple/types` (`packages/types/src/tickets.ts`).
- **Backend modular (`E1.2`–`E1.4`):**
  - `services/api/src/modules/tickets/`: organizadores con refresh OAuth MP, recintos, eventos y tipos de entrada, inventario atómico con reservas TTL 15 min y cron de liberación cada 1 min (`cron.ts`), checkout idempotente (gratis `$0` y Mercado Pago con cuenta del organizador y `platform_fee_amount = 0`), webhook firmado + verificación S2S, emisión de tickets individuales con token CSPRNG + cifrado AES-256-GCM + PDF (`pdf-lib` + `qrcode`), outbox de correos `ticket_deliveries`, check-in atómico en puerta, ventas y asistentes.
- **Frontend `apps/simpletickets` (`E1.5`):**
  - App Next.js 16 (`@simple/tickets`, puerto `3006`, acento `#0E7490`) con sitio público de descubrimiento, `/evento/[slug]` con checkout móvil sin registro obligatorio, `/orden/[publicId]` con QR, descarga PDF y reenvío, `/organizador/[slug]`, `/privacidad`, `/terminos`, panel completo (`/panel`, `/panel/eventos`, wizard `/panel/eventos/nuevo`, `/panel/ventas`, `/panel/asistentes`, `/panel/configuracion`) y Scanner PWA (`/panel/accesos`) con lector de cámara `jsQR`.
- **Verificación (`E1.6`):**
  - `typecheck` en verde para `@simple/types`, `@simple/auth`, `@simple/api` y `@simple/tickets`.
  - Suite Vitest `src/modules/tickets/tickets.test.ts` y build de producción Next.js verificados.

## [0.1.0-alpha] — 2026-12-06

### Fase 0 — Auditoría y Documentación Fundacional
- Auditoría del monorepo `Simple` (`fbf019a`) y creación de la suite documental en `docs/simpletickets/`.
