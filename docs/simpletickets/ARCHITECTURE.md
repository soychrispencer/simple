# Arquitectura de SimpleTickets

## 1. Principio rector: Monolito modular en Simple Core

SimpleTickets se integra como una vertical de primera clase dentro del monorepo `Simple`:

- **Frontend dedicado:** `apps/simpletickets` (Next.js 16, puerto `3006`, `@simple/tickets`), usando el proxy same-origin `/api/*` → `@simple/api` para mantener cookies de sesión first-party.
- **Dominio backend aislado:** `services/api/src/modules/tickets/` montado bajo `/api/tickets` (privado) y `/api/public/tickets` (público) dentro de `@simple/api` (Hono, puerto `4000`).
- **Base de datos compartida con aislamiento por esquema lógico:** `services/api/src/db/schema/tickets.ts` con prefijo `ticket_*` y llaves foráneas a `users.id` y `accounts.id` de Simple Core.

## 2. Integración con Simple Core

| Capacidad | Módulo Core utilizado | Adaptación necesaria |
|---|---|---|
| Identidad y sesión | `modules/auth/*`, `@simple/auth` | Ninguna en flujo auth; `cors.ts` agrega `localhost:3006` y `simpletickets.app` |
| Organizaciones y miembros | `accounts`, `account_users`, `account_invitations` | Roles granulares de ticketing en `ticket_staff_assignments` |
| OAuth pasarela | `modules/mercadopago/integration-router.ts` | Agregar vertical `'tickets'` en `oauth-state.ts` y `operator-store.ts` sobre `ticket_organizers` |
| Almacenamiento de imágenes | `StorageProvider` (`local` / `cloudflare-r2`) | Endpoint de subida de portada/logo para eventos y organizadores |
| Emails transaccionales | `lib/auth-email.ts` + `lib/email-brand.ts` | Agregar perfil de marca `'simpletickets'` + outbox `ticket_deliveries` |
| UI y Design System | `@simple/ui`, `@simple/config`, `@simple/marketplace-header` | Tokens `--accent: #0E7490` (dark `#22D3EE`) sobre base `#111111` / `#FFFFFF` / `#F2F2F2` |

## 3. Reglas de consistencia y concurrencia

1. **Sin cachés en memoria para datos mutables:** A diferencia de módulos legados de `listings` en `index.ts`, todas las operaciones de SimpleTickets consultan y bloquean directamente en PostgreSQL.
2. **Prevención de sobreventa y deadlocks:**
   - Las reservas de checkout adquieren `SELECT ... FOR UPDATE` sobre las filas de `ticket_types` ordenadas ascendentemente por `id`.
   - Verifican `sold_count + reserved_count + qty <= quota` y capacidad total del evento.
   - Crean registros en `ticket_inventory_reservations` con `expires_at` (15 minutos por defecto).
   - Un cron cada 1 minuto (`services/api/src/modules/tickets/cron.ts`) + limpieza inline al consultar/crear checkout liberan reservas expiradas.
3. **Desacoplamiento de pasarela:**
   - `PaymentGatewayAdapter` abstrae creación de preferencia, verificación server-to-server y reembolsos.
   - En Fase 1 se implementa `MercadoPagoTicketsGateway` usando las credenciales OAuth del organizador.
4. **Validación atómica de acceso:**
   - El check-in ejecuta `UPDATE tickets SET status = 'used', checked_in_at = NOW() WHERE id = $1 AND status = 'valid' RETURNING *` dentro de una transacción junto con el registro inmutable en `ticket_checkins`.
   - Un índice único parcial `UNIQUE (ticket_id) WHERE result = 'admitted'` garantiza a nivel físico que ningún ticket pueda admitirse dos veces bajo concurrencia.
5. **Entrega confiable de correos:**
   - Cada correo de entrada o reembolso se registra en `ticket_deliveries` (`queued` → `sent` / `failed`), con reintento automático en `cron.ts` y descarga/visualización instantánea en `/orden/[publicId]`.
