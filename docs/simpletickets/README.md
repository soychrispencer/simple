# SimpleTickets

**La plataforma simple para vender y gestionar entradas — sin comisión por venta.**

Vertical de ticketing y gestión de eventos del ecosistema **Simple**, orientada inicialmente al mercado chileno (`CLP`, `es-CL`, `America/Santiago`).

## Propuesta de valor

> *"Tus eventos, tus entradas, tu dinero. Sin comisiones por venta."*

SimpleTickets cobra por el acceso a herramientas SaaS (planes o licencia por evento), no un porcentaje de cada entrada vendida. El dinero de las ventas llega directamente a la cuenta de pasarela conectada por el organizador (Mercado Pago OAuth en el MVP, con `marketplace_fee = 0`).

> **Transparencia financiera:** Sin comisión de SimpleTickets no significa procesamiento gratuito. Las pasarelas de pago aplican sus propias tarifas de procesamiento y plazos de liquidación al organizador.

## Estado actual del proyecto

- **Fase 0 (Auditoría y Arquitectura):** Completada.
- **Fases 1–4 (MVP, Operación Pro, SaaS y Diferenciación):** Implementadas y verificadas localmente (`0208_simpletickets_foundation`, `0209_simpletickets_fase4`, `apps/simpletickets`, `services/api/src/modules/tickets`, `apps/simpleadmin/src/app/tickets`).
- **Pendiente de validación externa:** Pruebas pagadas end-to-end en sandbox de Mercado Pago con SMTP real y validación comercial con productores piloto (ver [ROADMAP.md](./ROADMAP.md) y [CHANGELOG.md](./CHANGELOG.md)).

## Stack tecnológico

- **Frontend (`apps/simpletickets`, puerto `3006`):** Next.js 16 (App Router, `standalone`) + React 19 + Tailwind CSS v4 + `@simple/ui` + `@simple/auth` + `@simple/config` + `@simple/types` + `@tabler/icons-react`.
- **Backend (`services/api/src/modules/tickets`, puerto `4000`):** Hono + TypeScript + Zod + Drizzle ORM dentro del monolito modular `@simple/api`.
- **Base de datos:** PostgreSQL con migraciones versionadas en `services/api/drizzle/`.
- **Storage:** `StorageProvider` de Simple (`local` en desarrollo, Cloudflare R2 en producción).
- **Emails:** `nodemailer` vía `lib/auth-email.ts` + outbox transaccional `ticket_deliveries`.

## Índice de documentación

- [PRINCIPLES.md](./PRINCIPLES.md) — Principios de producto, arquitectura y negocio
- [PRODUCT.md](./PRODUCT.md) — Definición funcional completa y segmentos
- [BUSINESS_MODEL.md](./BUSINESS_MODEL.md) — Modelo SaaS, planes propuestos e hipótesis
- [ARCHITECTURE.md](./ARCHITECTURE.md) — Arquitectura modular e integración con Simple Core
- [DATABASE.md](./DATABASE.md) — Modelo relacional, restricciones e índices
- [API.md](./API.md) — Endpoints públicos, panel, webhooks y administración
- [PAYMENTS.md](./PAYMENTS.md) — Estrategia de pagos, pasarelas y no-custodia
- [SECURITY.md](./SECURITY.md) — Seguridad técnica, Ley 21.719 y protección al consumidor
- [ROADMAP.md](./ROADMAP.md) — Fases, entregables y criterios de aceptación
- [DEPLOYMENT.md](./DEPLOYMENT.md) — Despliegue, variables de entorno y checklist pagado
- [CHANGELOG.md](./CHANGELOG.md) — Registro cronológico de cambios reales
