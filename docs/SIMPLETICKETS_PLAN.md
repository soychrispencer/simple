# SimpleTickets — Plan de Producto y Arquitectura

> **Estado actualizado (22 de diciembre de 2026):** Fases 0 a 5 implementadas y verificadas localmente (migraciones `0208`, `0209`, `0250`, `0251` y `0252`). Sin publicar. Antes de vender de verdad faltan el dominio definitivo, la validación pagada con Mercado Pago según [SIMPLETICKETS_PAID_VALIDATION.md](./SIMPLETICKETS_PAID_VALIDATION.md) y los puntos de [DEPLOYMENT.md](./simpletickets/DEPLOYMENT.md).
>
> La documentación viva y completa de SimpleTickets reside en [docs/simpletickets/README.md](./simpletickets/README.md).

## Propuesta

SimpleTickets es la ticketera del ecosistema Simple para crear, vender y validar entradas **sin comisión de plataforma por venta**. Cada organizador conecta su propia cuenta de Mercado Pago mediante OAuth, recibe el dinero directamente y asume únicamente el costo de procesamiento informado por su pasarela.

## Decisiones vigentes

- **App y marca:** `SimpleTickets` (`@simple/tickets`, puerto `3006`), acento `#0E7490` / `#22D3EE` (definido en `@simple/config`).
- **Comisión Simple por venta:** `0%`, forzada en base de datos y preferencias de pago.
- **Custodia:** Cero custodia de fondos; pago directo a la cuenta Mercado Pago del organizador.
- **Stack:** Next.js 16 + React 19 + Tailwind CSS v4 + `@simple/ui` + `@simple/auth`, respaldado por `@simple/api` (Hono + Drizzle ORM + PostgreSQL).

## Referencias

- [Visión y producto](./simpletickets/PRODUCT.md)
- [Arquitectura](./simpletickets/ARCHITECTURE.md)
- [Modelo de datos](./simpletickets/DATABASE.md)
- [Pagos](./simpletickets/PAYMENTS.md)
- [Roadmap y estado real](./simpletickets/ROADMAP.md)
