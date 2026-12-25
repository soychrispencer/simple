# Simple

Monorepo de las apps de Simple: frontend en Next.js, API en Hono y paquetes compartidos.

Antes de cambiar algo, lee [AGENTS.md](AGENTS.md): ahí están las reglas de diseño y de piezas comunes.

## Stack

- **Frontend:** Next.js 16 + React 19 + Tailwind CSS
- **Backend:** Hono + TypeScript + Zod + Drizzle ORM
- **Base de datos:** PostgreSQL
- **Monorepo:** pnpm workspaces
- **Deploy:** Docker + Coolify

## Apps

| App | Puerto | Descripción |
|-----|--------|-------------|
| `@simple/admin` | 3000 | Panel administrativo |
| `@simple/plataforma` | 3001 | Portada de Simple (`simpleplataforma.app`) |
| `@simple/autos` | 3002 | Marketplace de vehículos |
| `@simple/propiedades` | 3003 | Marketplace de propiedades |
| `@simple/agenda` | 3004 | Agenda y reservas para profesionales |
| `@simple/serenatas` | 3005 | Marketplace de serenatas y eventos musicales |
| `@simple/tickets` | 3006 | Entradas y eventos |
| `@simple/resto` | 3007 | Local, pedidos y carta para restaurantes |
| `@simple/fans` | 3008 | Comunidad y suscripciones de creadores |
| `@simple/tiendas` | 3009 | Tiendas online sin comisión (`simpletiendas.app`) |
| `@simple/api` | 4000 | Backend API |

## Paquetes compartidos

| Paquete | Descripción |
|---------|-------------|
| `@simple/ui` | Componentes de UI reutilizables |
| `@simple/utils` | Utilidades (pagos, mensajes, notificaciones, etc.) |
| `@simple/types` | Tipos TypeScript compartidos |
| `@simple/config` | Configuración de marca y URLs |
| `@simple/auth` | Contexto de autenticación |
| `@simple/logger` | Logger estructurado |
| `@simple/marketplace-header` | Encabezado compartido |
| `@simple/simulador-ui` | Simulador de crédito y sus PDF |

Las versiones de las librerías compartidas se declaran una sola vez, en el `catalog` de `pnpm-workspace.yaml`.

## Requisitos

- Node.js >= 22
- pnpm instalado globalmente
- PostgreSQL (para el API)

## Quick Start

```bash
pnpm install
pnpm run dev:all
```

## Comandos

```bash
# Desarrollo
pnpm run dev:all              # Todas las apps + API (webpack; menos RAM)
pnpm run dev:all agenda tickets  # Solo esas apps + API
pnpm run dev:all:turbo        # Igual, con Turbopack (más rápido, mucho más RAM)
pnpm run dev:api              # Solo API
pnpm run dev:autos            # Solo SimpleAutos (Turbopack)
pnpm run dev:propiedades      # Solo SimplePropiedades
pnpm run dev:agenda           # Solo SimpleAgenda
pnpm run dev:serenatas        # Solo SimpleSerenatas
pnpm run dev:tickets          # Solo SimpleTickets
pnpm run dev:tiendas          # Solo SimpleTiendas (:3009)
pnpm run dev:simplefans       # Solo SimpleFans (:3008)
pnpm run dev:simpleplataforma # Solo la portada (:3001)
pnpm run dev:ui:watch         # Recompila @simple/ui al editar el paquete compartido

# Build
pnpm run build                # Todas las apps y paquetes
pnpm run build:packages       # Solo los paquetes compartidos que cambiaron

# Validación
pnpm run lint                 # ESLint
pnpm run typecheck            # Compila los paquetes y revisa tipos en apps y API
pnpm run test                 # Pruebas unitarias

# Base de datos
pnpm run db:generate          # Generar migraciones
pnpm run db:migrate           # Aplicar migraciones
pnpm run db:seed              # Seed inicial
```

## Estructura

```
apps/               Aplicaciones Next.js
packages/           Librerías compartidas (ui, utils, types, config, auth, logger)
services/api/       Backend Hono + PostgreSQL
docs/               Documentación de deploy
scripts/            Scripts de mantenimiento y deploy
infrastructure/     Workers de Cloudflare
```

## Deploy

Ver `docs/DEPLOYMENT_PLAYBOOK.md` y `docs/COOLIFY_DEPLOYMENT.md`.
