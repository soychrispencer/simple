# SimpleResto — Plan de construcción

Plan de ejecución para construir SimpleResto desde el estado real del repositorio.
Obedece a [`SIMPLERESTO_PRINCIPLES.md`](./SIMPLERESTO_PRINCIPLES.md) (constitución) y
[`SIMPLERESTO_ARCHITECTURE.md`](./SIMPLERESTO_ARCHITECTURE.md) (ADR-001 a ADR-023). Este
documento no cambia esas decisiones: las ordena en fases entregables.

**Fecha de corte:** 2026-12-05.

---

## 0. Diagnóstico: qué existe de verdad

### 0.1 Hallazgo principal

`SIMPLERESTO_WAVES.md` y `SIMPLERESTO_MASTER_ALIGNMENT.md` marcan como **Hecho** las fases
T0–T12, las oleadas 1–8 y las fases 0–8 del documento maestro. **Ese código no existe en
este repositorio ni en su historial git** (226 commits revisados, todas las ramas):

| Lo que dicen los docs | Realidad |
|---|---|
| `apps/simpleresto` (`@simple/resto`, puerto 3007) | No existe. Nunca se commiteó. |
| `services/api/src/modules/resto` | No existe. |
| Tablas `resto_*` (orders, shifts, payments, print_jobs, inventory, delivery…) | No existen en `db/schema` ni en migraciones. |
| Migración `0164_simpleresto_product_image` | `0164` es `instagram_workspace_integration`. |
| Migración `0165_simpleresto_uber_direct` | `0165` es `timeline_event_idempotency_key`. |
| `modules/uber-direct` | No existe. |
| `VERTICAL_CONFIG_RESTO` en `vertical-config.ts` | No existe (`VerticalId` = autos, propiedades, agenda, serenatas). |
| `emitRestoTimeline` / `TimelineVertical` resto | No existe (`TimelineVertical` no incluye resto). |
| Script `dev:resto` | No existe en `package.json` raíz ni en `dev:all`. |

Lo mismo ocurre con SimpleTickets (`SIMPLETICKETS_PLAN.md` dice "implementada" y no hay
`apps/simpletickets`). Probablemente ese trabajo vivió en otra copia o sesión y se perdió.

**Conclusión:** SimpleResto se construye desde cero sobre una arquitectura ya aprobada. Lo
valioso que sí existe son las decisiones (principios + ADRs) y la marca.

### 0.2 Lo que sí existe y se reutiliza

| Pieza | Dónde | Estado |
|---|---|---|
| Constitución, arquitectura, oleadas | `docs/SIMPLERESTO_*.md` | Vigente como diseño; estados "Hecho" son falsos |
| Brand config (nombre, título, acento `#F4B400`, `siteUrl` :3007) | `packages/config/src/index.ts` | Listo |
| Vectores de marca (wordmark "Resto") | `packages/config/src/brand-vectors.ts` | Listo |
| SVGs identidad-05, avatares IG, carpeta ads | `brand/identity-05/simpleresto/`, `brand/ads/simpleresto/` | Listo |
| `appId` `simpleresto` y detección por host/puerto 3007 | `packages/auth/src/auth-context.tsx`, `google-oauth.ts` | Listo (solo frontend) |
| `brandAppId` `simpleresto` | `packages/marketplace-header` | Listo |
| Dominio `simpleresto.app` | — | **Diferido** por decisión del dueño (18-nov-2026). `RESTO_APP_URL` está marcado como *prohibido* en `scripts/coolify-env-audit.mjs`. |

### 0.3 Core de la plataforma disponible para reusar

- **Cuentas / Business:** `accounts` + membresías `owner | admin | agent` (`modules/accounts`).
- **Timeline:** `timeline_events` con `idempotency_key` único (`modules/platform/timeline-events.ts`).
- **Mercado Pago operador (OAuth):** `modules/mercadopago` (`MercadoPagoOperatorVertical`).
- **Suscripciones / planes:** `modules/billing`, `modules/subscriptions`.
- **Media:** `modules/media` (fotos de productos sin inventar `image_url` suelto).
- **Realtime por SSE en proceso:** patrón `EventEmitter` de `modules/fans/realtime.ts`.
- **Admin:** `apps/simpleadmin` + `modules/admin/snapshots.ts`.
- **Migraciones post-journal:** `services/api/src/db/apply-post-journal-migrations.ts`
  (`POST_JOURNAL_TAGS`). Última usada hoy: `0201` (rama SimpleFans). SimpleResto parte en
  el siguiente número libre al momento de mergear (hoy `0202`).

No existe hoy un **outbox** ni una tabla de **idempotency keys** genérica: hay que crearlos.

---

## 1. Decisiones de partida

Tomadas por defecto para no bloquear; se revisan solo si el dueño las cambia.

1. **Segmento piloto:** local chico de mostrador (café, sanguchería, food truck). Un local,
   un menú corto, sin mesas. Es el camino feliz de la constitución (§3).
2. **Outbox e idempotencia van al Core**, no a `resto_*`. La constitución (§8.5) declara
   Domain Events/Commands como Core desde el día 1: tablas `platform_outbox`,
   `platform_processed_events`, `platform_idempotency_keys` con helpers en
   `modules/platform`. Resto es su primer consumidor.
3. **Owner/Staff** se mapean a membresías existentes: `owner` → Owner; `admin`/`agent` →
   Staff. No se crea un sistema de roles paralelo. `resto_location_members` solo si un
   negocio multi-local necesita roles distintos por local (post-piloto).
4. **Business = `accounts.id`.** `Location` es tabla propia (`resto_locations`) creada
   automáticamente en el primer ingreso al panel (ADR-006).
5. **Fotos vía Media Core**, no `image_url` libre.
6. **Clientes:** antes de crear `resto_customers`, evaluar en R5 si las relaciones de cuenta
   existentes (`account_relationship_*`, address book) cubren el caso. Si no, adaptador con
   `relationshipId` nullable (arquitectura §1.5).
7. **Dominio:** se desarrolla en `localhost:3007` hasta R6. La compra de `simpleresto.app`
   se decide en R6; nada de DNS, CORS ni OAuth de producción antes.
8. **Flags de plataforma apagados en producción** hasta que cada fase pase su demo.

---

## 2. Fases

Cada fase termina con algo **demostrable** (ADR, regla de avance). Una rama y un PR por fase.
Estimaciones en semanas de trabajo enfocado de una persona; son orientativas.

### R0 — Fundación (≈1 semana) · T0 + T1 + T2

**Objetivo:** la vertical existe, autentica y tiene infraestructura de dominio.

Documentación
- Corregir `SIMPLERESTO_WAVES.md` y `SIMPLERESTO_MASTER_ALIGNMENT.md`: estados a
  "Pendiente" con nota del diagnóstico §0.1 (hoy inducen a error).
- Corregir el pie de `SIMPLERESTO_ARCHITECTURE.md` §7 ("Implementación vigente T0–T12").

Registro de la vertical (backend y paquetes)
- `packages/utils/src/platform/vertical-config.ts`: `VerticalId` + `resto`, capabilities.
- `packages/utils/src/platform/timeline-event.ts`: `TimelineVertical` + `resto`.
- `services/api/src/modules/auth/router.ts`: `SimpleUserApp` + `simpleresto`, detección
  host/puerto 3007.
- `services/api/src/modules/admin/snapshots.ts`, `lib/email-brand.ts`,
  `lib/email-brand-logo.ts`: agregar `simpleresto`.
- `scripts/free-dev-ports.mjs` (3007), `package.json` raíz: `dev:resto` y entrada en
  `dev:all` / `dev:all:turbo`.

App
- `apps/simpleresto` (`@simple/resto`) con la forma de `apps/simplefans`: Next 16,
  `@simple/ui`, `@simple/auth` (`appId="simpleresto"`), icon/manifest/robots, landing
  mínima y `/panel`.
- Shell del panel con navegación por modo (§5 constitución): **Vender**, **Pedidos**,
  **Hoy**, **Menú**, **Ajustes**. Ítems ocultos por flag mientras no existan.

API
- `services/api/src/modules/resto/` con folders `shared/` (Money, errores tipados, flags),
  `tenant/`, `catalog/`, `ordering/`, `settlement/`, `reactions/`; montado en
  `/api/resto/v1` desde `src/index.ts`.
- `modules/platform`: outbox (`writeOutbox(tx, event)`), publisher por polling
  (intervalo corto + `FOR UPDATE SKIP LOCKED`), `ProcessedEvent`, middleware
  `Idempotency-Key` con respuesta cacheada.
- `isRestoFeatureEnabled(location, flag)` (ADR-021): defaults por entorno + override en
  `LocationSettings`.

Datos — migración `NNNN_simpleresto_foundation`
- `platform_outbox`, `platform_processed_events`, `platform_idempotency_keys`.
- `resto_locations` (account_id, nombre, slug, timezone, currency `CLP`, settings jsonb con
  capabilities y flags).

Tests
- Money: suma/resta/multiplicación entera, rechazo de monedas mixtas.
- Idempotencia: mismo key ⇒ misma respuesta, sin segunda escritura.
- Outbox: evento escrito en la misma transacción; handler reentregado no duplica.

**Demostrable:** `pnpm run dev:resto` → login en `localhost:3007` → el panel muestra "Mi local"
creado automáticamente y permite editar nombre/zona horaria. Un command de prueba persiste
estado + outbox y rechaza el reintento duplicado.

---

### R1 — Menú (≈1 semana) · T3 + parte de oleada 5

**Objetivo:** cargar la carta en minutos.

- Tablas: `resto_categories`, `resto_products` (account_id, status draft|published|archived,
  `cost_minor` opcional), `resto_product_variants`, `resto_modifier_groups`,
  `resto_modifier_options` (un nivel, sin anidar), `resto_offers` (product × location,
  `amount_minor`), `resto_product_availability`.
- Commands: `CreateCategory`, `CreateProduct`, `UpdateProduct`, `SetVariants`,
  `SetModifiers`, `PublishProduct`, `UnpublishProduct`, `SetOffer`,
  `SetLocationAvailability`. Eventos `product.*`, `offer.changed`, `availability.changed`.
- UI **Menú**: lista por categoría, alta rápida (nombre + precio + foto opcional), editor de
  variantes y adicionales en panel lateral. Con un solo local, el precio se edita como
  "precio" (el Offer queda oculto, arquitectura §6.1).
- **Plantillas de inicio** (café, sandwichería, food truck) para crear 8–12 productos con un
  clic: necesario para cumplir *time-to-first-sale < 15 min*.

**Demostrable:** crear un producto con foto, variante y adicional; publicarlo; verlo vendible.

---

### R2 — Vender y cobrar (≈2 semanas) · T4 + T5 + T6 — el corazón

**Objetivo:** alguien puede vender de verdad con el sistema.

Dominio
- Tablas: `resto_orders` (version, status `open|in_kitchen|ready|completed|cancelled`,
  channel, `public_id`, `shift_id`, fulfillment y pricing como columnas agrupadas o jsonb
  tipado — sin pasar de ~25 columnas, ADR-008), `resto_order_items` (snapshots de nombre,
  precio y modificadores), `resto_shifts` (máx. uno abierto por local: índice único
  parcial), `resto_payments` (method `cash|card_manual|mercadopago|other`, idempotency key).
- Commands: `OpenOrder`, `AddOrderItem`, `UpdateOrderItem`, `RemoveOrderItem`,
  `CancelOrder`, `OpenShift`, `CloseShift`, `CapturePayment`, `CompleteOrder` con
  `expectedVersion` ⇒ `409` con el pedido fresco (ADR-011).
- Contratos HTTP de ADR-020.
- Timeline: `order.completed` y `shift.closed` también escriben en `timeline_events`.

UI **Vender** (touch-first)
- Grilla de productos por categoría + buscador, ticket lateral, cantidad y notas por ítem,
  selector de origen (`tableLabel`: Mostrador, Pickup, Mesa n…).
- Cobrar: efectivo (con vuelto) o tarjeta manual; la UI encadena `CapturePayment` →
  `CompleteOrder` (ADR-017).
- Turno: apertura con fondo inicial y cierre con efectivo esperado vs contado.
- Atajos de teclado en escritorio (buscar, cobrar, nuevo pedido).
- UI **Pedidos**: lista de pedidos abiertos del turno con reanudar/cancelar.

Tests
- Invariantes: snapshots inmutables ante cambio de precio, no completar sin cobertura,
  `locationId` inmutable, un turno abierto por local.
- Concurrencia: dos dispositivos editando el mismo pedido ⇒ uno recibe 409.
- Doble clic en Cobrar ⇒ un solo pago.

**Demostrable:** abrir turno → vender 3 productos con adicionales → cobrar en efectivo →
cerrar turno con cuadre. Medir el tiempo de un usuario nuevo desde registro a primera venta.

---

### R3 — Hoy y Cocina (≈1 semana) · T7 + T8

- **Hoy** (SQL agregado, sin proyecciones): ventas del día, n.º de pedidos, ticket promedio,
  top productos, comparación con el mismo día de la semana pasada, medios de pago. Una
  pregunta: "¿qué está pasando hoy?".
- `SendToKitchen`, `MarkOrderReady`; estado de cocina derivado del pedido (ítem a ítem en V2).
- Reacción realtime: outbox → `EventEmitter` → SSE `/api/resto/v1/locations/:id/stream`
  (patrón de `fans/realtime.ts`; fallback a polling de 3 s, ADR-018).
- UI **Cocina** (pantalla completa, tablet): columnas Nuevo / Preparando / Listo, tiempo
  transcurrido, aviso sonoro opcional. Activable por flag `kitchen.enabled`.

**Demostrable:** pedido enviado desde Vender aparece en Cocina en < 3 s; marcar listo lo
refleja en Pedidos; Hoy muestra la venta.

---

### R4 — Cobrar de verdad (≈1,5 semanas) · oleadas 1, 1.b y 2

- `ApplyDiscount` (monto o %), con permiso y auditoría sobre cierto umbral.
- Pagos parciales multi-medio; propina (`tip_minor`) separada del total de venta.
- Mercado Pago online: agregar `resto` a `MercadoPagoOperatorVertical` (OAuth del local,
  el dinero va directo al comercio), preferencia/QR desde el cobro, webhook idempotente que
  captura el pago y completa el pedido si queda cubierto.
- Caja: `resto_cash_movements` (ingresos/egresos no venta), arqueo ciego al cerrar,
  resumen de turno imprimible.

**Demostrable:** pedido con descuento pagado mitad efectivo, mitad link Mercado Pago
(sandbox) confirmado por webhook; cierre de turno con diferencia explicada.

---

### R5 — Clientes, pickup y carta pública (≈1,5 semanas) · T9 + T11

- Decisión de clientes según §1.6; `AttachCustomer` con alta rápida (nombre + teléfono).
- Carta pública `/m/[slug]` (read-only, mobile-first, SEO básico) y QR descargable desde
  Ajustes.
- Pedido para retiro desde la carta pública: canal `pickup`, prepago con Mercado Pago,
  seguimiento por `publicId`. Entra al mismo `Order`, a Pedidos y a Cocina.

**Demostrable:** escanear el QR, pedir y pagar desde el teléfono; el pedido aparece en
Cocina; el cliente ve "Listo para retirar".

---

### R6 — Lanzamiento piloto (≈1 semana) · T12

Técnico
- Hardening: rate limit en endpoints públicos, revisión de permisos Staff vs Owner,
  índices de las consultas de Hoy y Pedidos, logs con `correlationId`.
- Servicio en Coolify (Dockerfile como las otras apps), healthcheck.
- **Requiere decisión del dueño:** comprar `simpleresto.app`. Luego: DNS, CORS, callback
  Google OAuth, callback MP, `RESTO_APP_URL` pasa de *prohibido* a esperado en
  `coolify-env-audit.mjs`, sección 9 de `COOLIFY_DEPLOYMENT.md`.
- Respaldo verificado de la base antes de aplicar las migraciones de Resto en producción
  (runbook vigente).

Producto
- Plan en el catálogo de suscripciones (lanzamiento gratis, como Tickets).
- Vista en SimpleAdmin: locales, pedidos/día, último uso.
- Onboarding medido: registro → plantilla de menú → primera venta.
- Piloto con 1–3 locales reales durante 2 semanas; registrar fricciones.

**Demostrable:** un local real vende un día completo en producción.

---

### R7+ — Anillos por demanda del piloto (sin fecha)

Solo se abren si el piloto los pide y pasan el test de intimidación. Orden sugerido:

| Anillo | Origen | Notas |
|---|---|---|
| IA embebida v0 (descripción y precio sugerido en Menú) | T10 | Reacción + `AiRun` auditado; aceptar/editar/descartar |
| Comanda impresa / precuenta | Oleada 4 | Cola `resto_print_jobs` + impresión 80 mm desde navegador; bridge local después |
| Mesas (salas, mapa, traslado) | Oleada 3 | Capability `hasTables`; `tableId` resuelve `tableLabel` sin romper históricos |
| Reportes por rango + CSV | Oleada 8 | Desde Hoy, no como ítem de navegación |
| Boleta electrónica | Oleada 8 | Partner SII; no fingir fiscal con folio local |
| Inventario liviano | Oleada 7 | Stock por producto × local, alerta y bloqueo en 0 |
| Delivery hub (Uber Eats, Rappi, PedidosYa) | Oleada 6 | Ingesta al mismo `Order`, idempotente por `externalOrderId` |
| Uber Direct | Maestro F6 | Requiere credenciales reales del local |
| Multi-local | Arquitectura | El modelo ya lo soporta; solo falta UI de cadena |

---

## 3. Reglas transversales

- **Una fase = una rama + un PR**, con migraciones registradas en `POST_JOURNAL_TAGS`.
- **Nada de lógica de negocio solo en React** ni mutaciones por Server Actions (ADR-019).
- **Dinero solo en `*_minor` enteros** y `currency`.
- Cada PR responde los 10 tests de decisión de la constitución (§15).
- Verificación de cada demo en el navegador local antes de cerrar la fase.
- Al cerrar una fase, actualizar el estado en este documento (no en WAVES/MASTER).

## 4. Riesgos

| Riesgo | Mitigación |
|---|---|
| Repetir la pérdida de trabajo | Commit y push por fase; nada "hecho" en docs sin commit enlazado |
| Outbox Core retrasa R0 | Implementación mínima (polling + skip locked); sin colas externas |
| Order engorda | Revisión de columnas en cada PR (ADR-008) |
| MP: IDs de app no coinciden entre entornos (runbook 18-nov) | Resolver antes de R4 producción; R4 se demuestra en sandbox |
| Dominio diferido bloquea el piloto | Decisión explícita al iniciar R6 |
| Choque de numeración con la rama SimpleFans | Asignar número de migración al mergear, no al crear |

## 5. Resumen del camino

```
R0 Fundación ─► R1 Menú ─► R2 Vender/cobrar ─► R3 Hoy+Cocina ─► R4 Cobro real ─► R5 QR/pickup ─► R6 Piloto ─► R7+ anillos
   1 sem         1 sem       2 sem               1 sem             1,5 sem          1,5 sem         1 sem
```

≈ 9 semanas hasta un piloto en producción. Ya en R2 se puede vender en un local de prueba.
