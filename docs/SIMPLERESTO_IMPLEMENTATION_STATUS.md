# SimpleResto — Estado de implementación

Fuente de verdad del avance real de SimpleResto. Si otro documento contradice este, manda
este archivo y el código enlazado. Cada estado "Hecho" debe apuntar a código existente.

**Última auditoría:** 2026-12-05 · rama `feat/simpleresto-fundacion` (desde `main` 16e35e1).

Documentos relacionados: [`SIMPLERESTO_PRINCIPLES.md`](./SIMPLERESTO_PRINCIPLES.md) (constitución),
[`SIMPLERESTO_ARCHITECTURE.md`](./SIMPLERESTO_ARCHITECTURE.md) (ADRs),
[`SIMPLERESTO_PLAN.md`](./SIMPLERESTO_PLAN.md) (fases), [`SIMPLERESTO_DOMAIN.md`](./SIMPLERESTO_DOMAIN.md)
(contratos de API, eventos y esquema).

---

## 1. Hallazgo de la auditoría

`SIMPLERESTO_WAVES.md` y `SIMPLERESTO_MASTER_ALIGNMENT.md` declaraban hechas las fases
T0–T12, las oleadas 1–8 y las fases 0–8 del documento maestro. **Ese código no estaba en el
repositorio ni en su historial** (226 commits, todas las ramas locales y remotas):

- No existían `apps/simpleresto`, `services/api/src/modules/resto`, tablas `resto_*`,
  `modules/uber-direct`, `VERTICAL_CONFIG_RESTO`, `emitRestoTimeline` ni el script `dev:resto`.
- Las migraciones citadas (`0164_simpleresto_product_image`, `0165_simpleresto_uber_direct`)
  no existen: `0164` y `0165` son de Instagram y del timeline.
- `SIMPLETICKETS_PLAN.md` tiene el mismo problema (dice "implementada"; no hay app).

**Resolución:** ambos documentos quedan marcados como históricos/no implementados y este
archivo pasa a registrar el estado real. La arquitectura aprobada no cambia.

## 2. Qué existía antes de esta rama

| Pieza | Ubicación | Uso |
|---|---|---|
| Constitución y ADR-001…023 | `docs/SIMPLERESTO_PRINCIPLES.md`, `docs/SIMPLERESTO_ARCHITECTURE.md` | Vigentes |
| Lenguaje Core | `docs/SIMPLE_PLATFORM_LANGUAGE.md` | Vigente |
| Brand config (nombre, título, `siteUrl` :3007) | `packages/config/src/index.ts` | Reutilizado; acento actualizado a `#FAB42F` |
| Wordmark vectorial "Resto" | `packages/config/src/brand-vectors.ts` | Reutilizado |
| Logos identidad-05, avatares, carpeta de ads | `brand/` | Reutilizado |
| `appId` `simpleresto` (detección por host/puerto 3007) | `packages/auth/src/auth-context.tsx`, `google-oauth.ts` | Reutilizado (solo frontend) |
| `brandAppId` `simpleresto` | `packages/marketplace-header` | Reutilizado |
| Dominio `simpleresto.app` | — | **Diferido** por el dueño (18-nov-2026). `RESTO_APP_URL` debe seguir ausente en Coolify |

## 3. Core reutilizado (no se duplica)

| Capacidad | Dónde | Cómo lo usa Resto |
|---|---|---|
| Identidad y sesión | `modules/auth`, `@simple/auth` | `authUser` + `requireVerifiedSession` |
| Business | `accounts` | `businessId = accounts.id` de la membresía predeterminada |
| Membresías y roles | `account_users` (`owner`/`admin`/`agent`) | Owner = `owner`; Staff = `admin`/`agent` |
| Timeline | `timeline_events` | Desde T5 para hechos visibles (venta, cierre de caja) |
| Mercado Pago operador | `modules/mercadopago` | Fase posterior (cobro online) |
| Suscripciones | `modules/billing`, `modules/subscriptions` | T12 (plan de lanzamiento) |
| Media | `modules/media` | T3 (fotos de productos) |
| UI | `@simple/ui` (`PanelShell`, `PanelButton`, tema) | Toda la app |
| Migraciones post-journal | `db/apply-post-journal-migrations.ts` | `0230_simpleresto_foundation` |

## 4. Qué se construyó en esta rama

Ver la sección 6 para el detalle por fase. Resumen:

- **Core de dominio (nuevo, reutilizable):** `services/api/src/modules/platform/domain/`
  con envelope de eventos versionados, outbox transaccional, publicador idempotente,
  idempotencia de commands y modelo de errores.
- **Money:** `packages/utils/src/platform/money.ts` (enteros + moneda), compartido por API y apps.
- **Vertical registrada:** `vertical-config`, timeline, auth API, admin, correo, scripts de desarrollo.
- **API `/api/resto/v1`:** contexto Business/Location, Location automática, settings y capabilities.
- **App `apps/simpleresto`:** shell con marca, autenticación, panel y onboarding del local.

## 5. Qué debe corregirse (fuera de esta rama)

| Tema | Acción |
|---|---|
| `SIMPLETICKETS_PLAN.md` dice "implementada" sin código | Auditar y corregir con el mismo criterio |
| Migración `0202` | Si la rama SimpleFans agrega más migraciones antes del merge, renumerar al mergear |
| `RESTO_APP_URL` prohibido en `coolify-env-audit.mjs` | Cambiar a esperado solo cuando se compre el dominio (T12) |

## 6. Estado por fase

Leyenda: **Hecho** (código + pruebas + demo) · **En curso** · **Pendiente** · **Bloqueado**.

| Fase | Alcance | Estado | Evidencia / falta |
|---|---|---|---|
| T0 | Shell, marca, auth, `X-Simple-App`, Location inicial | **Hecho** | App `apps/simpleresto` (:3007), verificada en claro/oscuro, escritorio/móvil |
| T1 | Outbox, idempotencia, Money, errores, eventos versionados | **Hecho** | `modules/platform/domain`, reutilizable por otras verticales |
| T2 | Location, settings, capabilities, Owner/Staff, aislamiento | **Hecho (1 local)** | Falta: selector multi-local e invitar Staff desde Resto (usa el equipo Core) |
| T3 | Catalog mínimo | **Hecho** | Categorías, productos, precio y agotado por local; pantalla Menú tras el flag `catalog`. Falta: variantes, modificadores, fotos y reordenar arrastrando |
| T4 | Ordering | Pendiente | Depende de T3 |
| T5 | Settlement | Pendiente | Depende de T4 |
| T6 | POS | Pendiente | Depende de T5 |
| T7 | Hoy | Pendiente | Depende de T5 |
| T8 | Cocina | Pendiente | Depende de T4 |
| T9 | Clientes | Pendiente | Decidir adaptador vs relaciones de cuenta existentes |
| T10 | IA v0 | Pendiente | Depende de T3; requiere presupuesto de IA |
| T11 | Pickup y menú público | Pendiente | Depende de T5 |
| T12 | Hardening y producción | **Bloqueado** en parte | Falta comprar `simpleresto.app` y crear el servicio en Coolify |

## 7. Detalle de la entrega actual

_Se completa al cerrar la fase con los resultados de pruebas y la verificación en navegador._

## 8. Dependencias externas

| Necesidad | Fase | Estado |
|---|---|---|
| Dominio `simpleresto.app` + DNS | T12 | Diferido por el dueño |
| Servicio Coolify `simpleresto` | T12 | No creado |
| Callbacks Google OAuth y Mercado Pago de producción | T12 / cobro online | Pendiente del dominio |
| Credenciales de IA con presupuesto | T10 | Existe `GOOGLE_AI_API_KEY` en la API; falta definir límites |
| Proveedor de boleta electrónica (SII) | Post-MVP | Sin integración; no se promete facturación legal |

## 9. Riesgos

| Riesgo | Mitigación |
|---|---|
| Volver a documentar como hecho algo inexistente | Cada estado "Hecho" enlaza código y pruebas |
| Rama de SimpleFans en paralelo en la misma copia | Resto se desarrolla en un worktree aislado desde `main` |
| Outbox nuevo en el Core afecta a otras verticales | Tablas y helpers nuevos, opt-in; nadie más los usa todavía |
| Publicador del outbox en varias réplicas | `FOR UPDATE SKIP LOCKED` + `platform_processed_events` |
| Cron y publicador corriendo en dos APIs locales | Publicador idempotente; crons existentes ya están apagados fuera de producción |

### §7 — Resultado verificado (2026-12-05)

- Tests: 4 archivos, 33 tests OK (platform/domain, resto shared/tenant con Postgres real, Money).
- Typecheck: `services/api` y `apps/simpleresto` sin errores.
- Navegador (API worktree :4010 + app :3007, modo oscuro): landing → `/panel` redirige a `/panel/empezar` sin local → validación cliente → crea local → Inicio con checklist real → Ajustes guarda dirección/teléfono (version 2) → activa "Cocina con pantalla" (version 3).
- DB: 3 eventos (`location.created`, `location.settings_updated`, `location.capability_changed`) publicados por el outbox con correlationId, procesados 1 vez por `resto.realtime_fanout`; 3 claves de idempotencia; sin esquemas `resto_test_*` residuales.
- Incidente local: el worktree tenía los SQL con CRLF distinto a main y el runner post-journal re-ejecutó 0142–0147 (todas idempotentes, sin cambios de datos; 0148 revertida). Corregido copiando los bytes de main. **Riesgo:** el hash del runner depende de los finales de línea.
- Modo claro y móvil verificados (2026-12-06); botones principales a ancho completo en móvil. Contratos y eventos en [SIMPLERESTO_DOMAIN.md](./SIMPLERESTO_DOMAIN.md).
- Siguiente: T3 (Catalog: categorías, productos, variantes y precios en `Money`).

### T3 — Catalog mínimo (2026-12-06)

- API: 11 rutas bajo `/locations/:locationId` (ver [SIMPLERESTO_DOMAIN.md §3](./SIMPLERESTO_DOMAIN.md)), migración `0231_simpleresto_catalog`, 9 tipos de evento v1.
- Tests: 5 archivos, 44 tests OK (11 nuevos de Catalog contra Postgres). El entorno de pruebas se extrajo a `modules/resto/test-support.ts` y lo usan Tenant y Catalog.
- Navegador (API :4010 con `RESTO_FLAGS_ENABLED=catalog`, app :3007): carta vacía → crear categoría → crear "Latte" a $3.500 en Cafés → marcar agotado (pasa a "0 a la venta") → editar precio a $3.900 y descripción. Verificado en claro (ancho tablet) y oscuro (1280 px). La DB coincide y los eventos quedaron publicados.
- Corregido durante la verificación: el modal decía "Producto actualizado" sin cambios; crear categoría con la carta vacía no daba confirmación; Inicio decía "Agrega tus productos" aunque ya existieran.
- La carta sigue **apagada por defecto** (`RESTO_RELEASED_FLAGS` vacío). Para verla: `RESTO_FLAGS_ENABLED=catalog` en la API, o `settings.flags.catalog = true` en el local.
- Siguiente: T4 (Ordering: abrir pedido, agregar/quitar ítems con snapshot de precio, cancelar, versión).
