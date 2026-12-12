# SimpleResto — Modelo de dominio, contratos y eventos

> Estado: T0–T3 (Tenant y Catalog mínimo). Este documento describe **solo lo implementado y probado**.
> Arquitectura y decisiones: [SIMPLERESTO_ARCHITECTURE.md](./SIMPLERESTO_ARCHITECTURE.md).
> Avance por fase: [SIMPLERESTO_IMPLEMENTATION_STATUS.md](./SIMPLERESTO_IMPLEMENTATION_STATUS.md).

## 1. Jerarquía y aislamiento

```
Identity (users) → Membership (account_users) → Business (accounts) → Location (resto_locations)
```

- **Business** = la `account` de la membresía por defecto del usuario (`account_users.is_default = true`). No se crea una entidad nueva de negocio.
- **Roles**: se derivan de la membresía Core. `owner`/`admin` → **Owner**; `agent` → **Staff**.
- **Aislamiento**: toda lectura y command filtra por `businessId` del actor. Un local de otro negocio responde **404** (no 403), para no revelar su existencia.

### Permisos

| Permiso | Owner | Staff |
|---|:-:|:-:|
| `location:manage` | ✓ | |
| `team:manage` | ✓ | |
| `catalog:write` | ✓ | |
| `orders:write` | ✓ | ✓ |
| `orders:cancel` | ✓ | |
| `payments:capture` | ✓ | ✓ |
| `discounts:apply` | ✓ | |
| `shift:manage` | ✓ | ✓ |
| `sales:read` | ✓ | |
| `sensitive:read` | ✓ | |

## 2. Infraestructura de dominio (reutilizable por cualquier vertical)

Código: `services/api/src/modules/platform/domain/`.

- **Commands**: mutan estado y escriben sus eventos en `platform_outbox` **en la misma transacción**.
- **Outbox**: un publicador por polling (`FOR UPDATE SKIP LOCKED`) entrega cada evento a los handlers. Cada handler corre en un savepoint junto con su fila en `platform_processed_events`, así un evento nunca se procesa dos veces por el mismo handler. Si falla: reintento con backoff exponencial `1s·2^(n−1)`, tope 5 min; se registran `attempts` y `last_error`.
- **Idempotencia**: header `Idempotency-Key` (8–200 caracteres `[A-Za-z0-9_.:-]`). La clave se reserva dentro de la transacción del command en `platform_idempotency_keys` (único por `scope, key`), guardando el hash del cuerpo.
  - Misma clave + mismo cuerpo → se devuelve la respuesta original con `Idempotent-Replayed: true`.
  - Misma clave + otro cuerpo → **422** `idempotency_conflict`.
- **Concurrencia optimista**: los commands sobre un agregado exigen `expectedVersion`. Si no coincide → **409** `version_conflict` con la versión actual en `details`.
- **Trazabilidad**: `X-Correlation-Id` (UUID; se genera si falta o es inválido y se devuelve siempre). `X-Causation-Id` opcional.
- **Dinero**: `@simple/utils` → `Money { amountMinor, currency }`, enteros en unidad mínima (CLP 0 decimales; resto 2). Redondeo half-up en porcentajes por puntos base. El navegador nunca calcula totales.

### Errores

Formato: `{ "ok": false, "error": { "code", "message", "details?" } }`. Errores inesperados → 500 sin detalles internos.

| code | HTTP |
|---|---|
| `unauthenticated` | 401 |
| `forbidden` | 403 |
| `not_found`, `feature_disabled` | 404 |
| `validation` (`details.fieldErrors`) | 400 |
| `conflict`, `version_conflict`, `idempotency_in_progress` | 409 |
| `precondition_failed` | 412 |
| `idempotency_conflict` | 422 |
| `internal` | 500 |

## 3. API `/api/resto/v1`

Autenticación: sesión Core (cookie). Respuesta exitosa: `{ "ok": true, "data": … }`.

| Método | Ruta | Permiso | Descripción |
|---|---|---|---|
| GET | `/context` | sesión | Usuario, negocio, rol, permisos, locales activos, catálogo de permisos y flags |
| GET | `/locations` | sesión | Locales activos del negocio |
| GET | `/locations/:id` | sesión | Un local (404 si es de otro negocio) |
| POST | `/locations` | `location:manage` | **CreateLocation** → 201 |
| PATCH | `/locations/:id/settings` | `location:manage` | **UpdateLocationSettings** |
| POST | `/locations/:id/capabilities` | `location:manage` | **SetLocationCapability** |

### CreateLocation

```json
{
  "name": "Café Central",
  "businessType": "cafe",
  "countryCode": "CL",
  "currency": "CLP",
  "timezone": "America/Santiago",
  "addressLine": null,
  "phone": null
}
```

- `businessType`: `restaurant | cafe | food_truck | bar | dark_kitchen | bakery | ice_cream | fast_food | other`.
- `countryCode`: `CL | AR | PE | CO | MX | UY | US`.
- `currency`: de `MONEY_CURRENCIES`.
- `timezone`: IANA válida.
- Nombre duplicado entre los locales activos del negocio (sin distinguir mayúsculas) → 409 `conflict`.

### UpdateLocationSettings

`{ "expectedVersion": 1, ...cambios }`. Campos permitidos: `name`, `businessType`, `timezone`, `addressLine`, `phone`, `pricesIncludeTax`, `taxRateBasisPoints` (0–5000). Debe traer al menos un cambio. La moneda y el país no se pueden cambiar.

### SetLocationCapability

`{ "expectedVersion": 2, "capability": "hasKitchen", "enabled": true }`. Capabilities: `hasTables`, `hasDelivery`, `hasInventory`, `hasKitchen`.

### LocationDto

```ts
{
  id, businessId, name, businessType, countryCode, currency, timezone,
  addressLine, phone, status, version,
  settings: { capabilities, pricesIncludeTax, taxRateBasisPoints },
  flags: Record<RestoFlag, boolean>,   // ya resuelto: liberados + entorno + override del local
  createdAt, updatedAt
}
```

### Catalog (T3) — `/locations/:locationId/...`

Categorías y productos son del **Business**; el precio (`Offer`) y la disponibilidad son **por local** (ADR-007). Todas las rutas exigen el flag `catalog` activo en el local: si no, **404** `feature_disabled`. Escritura: permiso `catalog:write` (Owner).

| Método | Ruta | Command | Notas |
|---|---|---|---|
| GET | `/catalog` | — | Categorías activas y productos no archivados, con precio y disponibilidad en el local |
| POST | `/categories` | **CreateCategory** `{ name }` | 201; nombre repetido → 409 |
| PATCH | `/categories/:id` | **UpdateCategory** `{ expectedVersion, name?, position? }` | |
| POST | `/categories/:id/archive` | **ArchiveCategory** `{ expectedVersion }` | Con productos → 412 |
| POST | `/products` | **CreateProduct** `{ name, description?, categoryId?, amountMinor, imageUrl?, publish? }` | 201; crea también el precio en el local |
| PATCH | `/products/:id` | **UpdateProduct** `{ expectedVersion, name?, description?, categoryId?, imageUrl? }` | |
| POST | `/products/:id/publish` | **PublishProduct** `{ expectedVersion }` | Sin precio en el local → 412 |
| POST | `/products/:id/unpublish` | **UnpublishProduct** `{ expectedVersion }` | Vuelve a borrador |
| POST | `/products/:id/archive` | **ArchiveProduct** `{ expectedVersion }` | Libera el nombre |
| PUT | `/products/:id/offer` | **SetOffer** `{ amountMinor }` | Valor absoluto; igual al actual → sin evento |
| PUT | `/products/:id/availability` | **SetLocationAvailability** `{ available }` | `false` = agotado; igual al actual → sin evento |
| PUT | `/products/:id/modifiers` | **SetModifiers** `{ expectedVersion, groups: [{ id?, name, minSelect, maxSelect, options: [{ id?, name, priceDeltaMinor }] }] }` | Reemplaza todos los grupos; conserva los ids enviados, borra los omitidos; ids de otro producto → 400. Sube la versión del producto |

Reglas:
- `amountMinor`: entero ≥ 0 en la unidad mínima de la **moneda del local** (CLP: pesos). El cliente no envía la moneda; si la envía se ignora.
- Un producto es **vendible** (`sellable`) si está publicado, tiene precio en el local y está disponible ahí.
- La versión del producto cambia con sus datos, su estado y sus modificadores; precio y disponibilidad no la cambian (son hechos del local, con su propio evento).
- `imageUrl` debe ser de nuestro storage (lo devuelve `POST /api/media/upload`, que ya optimiza a WebP); una URL externa → 400 con `fieldErrors.imageUrl`. Reemplazar la foto no borra todavía el archivo anterior.
- Modificadores: hasta 10 grupos y 30 opciones por grupo; `0 ≤ minSelect ≤ maxSelect`, `minSelect ≤ opciones`; `priceDeltaMinor` entero ≥ 0 en la moneda del local donde se venda. Son del Business (como el producto): si un Business tuviera locales en monedas distintas, el delta se interpreta en la moneda de cada local.

`ProductDto`: `{ id, categoryId, name, description, imageUrl, modifierGroups: [{ id, name, minSelect, maxSelect, options: [{ id, name, priceDeltaMinor }] }], status, position, version, price: { amountMinor, currency } | null, available, sellable }`.

### Menú público (Fase 2) — sin sesión

| Método | Ruta | Notas |
|---|---|---|
| GET | `/public/menus/:slug` | Slug sin distinguir mayúsculas. Responde 404 (igual que un slug inexistente) salvo que el local esté activo, tenga los flags `catalog` y `public_menu` y el dueño lo haya publicado (`settings.publicMenu`). `Cache-Control: public, max-age=30` |

Devuelve `{ location: { slug, name, businessName, businessType, addressLine, phone, currency, timezone, pricesIncludeTax }, categories: [{ id, name, products: [{ id, name, description, imageUrl, price, available, modifierGroups }] }] }`. Solo productos **publicados con precio en ese local**; los agotados aparecen con `available: false`. Los productos sin categoría activa van en la sección "Otros".

Slug del local (`UpdateLocationSettings { slug?, publicMenu? }`): minúsculas, números y guiones, 3–60 caracteres, único en toda la plataforma (409 con `fieldErrors.slug`). Se genera al crear el local a partir del nombre (`Café Ñuñoa` → `cafe-nunoa`); si está tomado o es una ruta reservada de la app (`panel`, `auth`, `api`…), se agrega un sufijo aleatorio de 6 caracteres. La app lo sirve en `/{slug}`.

## 4. Catálogo de eventos

Envelope común: `id, type, version, occurredAt, vertical, businessId, locationId, aggregateType, aggregateId, actor {type,id}, correlationId, causationId, payload`. Los tipos siguen `dominio.accion`. Un cambio incompatible crea una nueva versión (`v2`); nunca se modifica una existente.

| Tipo | v | Agregado | Payload |
|---|---|---|---|
| `location.created` | 1 | location | `name, businessType, countryCode, currency, timezone` |
| `location.settings_updated` | 1 | location | `changes: { campo: { from, to } }, version` |
| `location.capability_changed` | 1 | location | `capability, enabled, version` |
| `category.created` | 1 | category | `name, position` |
| `category.updated` | 1 | category | `changes, version` |
| `category.archived` | 1 | category | `version` |
| `product.created` | 1 | product | `name, categoryId, status` |
| `product.updated` | 1 | product | `changes, version` |
| `product.published` / `product.unpublished` / `product.archived` | 1 | product | `version` |
| `offer.changed` | 1 | product | `from` (null si es el primero), `to`, `currency` — con `locationId` del local |
| `availability.changed` | 1 | product | `available` — con `locationId` del local |
| `product.modifiers_changed` | 1 | product | `groups`, `options` (cantidades), `version` |

### Handlers

| Handler | Acepta | Efecto |
|---|---|---|
| `resto.realtime_fanout` | eventos `resto` con `locationId` | Emite metadatos (tipo, agregado, versión; sin payload) a los suscriptores del local en proceso. Base para el tiempo real de cocina y POS. |

## 5. Esquema (migraciones `0230_simpleresto_foundation`, `0231_simpleresto_catalog` y `0232_simpleresto_public_menu`)

- `platform_outbox` — `seq` bigserial PK, `event_id` único, campos del envelope, `published_at`, `attempts`, `last_error`, `next_attempt_at`. Índices: pendientes (parcial), agregado, negocio.
- `platform_processed_events` — PK (`event_id`, `handler_name`).
- `platform_idempotency_keys` — único (`scope`, `key`), `request_hash`, respuesta guardada.
- `resto_locations` — FK `account_id → accounts` (cascade), `settings` jsonb, `status active|archived`, `version`. Índice único (`account_id`, `lower(name)`) para locales activos.
- `resto_categories` — por Business; `position`, `status active|archived`, `version`; nombre único (sin mayúsculas) entre activas.
- `resto_products` — por Business; `category_id` (set null), `description` ≤ 500, `status draft|published|archived`, `version`; nombre único entre no archivados.
- `resto_offers` — precio por (`product_id`, `location_id`) único; `amount_minor` entero ≥ 0, `currency` del local.
- `resto_product_availability` — PK (`product_id`, `location_id`), `available`. Sin fila = disponible.
- 0232: `resto_locations.slug` (único sin distinguir mayúsculas; la migración lo genera para los locales existentes como `nombre-<6 primeros caracteres del id>`), `resto_products.image_url`.
- `resto_modifier_groups` — por producto (cascade), `name`, `min_select`, `max_select` (check `0 ≤ min ≤ max`, `max ≥ 1`), `position`.
- `resto_modifier_options` — por grupo (cascade), `name`, `price_delta_minor` entero ≥ 0, `position`.

**Por qué tablas nuevas y no `listings`:** `listings` son avisos de Autos y Propiedades (precio como texto, una vertical por fila, sin categorías ni precio por local). Ninguna vertical tiene modificadores: SimpleTiendas tiene variantes con stock propio, que es otro concepto (una variante es un SKU; un modificador es un agregado al ítem del pedido).

`settings` (validado con Zod y con valores por defecto seguros si viene corrupto):

```json
{ "capabilities": { "hasTables": false, "hasDelivery": false, "hasInventory": false, "hasKitchen": false },
  "flags": { "catalog": true },
  "pricesIncludeTax": true,
  "taxRateBasisPoints": 1900,
  "publicMenu": false }
```

## 6. Feature flags (ADR-021)

Flags: `catalog, ordering, settlement, pos, today, kitchen, customers, ai, public_menu, inventory`.

Para cada flag manda, en este orden:
1. el override del local en `settings.flags`;
2. si no hay override, si está en `RESTO_FLAGS_ENABLED` (entorno);
3. si tampoco, si está en `RESTO_RELEASED_FLAGS` (código; hoy vacío).

La navegación del panel solo muestra módulos con su flag activo.

## 7. Variables de entorno

| Variable | Dónde | Default | Uso |
|---|---|---|---|
| `RESTO_FLAGS_ENABLED` | API | vacío | Flags activos en el entorno, separados por coma (p. ej. `catalog,pos`) |
| `PLATFORM_OUTBOX_PUBLISHER` | API | activo | `false` desactiva el publicador (p. ej. réplicas que no deben publicar) |
| `PLATFORM_OUTBOX_INTERVAL_MS` | API | 1000 | Intervalo de polling del outbox |
| `SIMPLE_TEST_DATABASE_URL` | tests | — | Habilita los tests de integración (crean y borran un esquema temporal `resto_test_*`) |
| `API_INTERNAL_URL` | app | `http://127.0.0.1:4000` | Destino del rewrite `/api/*` de `apps/simpleresto` |
| `NEXT_PUBLIC_SITE_URL` | app | `http://localhost:3007` | URL pública de la app |

## 8. Pruebas

```powershell
$env:SIMPLE_TEST_DATABASE_URL = "<DATABASE_URL local>"; npx vitest run services/api/src/modules/platform services/api/src/modules/resto packages/utils/src/platform
```

Cubren:
- **Formato y reglas**: envelope de eventos, backoff, idempotencia (orden de claves estable, formato), mapeo de errores sin filtrar detalles, Money, permisos, flags.
- **Contra Postgres real**:
  - 401 sin sesión; rol en `/context`; validación 400; Staff → 403.
  - Creación con outbox y replay; clave reutilizada con otro cuerpo → 422.
  - 5 creaciones concurrentes → un solo local; nombre duplicado → 409.
  - Aislamiento entre negocios → 404; conflicto de versión → 409; orden de eventos.
  - Reintentos del publicador sin doble procesamiento.
  - Menú público: slug generado y con sufijo si está tomado o reservado; slug inválido, reservado o ajeno → 400/409; solo fotos propias; modificadores guardados conservando ids, sube versión y emite evento; min > max, versión vieja e ids de otro producto rechazados; 404 hasta publicar, solo productos publicados, agotados marcados, 404 al apagar el flag y con slugs mal formados.
  - Catalog: flag apagado → 404; categoría duplicada → 409; Staff → 403; precio decimal o negativo → 400; moneda del local aunque el cliente mande otra; replay de CreateProduct; publicar y conflicto de versión con el producto actual; precio solo cambia si es distinto (from/to); precio y disponibilidad independientes por local; publicar sin precio en el local → 412; aislamiento entre negocios; categoría con productos → 412; nombre de archivado reutilizable.

## 9. Riesgo conocido: hash de migraciones y finales de línea

El runner post-journal identifica las migraciones por el sha256 del archivo **tal como está en disco**. Un checkout con otros finales de línea (CRLF/LF) cambia el hash y hace que migraciones ya aplicadas se vuelvan a ejecutar. Por eso toda migración nueva debe ser idempotente (`IF NOT EXISTS`, `ON CONFLICT DO NOTHING`, `WHERE` de guarda). La solución de fondo (normalizar `\r\n` antes del hash con compatibilidad hacia atrás, o fijar `eol=lf` en `.gitattributes` para `drizzle/*.sql`) queda pendiente; afecta a todo el monorepo.
