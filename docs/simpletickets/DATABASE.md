# Modelo de Datos — SimpleTickets

Todas las tablas de SimpleTickets utilizan `uuid` PK (`defaultRandom()`), timestamps UTC en PostgreSQL y referencia obligatoria a `accounts.id` (`account_id`) para aislamiento estricto por organización.

## 1. Tablas Core reutilizadas (sin duplicación)

- `users`: Identidad del usuario (organizador, staff o comprador autenticado opcional).
- `accounts`: Organización / espacio de trabajo propietario de los recursos de ticketing.
- `account_users` y `account_invitations`: Membresía base al espacio (`owner`, `admin`, `agent`).
- `subscriptions` y `payment_orders`: Facturación SaaS propia de Simple (separada de ventas de entradas).
- `platform_notifications`: Notificaciones in-app dentro del panel.

## 2. Tablas de dominio SimpleTickets (`services/api/src/db/schema/tickets.ts`)

| Tabla | Propósito | Restricciones e índices clave |
|---|---|---|
| `ticket_organizers` | Perfil público de organizador/marca y credenciales OAuth MP del organizador | `UNIQUE (slug)`, `INDEX (account_id)` |
| `ticket_venues` | Recintos reutilizables con comuna, región, dirección y coordenadas | `INDEX (account_id)` |
| `ticket_events` | Eventos, modalidad, fechas, aforo global, visibilidad y estado | `UNIQUE (slug)`, `INDEX (account_id, status)`, `INDEX (status, starts_at)` |
| `ticket_types` | Categorías de entrada, precio CLP, cupo, contadores `sold_count` y `reserved_count` | `CHECK (sold_count >= 0 AND reserved_count >= 0 AND sold_count + reserved_count <= quota)` |
| `ticket_inventory_reservations` | Reservas temporales de cupo durante checkout con TTL | `INDEX (status, expires_at) WHERE status = 'active'`, `INDEX (order_id)` |
| `ticket_orders` | Intención de compra, datos de comprador, totales, `platform_fee_amount = 0` | `UNIQUE (public_id)`, `UNIQUE (event_id, idempotency_key)`, `INDEX (account_id, created_at)` |
| `ticket_order_items` | Detalle inmutable de tipos de entrada comprados por orden | `INDEX (order_id)` |
| `ticket_payments` | Transacción financiera en pasarela externa (monto, fee pasarela, neto, estado) | `UNIQUE (provider, provider_payment_id) WHERE provider_payment_id IS NOT NULL` |
| `ticket_payment_webhook_events` | Bitácora idempotente de notificaciones recibidas de pasarelas | `UNIQUE (provider, external_event_id) WHERE external_event_id IS NOT NULL` |
| `ticket_attendees` | Datos del asistente y registro de consentimiento privacidad / marketing | `INDEX (event_id, email)`, `INDEX (order_id)` |
| `tickets` | Derecho individual de ingreso emitido tras pago confirmado (o gratuito) | `UNIQUE (public_code)`, `INDEX (event_id, status)`, `INDEX (order_id)` |
| `ticket_tokens` | Hash SHA-256 del token criptográfico opaco usado en QR | `UNIQUE (token_hash)`, `INDEX (ticket_id)` |
| `ticket_access_points` | Puertas o puntos de control configurados por evento | `INDEX (event_id)` |
| `ticket_checkins` | Registro inmutable de escaneos y validaciones | `UNIQUE (event_id, idempotency_key)`, `UNIQUE (ticket_id) WHERE result = 'admitted'` |
| `ticket_refunds` | Solicitudes y estados de devolución vinculados al pago original | `UNIQUE (idempotency_key)`, `INDEX (order_id)` |
| `ticket_coupons` | Códigos promocionales (% o monto fijo), vigencia y límites | `UNIQUE (account_id, lower(code))` |
| `ticket_promotions` | Reglas de promociones y campañas | `INDEX (account_id, event_id)` |
| `ticket_promoters` | Promotores y enlaces de atribución por evento | `UNIQUE (event_id, code)` |
| `ticket_staff_assignments` | Roles granulares de SimpleTickets (`organizer_admin`, `producer`, `finance`, `access`, `marketing`) | `UNIQUE (account_id, user_id, COALESCE(event_id, '00000000-0000-0000-0000-000000000000'))` |
| `ticket_deliveries` | Outbox y auditoría de entregas por correo | `INDEX (status, next_retry_at)`, `INDEX (order_id)` |
| `ticket_audit_logs` | Auditoría de operaciones sensibles del dominio | `INDEX (account_id, created_at)` |
| `ticket_plan_configs` | Configuración de planes y límites sin hardcodeo | `UNIQUE (plan_id)` |

## 3. Tablas de la fase 5 (migraciones `0250` a `0252`)

| Tabla | Propósito |
|---|---|
| `ticket_addons`, `ticket_order_addons` | Adicionales por evento y los comprados en cada orden, con cantidad entregada |
| `ticket_refund_requests` | Solicitudes de devolución del comprador. `ticket_ids` vacío significa toda la orden |
| `ticket_resale_listings` | Entradas publicadas en la reventa oficial |
| `ticket_queue_entries` | Turnos de la fila virtual |
| `ticket_campaigns`, `ticket_campaign_recipients`, `ticket_email_optouts` | Mensajes, destinatarios y bajas de correo |
| `ticket_follows`, `ticket_favorites`, `ticket_reviews` | Seguidores, eventos guardados y opiniones |
| `ticket_event_daily_stats` | Visitas y compras iniciadas por día y origen |
| `ticket_gift_cards` | Tarjetas de regalo y saldos a favor |
| `ticket_pass_admissions` | Ingresos de un abono en cada evento |
| `ticket_wallet_movements` | Cargas, consumos y devoluciones de saldo por entrada |
| `ticket_access_requests` | Solicitudes para eventos con aprobación |

En los reportes, una devolución entregada como tarjeta de regalo cuenta como devuelta.
