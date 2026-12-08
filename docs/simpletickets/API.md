# API de SimpleTickets (`@simple/api`)

Todos los endpoints del backend corren bajo `@simple/api` (`:4000`) y son consumidos por `apps/simpletickets` mediante el proxy same-origin `/api/*`.

## 1. Endpoints Públicos (`/api/public/tickets/*`)

| Método | Ruta | Propósito |
|---|---|---|
| `GET` | `/api/public/tickets/events` | Catálogo público de eventos publicados con filtros (`q`, `category`, `commune`, `from`, `to`) |
| `GET` | `/api/public/tickets/events/:slug` | Detalle público de evento, recinto, organizador y tipos de entrada activos (acepta `?code=` para desbloquear tipos `code_only`) |
| `POST` | `/api/public/tickets/events/:slug/coupon-preview` | Valida cupón y precalcula descuento antes de iniciar el pago |
| `GET` | `/api/public/tickets/organizers/:slug` | Perfil público del organizador y sus eventos publicados |
| `POST` | `/api/public/tickets/events/:slug/checkout` | Crea reserva temporal (15 min), orden (`awaiting_payment` o `paid` si es `$0`) y preferencia MP si corresponde (`idempotencyKey` obligatorio, rate-limited) |
| `GET` | `/api/public/tickets/orders/:publicId` | Estado público de la orden y tickets emitidos (solo con `token` de acceso de la orden o sesión verificada), con código QR |
| `GET` | `/api/public/tickets/orders/:publicId/tickets/:code/pdf` | Descarga PDF de entrada individual (protegido por token de orden) |
| `POST` | `/api/public/tickets/orders/:publicId/resend` | Reenvío rate-limited del correo con entradas digitales |
| `POST` | `/api/public/tickets/events/:slug/waitlist` | Inscripción en lista de espera cuando no quedan cupos disponibles |
| `POST` | `/api/public/tickets/orders/:publicId/tickets/:code/transfer` | Transferencia controlada de entrada con rotación criptográfica del código QR |

## 2. Webhooks de Pago (`/api/tickets/payments/*`)

| Método | Ruta | Propósito |
|---|---|---|
| `POST` | `/api/tickets/payments/mercadopago/webhook` | Receptor autenticado de notificaciones Mercado Pago (`x-signature` + verificación S2S `GET /v1/payments/:id` con token del organizador) |
| `POST` | `/api/tickets/billing/webhook` | Webhook IPN de Mercado Pago plataforma para activar licencias y suscripciones SaaS |

## 3. Endpoints Privados del Organizador (`/api/tickets/*`)

Requieren sesión verificada (`requireVerifiedSession`) y membresía vigente en el espacio (`account_id` activo en `account_users`):

| Método | Ruta | Propósito |
|---|---|---|
| `GET` | `/api/tickets/overview` | Resumen del panel (eventos, organizador, estado conexión Mercado Pago, blockers de runtime, métricas) |
| `PATCH` | `/api/tickets/organizer` | Actualiza perfil del organizador (nombre, slug, bio, email de soporte, datos legales) |
| `POST` | `/api/tickets/media/upload` | Subida de portada de evento o logo de organizador vía `StorageProvider` |
| `GET` | `/api/tickets/venues` | Lista recintos de la organización |
| `POST` | `/api/tickets/venues` | Crea recinto |
| `GET` | `/api/tickets/events` | Lista eventos de la organización |
| `POST` | `/api/tickets/events` | Crea evento borrador o publicado con tipos de entrada |
| `GET` | `/api/tickets/events/:eventId` | Detalle completo para edición (incluye vista previa de borrador) |
| `PATCH` | `/api/tickets/events/:eventId` | Actualiza evento, tipos de entrada o estado (`publish`, `pause`, `complete`) |
| `POST` | `/api/tickets/events/:eventId/duplicate` | Duplica un evento como borrador |
| `POST` | `/api/tickets/events/:eventId/cancel` | Cancela evento, libera reservas, anula gratis y coordina reembolsos totales MP |
| `GET` | `/api/tickets/sales` | Listado paginado por cursor de órdenes + resumen financiero (bruto, pasarela, neto, Simple fee `$0`) |
| `GET` | `/api/tickets/sales/export` | Exportación CSV sanitizada de ventas y conciliación |
| `GET` | `/api/tickets/sales/:publicId` | Detalle de orden, pagos, entregas y reembolsos |
| `POST` | `/api/tickets/sales/:publicId/resend` | Reenvía entradas digitales de una orden pagada |
| `POST` | `/api/tickets/sales/:publicId/refund` | Devolución total vía pasarela Mercado Pago registrada en `ticket_refunds` |
| `GET` | `/api/tickets/events/:eventId/attendees` | Padrón de asistentes y tickets, búsqueda y filtros |
| `GET` | `/api/tickets/events/:eventId/attendees/export` | Exportación CSV sanitizada de asistentes (hasta 10.000 filas) |
| `POST` | `/api/tickets/tickets/:ticketId/void` | Anula manualmente una entrada individual |
| `GET` | `/api/tickets/events/:eventId/access/overview` | Resumen en vivo de ingresos, puertas y últimas validaciones |
| `POST` | `/api/tickets/events/:eventId/access-points` | Crea puntos de acceso (puertas) configurables |
| `POST` | `/api/tickets/events/:eventId/checkin` | Validación atómica de QR o código manual en puerta (`idempotencyKey` obligatorio) |
| `GET` | `/api/tickets/coupons` | Lista cupones y códigos de invitación |
| `POST` | `/api/tickets/coupons` | Crea cupón porcentual, fijo o de cortesía con restricciones opcionales |
| `PATCH` | `/api/tickets/coupons/:couponId` | Edita o pausa cupón existente |
| `DELETE` | `/api/tickets/coupons/:couponId` | Elimina o desactiva cupón |
| `GET` | `/api/tickets/reports` | Reportes agregados por día, tipo de entrada, cupón y tasa de asistencia |
| `GET` | `/api/tickets/staff` | Lista titulares del espacio y asignaciones granulares en SimpleTickets |
| `POST` | `/api/tickets/staff` | Asigna rol (`organizer_admin`, `producer`, `finance`, `access`, `marketing`) por email y alcance |
| `DELETE` | `/api/tickets/staff/:assignmentId` | Remueve asignación de colaborador |
| `GET` | `/api/tickets/organizers` | Lista todas las marcas organizadoras del espacio |
| `POST` | `/api/tickets/organizers` | Crea marca organizadora adicional (controlado por límite de plan `maxOrganizersPerAccount`) |
| `PATCH` | `/api/tickets/organizers/:organizerId` | Edita una marca organizadora específica |
| `GET` | `/api/tickets/promoters` | Lista promotores y métricas de atribución (`ordersCount`, `ticketsSold`, `revenueGenerated`, `estimatedCommission`) |
| `POST` | `/api/tickets/promoters` | Crea promotor y código `?ref=` para atribución por evento |
| `PATCH` | `/api/tickets/promoters/:promoterId` | Edita o pausa promotor |
| `DELETE` | `/api/tickets/promoters/:promoterId` | Elimina promotor |
| `GET` | `/api/tickets/billing` | Estado del plan activo, uso vs límites de `ticket_plan_configs`, licencias disponibles y planes |
| `POST` | `/api/tickets/billing/checkout` | Crea orden SaaS en Core `payment_orders` y preferencia Mercado Pago para plan Evento / Pro / Productora |
| `POST` | `/api/tickets/billing/verify` | Verifica pago S2S y activa `ticket_event_licenses` idempotente |
| `GET` | `/api/tickets/events/:eventId/seat-map` | Obtiene mapa de sectores y asientos numerados del evento |
| `PUT` | `/api/tickets/events/:eventId/seat-map` | Configura o actualiza sectores/filas/columnas de asientos |
| `GET` | `/api/tickets/events/:eventId/waitlist` | Lista interesados registrados en la lista de espera del evento |
| `POST` | `/api/tickets/events/:eventId/waitlist/notify` | Envía aviso por correo a quienes esperan cupos disponibles |
| `GET` | `/api/tickets/developers` | Lista API Keys (`stk_live_...`), endpoints webhook y entregas recientes |
| `POST` | `/api/tickets/developers/api-keys` | Genera nueva API Key para productoras |
| `DELETE` | `/api/tickets/developers/api-keys/:keyId` | Revoca API Key |
| `POST` | `/api/tickets/developers/webhooks` | Registra endpoint webhook saliente firmado HMAC-SHA256 |
| `DELETE` | `/api/tickets/developers/webhooks/:endpointId` | Elimina endpoint webhook |
| `POST` | `/api/tickets/developers/webhooks/:endpointId/test` | Envía evento `ping.test` firmado |

## 4. API Pública para Productoras (`/api/v1/tickets/*`)

Autenticada vía `Authorization: Bearer stk_live_...`:

| Método | Ruta | Propósito |
|---|---|---|
| `GET` | `/api/v1/tickets/events` | Catálogo de eventos y tipos de entrada de la productora |
| `GET` | `/api/v1/tickets/events/:eventId/orders` | Órdenes de un evento |
| `GET` | `/api/v1/tickets/events/:eventId/attendees` | Asistentes, estado check-in y asiento asignado |

## 5. Consola Administrativa (`SimpleAdmin`: `/api/admin/tickets/*`)

Requiere sesión con rol `admin` o `superadmin` (sin acceso a `mpAccessToken` / `mpRefreshToken` de organizadores):

| Método | Ruta | Propósito |
|---|---|---|
| `GET` | `/api/admin/tickets/overview` | KPIs, organizadores, eventos, incidentes de webhooks/revisión/devoluciones, auditoría y planes |
| `PATCH` | `/api/admin/tickets/plans/:planId` | Edita precios CLP, límites JSONB, vigencia o estado `isHypothesis` de `ticket_plan_configs` |
| `POST` | `/api/admin/tickets/organizers/:accountId/grant-license` | Otorga licencia piloto (`event`, `pro` o `producer`) a un organizador |

## 6. Integración OAuth Compartida (Core)

- `GET /api/integrations/mercadopago?vertical=tickets`
- `GET /api/integrations/mercadopago/connect?vertical=tickets`
- `POST /api/integrations/mercadopago/disconnect` con `{ vertical: 'tickets' }`
