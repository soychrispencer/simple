# SimpleResto — Modelo de dominio, contratos y eventos

> Estado: fases 0 a 16 (2026-12-22). Las fases 9 a 16 están resumidas en §3 y §5; el detalle vive en el código enlazado. Este documento describe **solo lo implementado y probado**.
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
| `stock:write` | ✓ | ✓ |
| `customers:write` | ✓ | ✓ |
| `customers:manage` | ✓ | |
| `chats:reply` | ✓ | ✓ |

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

`{ "expectedVersion": 1, ...cambios }`. Campos permitidos: `name`, `businessType`, `timezone`, `addressLine`, `phone`, `pricesIncludeTax`, `taxRateBasisPoints` (0–5000), `slug`, `publicMenu`, `deliveryPickup`, `openingHours`. Debe traer al menos un cambio. La moneda y el país no se pueden cambiar.

`openingHours`: `[{ day, opens, closes }]` o `null` (sin horario publicado). `day` va de 1 (lunes) a 7 (domingo) y las horas en `HH:MM`, en la zona horaria del local. Si `closes` no es posterior a `opens`, cierra al día siguiente; si son iguales, son 24 horas. Entre 1 y 21 turnos; si se cruzan → 400.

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

### Mesas y pedidos (Fase 3) — con sesión, `/locations/:locationId/...`

Todo exige el flag `ordering` en el local (si no, 404). Los commands piden `Idempotency-Key`; los que cambian algo existente, `expectedVersion`.

| Método | Ruta | Permiso | Notas |
|---|---|---|---|
| GET | `/tables` | miembro | Estado derivado de los pedidos abiertos: `free`, `ready` (algo listo para llevar), `new_order` (alguno sin tomar) u `occupied`; si coinciden, manda ese orden |
| POST | `/tables` · `/tables/batch` | `location:manage` | El lote (1–50) omite los nombres que ya existen |
| PATCH | `/tables/:tableId` | `location:manage` | Nombre, zona y personas |
| POST | `/tables/:tableId/archive` | `location:manage` | 409 si tiene pedidos abiertos |
| POST | `/tables/:tableId/regenerate-qr` | `location:manage` | Token nuevo; el QR impreso deja de servir |
| POST | `/tables/:tableId/close` | `orders:write` | Libera la mesa: cierra todos sus pedidos abiertos |
| GET | `/orders` | miembro | Abiertos + finalizados de las últimas 12 h (máx. 200) |
| POST | `/orders/:orderId/accept` · `/ready` · `/recall` · `/serve` · `/close` | `orders:write` | `received → preparing`; `→ ready`; `ready → preparing` (corrige un "listo"); `→ served`; `→ closed`. Se pueden saltar pasos hacia adelante; repetir la acción no cambia nada; una transición inválida → 409. Reglas en `ordering/lifecycle.ts` |
| POST | `/orders/:orderId/cancel` | `orders:cancel` | Staff → 403 |
| GET | `/stream` | miembro | SSE: `ready`, `domain` (solo metadatos) y `ping` cada 20 s |

Cerrar un pedido **no registra un pago**, y pagar no cambia el estado del pedido (ADR-017). Con el flag `settlement` activo:
- la mesa suma dos estados: `to_collect` ("Por cobrar": todo entregado y falta pagar) y `paid` ("Pagada"), y `unpaidTotalMinor`;
- `/orders/:orderId/close` y `/tables/:tableId/close` con algo sin pagar → 412 `reason: 'unpaid'`. `allowUnpaid: true` lo permite solo con `location:manage`;
- anular un pedido pagado → 409 `reason: 'paid'`: primero se anula el cobro.

### Caja y cobros (Fase 5) — con sesión, `/locations/:locationId/...`

Exige los flags `ordering` y `settlement`. Todos los POST piden `Idempotency-Key`, salvo `sync`.

| Método | Ruta | Permiso | Notas |
|---|---|---|---|
| GET | `/till` | `payments:capture` | Turno abierto con sus totales, cobros, movimientos y si hay Mercado Pago conectado |
| GET | `/shifts` | `sales:read` | Últimos 30 turnos cerrados |
| POST | `/shifts/open` · `/shifts/:shiftId/close` | `shift:manage` | Un solo turno abierto por local. El cierre guarda lo esperado, lo contado y la diferencia |
| POST | `/cash-movements` | `shift:manage` | Entrada o retiro de efectivo con motivo |
| POST | `/payments` | `payments:capture` | `{ orderIds, method: cash \| card_manual \| other, receivedMinor? }`. Exige caja abierta (412 `shift_closed`) |
| POST | `/payments/link` | `payments:capture` | Cobro de Mercado Pago (QR o enlace) con la cuenta del restaurante; vence en 60 min |
| POST | `/payments/:paymentId/sync` | `payments:capture` | Pregunta a Mercado Pago si ya se pagó |
| POST | `/payments/:paymentId/refund` | `orders:cancel` | Anula un cobro manual. Los de Mercado Pago se devuelven en Mercado Pago (409 aquí) |

Reglas:
- **El monto lo calcula el servidor** con los pedidos elegidos; el navegador nunca manda un total.
- `card_manual` y `other` son **solo un registro**: el restaurante cobró en su propia máquina o recibió una transferencia. La única integración de pago es Mercado Pago.
- Un pago de Mercado Pago se confirma consultando a Mercado Pago (webhook firmado o `sync`) y solo si calzan referencia, monto y moneda. Se registra aunque la caja esté cerrada.
- Cobrar de otra forma cancela el enlace pendiente. Si igual alguien lo paga, el dinero queda registrado con `needsReview` y la caja lo avisa.
- Dos cajeros a la vez: se bloquean pedidos → cobros → turno, siempre en ese orden; el segundo recibe 409 `already_paid`.
- **Dividir la cuenta:** se cobra eligiendo pedidos. Como cada teléfono hace su propio pedido, cada persona paga lo suyo sin un modo nuevo de checkout. No se puede dividir un mismo pedido en partes.
- No se manejan propinas ni devoluciones parciales de Mercado Pago.
- El registro no es una boleta.

### Delivery con Uber Direct (Fase 6) — con sesión, `/locations/:locationId/...`

Exige los flags `ordering` y `delivery`. SimpleResto no tiene repartidores propios: llama a Uber Direct con la cuenta de cada restaurante.

| Método | Ruta | Permiso | Notas |
|---|---|---|---|
| GET | `/delivery/connection` | miembro | Estado de la cuenta. Nunca devuelve el Client Secret, el token ni la clave de firma |
| PUT | `/delivery/connection` | `location:manage` | `{ customerId, clientId, clientSecret, testMode }`. Se comprueban contra Uber antes de guardar |
| PUT | `/delivery/connection/webhook-key` | `location:manage` | Clave con la que Uber firma sus avisos |
| DELETE | `/delivery/connection` | `location:manage` | 409 si hay repartos en curso |
| POST | `/orders/:orderId/delivery/request` | `orders:write` | Pide repartidor. Sin pagar → 412 `unpaid`; `allowUnpaid` solo con `location:manage`. Si Uber subió el costo → 409 `fee_increased`, y se repite con `acceptFeeMinor` |
| POST | `/orders/:orderId/delivery/sync` | `orders:write` | Consulta el estado en Uber |
| POST | `/orders/:orderId/delivery/cancel` | `orders:cancel` | Cancela el reparto, no el pedido |

El punto de retiro se guarda con `PATCH /settings { deliveryPickup }`.

**Sin sesión:**

| Método | Ruta | Notas |
|---|---|---|
| POST | `/public/menus/:slug/delivery/quote` | `{ name, phone, street, unit, city, notes }` → `{ quoteId, feeMinor, currency, etaMinutes, expiresAt }` |
| POST | `/public/menus/:slug/delivery/orders` | `{ quoteId, items, note }` → 201. Cotización vencida → 409 `quote_expired` |
| POST | `/public/orders/:trackingToken/payment-link` | Enlace de Mercado Pago del pedido; 412 si el local no tiene cuenta conectada |
| POST | `/public/uber-direct/webhook/:accountId` | Firma HMAC-SHA256 en `x-uber-signature` |

Reglas:
- Se ofrece solo si coinciden: flags, capability `hasDelivery`, menú publicado, punto de retiro y cuenta de Uber conectada.
- **El costo del despacho sale de la cotización guardada en el servidor**; el navegador solo manda su id. Va aparte de productos e impuesto: `total = productos + despacho`.
- Un pedido tiene un solo despacho. Si Uber no responde, queda `requesting` ("Sin confirmar") y se reintenta con la misma clave de idempotencia: no se piden dos repartidores.
- Los avisos repetidos o desordenados no hacen retroceder el estado. `delivered` marca el pedido entregado, y cerrado si ya estaba pagado.
- Respaldo del webhook: `GET /public/orders/:trackingToken` relee en Uber un reparto en curso sin novedades hace un minuto. No espera la respuesta: el cambio aparece en la siguiente consulta del cliente.
- Con un reparto en curso no se puede anular el pedido (409 `delivery_active`).
- Máximo 3 pedidos sin tomar por teléfono.
- **Unidades de los montos:** Uber documenta todo en 1/100 de la moneda y no muestra ejemplos en pesos chilenos. La conversión está en `toUberAmount`/`fromUberAmount` y rechaza montos inverosímiles. Hay que confirmarla con la primera cotización de prueba.

- Fuera del horario publicado, cotizar responde 409 `closed`. Una cotización ya entregada todavía se puede confirmar. Sin horario publicado no hay límite.

### Reportes, plan y horario (Fase 7)

| Método | Ruta | Permiso | Notas |
|---|---|---|---|
| GET | `/locations/:locationId/reports/sales?from=&to=` | `sales:read` | Fechas `YYYY-MM-DD`; sin ellas, hoy. Máximo 92 días. Requiere `ordering` y `settlement` |
| GET | `/plan` | `location:manage` | `{ plan, launch, subscription, upgrades }` del negocio |

`GET /public/menus/:slug` agrega `location.hours`: `{ open, closesAt, opensAt, periods }` o `null`.

Reglas del reporte:
- **Ventas** = pagos vigentes (`captured`) según su hora de cobro. Los anulados no cuentan. Incluye el despacho, que se informa aparte.
- Los días se cortan a medianoche en la zona horaria del local, también con cambio de hora.
- Un período en curso se compara con el anterior hasta la misma hora.
- **Más vendidos**: ítems de pedidos pagados en el período, los 10 primeros por unidades.
- **Preparación** = desde que el pedido se toma hasta que está listo. Excluye anulados.
- `priceMonthly` del plan está en unidades de la moneda (como en el Core), no en unidad mínima.

### Pedido desde el QR (Fase 3) — sin sesión

| Método | Ruta | Notas |
|---|---|---|
| GET | `/public/tables/:token` | `{ table: { name, zone }, menu }`. 404 si el local, los flags `catalog`/`ordering`, la capability `hasTables` o la mesa no están activos. `no-store` |
| POST | `/public/tables/:token/orders` | `{ items: [{ productId, quantity, optionIds, note }], customerName, note }` → 201 con el pedido y su `trackingToken` |
| GET | `/public/orders/:trackingToken` | Seguimiento del cliente. Con la caja activa incluye `payment: { status, checkoutUrl, checkoutAmountMinor, canPayOnline }`; en delivery, además `delivery: { status, address, trackingUrl, courierName, dropoffEta }` |

Reglas:
- **El servidor fija los precios.** El cliente manda productos, opciones y cantidades; cualquier monto que envíe se descarta. El total que muestra el carrito es una estimación y así se rotula.
- Producto fuera de carta o agotado → 409 con `details.unavailableProductIds`. Opciones inválidas → 400 con `fieldErrors['items.N']`.
- El token del QR (24 caracteres aleatorios) es la credencial. El seguimiento **no** devuelve el token de la mesa: si lo hiciera, quien pidió con un QR filtrado obtendría el nuevo al renovarlo.
- Frenos: máximo 5 pedidos sin tomar por mesa y 40 envíos por minuto por IP (holgado porque todo el salón comparte la IP del WiFi).
- La app los sirve en `/{slug}/mesa/{token}` y `/{slug}/pedido/{trackingToken}`. Si el slug cambió, redirige: los QR impresos siguen sirviendo.

### Fases 9 a 23 — dónde está cada cosa

Todo en `services/api/src/modules/resto/`. Cada módulo valida con Zod, revisa el permiso y emite eventos por el outbox.

| Fase | Módulo | Qué hace |
|---|---|---|
| 9 | `ordering/staff.ts`, `settlement/` | Venta del equipo, mover mesas, descuentos, cuenta dividida y propina |
| 10 | `guest/` | Pago desde el teléfono, retiro programado, llamados de mesa y avisos push |
| 11 | `fiscal/`, `modules/openfactura` | Boleta y nota de crédito con OpenFactura, con reintentos |
| 12 | `inventory/` | Ingredientes, recetas, costos, compras, mermas y agotado automático |
| 13 | `customers/` | Fidelidad, cupones, tarjetas de regalo, reservas, lista de espera y opiniones |
| 14 | `messaging/` | WhatsApp con asistente; nada se crea sin que el cliente confirme |
| 15 | `ai/` | Carta desde foto, traducciones, resumen del día y preguntas, con tope mensual |
| 16 | `team/`, `tenant/` | Turnos, asistencia, invitaciones, varios locales y tótem |
| 16 | `settlement/point.ts`, `modules/mercadopago/point.ts` | Cobro en terminales Mercado Pago Point |
| 16 | `channels/`, `modules/delivery-apps` | Pedidos de Uber Eats y Rappi |
| 16 | `open/` | API abierta y MCP |
| 18 | `catalog/stations.ts`, `ordering/` | Estaciones de preparación y tiempos retenidos hasta marcharlos |
| 19 | `catalog/` | Precio por horario, porciones y combos. El servidor calcula el precio vigente |
| 20 | `finance/` | Gastos, cuentas de clientes, resultado del mes y auditoría |
| 21 | `team/`, `ordering/` | Clave corta que autoriza una acción puntual, y posición de las mesas en el plano |
| 22 | `inventory/preparations.ts`, `inventory/transfers.ts` | Preparaciones con receta propia y traslados entre locales |
| 23 | `customers/campaigns.ts` | Campañas por correo, su cola de envío y la baja |

### Campañas (Fase 23)

- `GET /campaigns`, `POST /campaigns`, `POST /campaigns/:id/cancel` y `POST /campaigns/test` (solo al correo de quien la pide). Permiso `customers:manage`.
- Solo llega a quien aceptó promociones y tiene correo. Se vuelve a revisar al momento de enviar. Nadie recibe dos en tres días y cada negocio tiene un tope de 2.000 correos en 30 días.
- Sale un correo por segundo, con tres intentos. Fuera de producción no sale ninguno salvo con `RESTO_CAMPAIGNS_SEND=true`.
- Baja pública: `GET /public/subscriptions/:token` y `POST …/unsubscribe`. Acepta el botón de baja de Gmail. Abrir el enlace no da de baja: pide un toque.
- "Volvieron" son quienes pidieron en los 14 días siguientes. No prueba que haya sido por el correo.

### Finanzas (Fase 20) — `/locations/:locationId/...`

- `GET /finance/summary?month=`: seis meses. El resultado usa ventas netas y gastos por fecha del gasto; el flujo usa lo cobrado y lo pagado, con impuesto.
- `/finance/expenses`: sin `month` devuelve lo pendiente; con `month`, lo pagado. Pagar desde `till` crea un retiro en el turno abierto. Las compras de inventario crean su gasto.
- `/credit`: tope y saldo por cliente. `POST /payments` acepta `customer_credit` con `customerId`; sin propina y nunca sobre el tope.
- `GET /finance/audit`: lee los eventos del outbox. No hay una tabla de auditoría aparte.

**Cuidado con Drizzle:** en un `select` sin joins, `${tabla.columna}` dentro de `sql` se escribe sin el nombre de la tabla. En una subconsulta puede apuntar a la tabla interna: ahí se escribe el nombre completo.

### API abierta y MCP (Fase 16)

Cabecera `Authorization: Bearer srk_…`. La llave se crea en Ajustes, abre **un local** y solo lo que se eligió. Se guarda su SHA-256. Deja de valer si se anula, si se apaga el flag `api` o si quien la creó ya no administra el negocio. Límite: 120 peticiones por minuto por IP.

| Método | Ruta | Operación | Alcance |
|---|---|---|---|
| GET | `/open/location` | `get_location` | `read` |
| GET | `/open/menu` | `get_menu` | `read` |
| GET | `/open/orders?status=` | `list_orders` | `read` |
| GET | `/open/orders/:orderId` | `get_order` | `read` |
| POST | `/open/orders` | `create_order` (exige `Idempotency-Key`) | `orders` |
| POST | `/open/orders/:orderId/status` | `update_order` | `orders` |
| PUT | `/open/products/:productId/availability` | `set_product_availability` | `catalog` |
| GET | `/open/sales?from=&to=` | `get_sales` | `sales` |

`POST /mcp` ofrece las mismas operaciones como herramientas. Habla la versión `2026-07-28` (sin sesión) y contesta el saludo de las tres anteriores. Rechaza peticiones con `Origin`: es para servidores y asistentes, no para páginas web. **No incluye OAuth**, así que no sirve para asistentes que solo aceptan ese inicio de sesión.

### Venta sin internet (Fase 16)

- `public/sw.js` guarda las pantallas de trabajo y la última copia de sesión, carta, mesas, pedidos y caja. Esa copia se borra al entrar o salir de la cuenta. Una respuesta guardada lleva `X-Resto-Offline: 1`.
- `lib/offline-queue.ts` guarda en el navegador las ventas y los cobros en efectivo, con el cuerpo y la `Idempotency-Key` del primer intento. Al volver internet se envían en orden, desde una sola pestaña y solo con la sesión de quien los hizo.
- El precio lo fija el servidor al recibir la venta. Si no coincide con lo cobrado, el pedido queda registrado sin cobrar y la venta pide revisión.
- `X-Taken-At` dice cuándo se tomó: si pasaron más de 2 minutos, la nota del pedido lo indica.
- **Necesitan internet:** tarjeta, Mercado Pago, boleta, abrir o cerrar la caja, avanzar pedidos en cocina y los pedidos de clientes. Otro equipo del local no ve la venta hasta que se envía.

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
| `table.created` / `table.updated` / `table.archived` / `table.qr_regenerated` | 1 | table | datos del cambio, `version` (nunca el token) |
| `order.placed` | 1 | order | `number, channel, tableId, itemCount, totalMinor, currency` — actor `public` |
| `order.accepted` / `order.ready` / `order.recalled` / `order.served` / `order.closed` | 1 | order | `version`, `from?` (estado anterior) |
| `order.cancelled` | 1 | order | `version, reason` |
| `shift.opened` / `shift.closed` / `cash_movement.recorded` | 1 | shift | montos del turno o del movimiento |
| `payment.requested` / `payment.captured` / `payment.refunded` / `payment.link_cancelled` | 1 | payment | pedidos, medio y monto (nunca el enlace ni credenciales) |
| `delivery.status_changed` | 1 | delivery | `orderId, from, to` (sin datos de quien recibe) |
| `stock_transfer.sent` / `stock_transfer.received` / `stock_transfer.cancelled` | 1 | stock_transfer | datos del traslado |
| `campaign.created` / `campaign.cancelled` | 1 | campaign | `label` (asunto) y cantidad de personas (nunca correos) |
| `customer.unsubscribed` | 1 | customer | `campaignId` |

### Handlers

| Handler | Acepta | Efecto |
|---|---|---|
| `resto.realtime_fanout` | eventos `resto` con `locationId` | Emite metadatos (tipo, agregado, versión; sin payload) a los suscriptores del local en proceso. Base para el tiempo real de cocina y POS. |
| `resto.timeline` | eventos `resto` de `order`, `payment` y `delivery` | Escribe `order.created`, `order.status_changed` (`from`, `to`, `locationId`), `payment.paid`, `payment.refunded` y `delivery.status_changed` en `timeline_events` del Core, con `idempotency_key` por evento. Sin persona vinculada: quien pide desde el QR es anónimo. |

## 5. Esquema (migraciones `0240_simpleresto_foundation`, `0241_simpleresto_catalog`, `0242_simpleresto_public_menu`, `0243_simpleresto_tables_orders`, `0244_simpleresto_kitchen`, `0245_simpleresto_settlement` y `0246_simpleresto_delivery`)

- `platform_outbox` — `seq` bigserial PK, `event_id` único, campos del envelope, `published_at`, `attempts`, `last_error`, `next_attempt_at`. Índices: pendientes (parcial), agregado, negocio.
- `platform_processed_events` — PK (`event_id`, `handler_name`).
- `platform_idempotency_keys` — único (`scope`, `key`), `request_hash`, respuesta guardada.
- `resto_locations` — FK `account_id → accounts` (cascade), `settings` jsonb, `status active|archived`, `version`. Índice único (`account_id`, `lower(name)`) para locales activos.
- `resto_categories` — por Business; `position`, `status active|archived`, `version`; nombre único (sin mayúsculas) entre activas.
- `resto_products` — por Business; `category_id` (set null), `description` ≤ 500, `status draft|published|archived`, `version`; nombre único entre no archivados.
- `resto_offers` — precio por (`product_id`, `location_id`) único; `amount_minor` entero ≥ 0, `currency` del local.
- `resto_product_availability` — PK (`product_id`, `location_id`), `available`. Sin fila = disponible.
- 0242: `resto_locations.slug` (único sin distinguir mayúsculas; la migración lo genera para los locales existentes como `nombre-<6 primeros caracteres del id>`), `resto_products.image_url`.
- `resto_modifier_groups` — por producto (cascade), `name`, `min_select`, `max_select` (check `0 ≤ min ≤ max`, `max ≥ 1`), `position`.
- `resto_modifier_options` — por grupo (cascade), `name`, `price_delta_minor` entero ≥ 0, `position`.
- `resto_tables` (0243) — por local; `name` único entre activas, `zone`, `capacity`, `public_token` único, `position`, `status`, `version`.
- `resto_orders` (0243) — `number` correlativo por local (se bloquea la fila del local para asignarlo), `status received|preparing|ready|served|closed|cancelled`, `tracking_token` único, horas de cada paso (`ready_at` y `served_at` desde 0244), montos enteros, copia de `table_name`, `currency` y `prices_include_tax`.
- `resto_order_items` (0243) — copia de nombre, precio y opciones al momento de pedir; check `line_total = unit × quantity`.

- `resto_mercadopago_accounts` (0245) — credenciales de Mercado Pago, una por negocio. Aparte de `resto_locations` para que nunca viajen al leer un local.
- `resto_shifts` (0245) — turno de caja; uno abierto por local (índice único parcial).
- `resto_payments` (0245) — `method cash|card_manual|mercadopago|other`, `status pending|captured|refunded|failed|cancelled`, monto entero, turno en que se cobró y turno en que se anuló.
- `resto_payment_orders` (0245) — qué pedidos cubre cada cobro (una cuenta de mesa son varios).
- `resto_cash_movements` (0245) — entradas y retiros de efectivo que no son ventas.
- `resto_orders.paid_at` (0245) — derivado de los cobros vigentes.
- `resto_uber_direct_accounts` (0246) — credenciales de Uber Direct, una por negocio.
- `resto_delivery_dispatch` (0246) — cotización y luego despacho de un pedido: destinatario, dirección, costo, estado y seguimiento.
- `resto_orders.delivery_fee_minor` y canal `delivery` (0246).

**Por qué tablas nuevas de delivery:** el Core no tiene cuentas de reparto ni despachos. Las credenciales van aparte del local para que nunca viajen al leerlo, y no comparten fila con Mercado Pago porque son de otro tipo (sin renovación OAuth). La dirección y el teléfono viven en el despacho porque solo existen con delivery.

**Por qué tablas nuevas de cobro:** `payment_orders` exige un usuario y registra lo que un negocio le paga a Simple; aquí paga un comensal anónimo al restaurante. `agenda_payments` depende de una cita y no admite varios pedidos, turno ni efectivo. La integración con Mercado Pago (OAuth, preferencias, firma del webhook) sí es la del Core.

**Por qué tablas nuevas de mesas y pedidos:** el Core no tiene mesas, y `payment_orders` representa una intención de pago de la plataforma que exige un usuario; quien pide desde el QR no tiene cuenta ni está pagando.

**Por qué tablas nuevas y no `listings`:** `listings` son avisos de Autos y Propiedades (precio como texto, una vertical por fila, sin categorías ni precio por local). Ninguna vertical tiene modificadores: SimpleTiendas tiene variantes con stock propio, que es otro concepto (una variante es un SKU; un modificador es un agregado al ítem del pedido).

`settings` (validado con Zod y con valores por defecto seguros si viene corrupto):

```json
{ "capabilities": { "hasTables": false, "hasDelivery": false, "hasInventory": false, "hasKitchen": false },
  "flags": { "catalog": true },
  "pricesIncludeTax": true,
  "taxRateBasisPoints": 1900,
  "publicMenu": false,
  "deliveryPickup": null,
  "openingHours": null }
```

**Fase 7 no agrega tablas ni migraciones:** los reportes se calculan al consultar y el horario es configuración del local.

**Fases 9 a 16** (el porqué de cada tabla está al inicio de su migración):

| Migración | Tablas |
|---|---|
| `0247_simpleresto_sell` | `resto_payment_items` |
| `0248_simpleresto_guest` | `resto_table_calls`, `resto_push_devices` |
| `0249_simpleresto_fiscal` | `resto_fiscal_accounts`, `resto_fiscal_documents` |
| `0253_simpleresto_inventory` | `resto_ingredients`, `resto_ingredient_stock`, `resto_recipe_items`, `resto_purchases`, `resto_stock_movements`, `resto_ai_runs` |
| `0254_simpleresto_customers` | `resto_customers`, `resto_loyalty_entries`, `resto_coupons`, `resto_coupon_redemptions`, `resto_gift_cards`, `resto_gift_card_movements`, `resto_reservations`, `resto_feedback` |
| `0255_simpleresto_messaging` | `resto_whatsapp_accounts`, `resto_chats`, `resto_chat_messages` |
| `0256_simpleresto_growth` | `resto_work_shifts`, `resto_time_entries`, `resto_kiosks` |
| `0257_simpleresto_point` | columnas de terminal en `resto_payments` y `resto_kiosks` |
| `0258_simpleresto_channels` | `resto_channel_accounts`, `resto_channel_orders` |
| `0259_simpleresto_api_keys` | `resto_api_keys` |
| `0260_simpleresto_service` | `resto_stations`, `resto_price_rules` y columnas de estación, tiempos, porciones y combos |
| `0261_simpleresto_finance` | `resto_expenses`, `resto_credit_entries` y la cuenta en `resto_customers` |
| `0262`, `0263` | Claves de autorización y plano; preparaciones y traslados (ver el comentario de cada migración) |
| `0264_simpleresto_campaigns` | `resto_campaigns`, `resto_campaign_recipients` |

Una tabla nueva de Resto con `account_id` se traslada sola cuando el negocio pasa a un espacio de empresa.

## 6. Feature flags (ADR-021)

Flags: `catalog, ordering, settlement, pos, today, kitchen, customers, messaging, ai, public_menu, inventory, delivery, team, kiosk, channels, api`.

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
| `RESTO_APP_URL` / `MERCADO_PAGO_PUBLIC_ORIGIN_RESTO` | API | `http://localhost:3007` | Origen al que vuelve la conexión de Mercado Pago |
| `API_BASE_URL` | API | vacío | Origen público de la API. Sin él no hay dirección de webhook que darle a Uber Direct y el panel consulta el estado cada 20 s |
| `RESTO_CREDENTIALS_KEY` | API | deriva de `SESSION_SECRET` | Cifra las credenciales de Mercado Pago, Uber, Rappi, OpenFactura y WhatsApp. Conviene definirla: si cambia, hay que reconectar |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT` | API | vacío | Avisos en el teléfono. Sin ellas la opción no aparece |
| `RESTO_CAMPAIGNS_SEND` | API | vacío | `true` envía campañas fuera de producción. Cuidado: el correo local es real |
| `GOOGLE_AI_API_KEY` | API | vacío | Funciones de IA; la comparte con las demás apps |
| `WHATSAPP_CLOUD_API_VERSION` | API | la del código | Versión de la API de Meta |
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
  - Mesas y pedidos: alta en lote sin duplicar; tokens únicos; QR inactivo sin la capability; precios, opciones e impuesto calculados en el servidor; reintento sin duplicar; agotado → 409; versión vieja → 409; Staff no anula; mesa con pedidos no se archiva; tope de pedidos sin tomar; QR renovado; el seguimiento no filtra el token; 4 pedidos simultáneos con números distintos.
  - Ciclo de cocina: recorrido completo, corrección de "listo", transiciones inválidas → 409, estado visible en la mesa y en el seguimiento, historial en `timeline_events` sin duplicados ante una reentrega.
  - Caja y cobros (Mercado Pago simulado): un solo turno abierto; efectivo con vuelto; reintento sin duplicar; dos cajeros a la vez; cobro sin pagar y anulación solo de quien administra; webhook firmado procesado una vez; monto, moneda o referencia que no calzan se ignoran; pago tardío marcado para revisar; token renovado; Mercado Pago caído; cuadre al cerrar; historial.
  - Delivery (Uber Direct simulado): disponible solo con todo configurado; costo fijado por el servidor; dirección sin cobertura; cotización vencida; tope por teléfono; despacho sin pago solo de quien administra; webhook firmado, repetido y desordenado; costo que sube; reintento sin duplicar; dos personas a la vez; cancelación; pago en línea.
  - Reportes y plan: ventas, canales, medios de pago, más vendidos y preparación; cortes de día en la zona del local; comparación con el período anterior; Staff → 403 y otro negocio → 404; fechas inválidas → 400; plan gratis y suscripción vigente.
  - Horario: turnos cruzados rechazados, cierre al día siguiente, 24 horas, y delivery cerrado → 409.
  - Catalog: flag apagado → 404; categoría duplicada → 409; Staff → 403; precio decimal o negativo → 400; moneda del local aunque el cliente mande otra; replay de CreateProduct; publicar y conflicto de versión con el producto actual; precio solo cambia si es distinto (from/to); precio y disponibilidad independientes por local; publicar sin precio en el local → 412; aislamiento entre negocios; categoría con productos → 412; nombre de archivado reutilizable.

## 9. Riesgo conocido: hash de migraciones y finales de línea

El runner post-journal identifica las migraciones por el sha256 del archivo **tal como está en disco**. Un checkout con otros finales de línea (CRLF/LF) cambia el hash y hace que migraciones ya aplicadas se vuelvan a ejecutar. Por eso toda migración nueva debe ser idempotente (`IF NOT EXISTS`, `ON CONFLICT DO NOTHING`, `WHERE` de guarda). La solución de fondo (normalizar `\r\n` antes del hash con compatibilidad hacia atrás, o fijar `eol=lf` en `.gitattributes` para `drizzle/*.sql`) queda pendiente; afecta a todo el monorepo.
