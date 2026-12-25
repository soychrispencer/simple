# SimpleResto — Estado de implementación

Fuente de verdad del avance real de SimpleResto. Si otro documento contradice este, manda
este archivo y el código enlazado. Cada estado "Hecho" debe apuntar a código existente.

**Última auditoría:** 2026-12-23 · rama `feat/simpleresto-fundacion` (con `main` 475f7dd fusionado).

> **Cambio de roadmap (2026-12-11):** el dueño definió `SimpleResto_Proyecto_Maestro.md` como roadmap. Sus fases
> reemplazan a T4–T12 (ver §6). Decisiones tomadas al adoptarlo: la marca sigue en ámbar `#FAB42F` (no el
> "azul-violeta" del documento); la carta sigue en tablas `resto_*` y no en `listings` (justificación en
> `SIMPLERESTO_DOMAIN.md` §5); el puerto sigue en 3007 (3006 es de SimpleTickets). Al cerrar cada fase se pide
> confirmación al dueño antes de seguir.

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
| Suscripciones | `modules/billing`, `modules/subscriptions` | Plan del negocio en Ajustes (Fase 7). Solo el plan gratis de lanzamiento |
| Media | `modules/media` (`/api/media/upload`) y `BusinessCatalogImageField` de `@simple/ui` | Fotos de productos (Fase 2) |
| Límite de frecuencia | `lib/rate-limit.ts` | Pedido público desde la mesa (Fase 3) |
| UI | `@simple/ui` (`PanelShell`, `PanelButton`, tema) | Toda la app |
| Migraciones post-journal | `db/apply-post-journal-migrations.ts` | `0240`–`0246` (renumeradas desde 0230–0236 porque SimpleTiendas usa 0230–0233) |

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
| `RESTO_APP_URL` prohibido en `coolify-env-audit.mjs` | Cambiar a esperado solo cuando se compre el dominio (T12) |

## 6. Estado por fase

Leyenda: **Hecho** (código + pruebas + demo) · **En curso** · **Pendiente** · **Bloqueado**.

**Fundación (roadmap anterior, ya hecho):**

| Fase | Alcance | Estado | Evidencia / falta |
|---|---|---|---|
| T0 | Shell, marca, auth, `X-Simple-App`, Location inicial | **Hecho** | App `apps/simpleresto` (:3007), verificada en claro/oscuro, escritorio/móvil |
| T1 | Outbox, idempotencia, Money, errores, eventos versionados | **Hecho** | `modules/platform/domain`, reutilizable por otras verticales |
| T2 | Location, settings, capabilities, Owner/Staff, aislamiento | **Hecho (1 local)** | Falta: selector multi-local e invitar Staff desde Resto (usa el equipo Core) |
| T3 | Catalog mínimo | **Hecho** | Categorías, productos, precio y agotado por local |

**Roadmap vigente (documento maestro):**

| Fase | Alcance | Estado | Evidencia / falta |
|---|---|---|---|
| 0 | Setup de la app | **Hecho** (T0) | |
| 1 | Dominio y vertical config | **Hecho** (T1–T2) | |
| 2 | Menú público y carta completa | **Hecho** (falta verificar el panel en navegador con sesión) | Slug por local, `/[slug]` con categorías, fotos, opciones y agotados; foto y modificadores en el panel; tarjeta "Menú público" en Ajustes. Falta: reordenar arrastrando |
| 3 | Mesas y pedido desde QR | **Hecho** | Mapa de mesas, QR descargable e imprimible, pedido sin cuenta, panel de pedidos en vivo y seguimiento. "Por cobrar" llegó con la caja (Fase 5) |
| 4 | Cocina (KDS) y ciclo del pedido | **Hecho** | `/panel/cocina` en vivo con sonido; ciclo recibido → en preparación → listo → entregado → cerrado, visible en Pedidos, Mesas y el teléfono del cliente. Estado por plato: V2 |
| 5 | Cobro (Mercado Pago) y caja | **Hecho** (falta un pago real de Mercado Pago) | `/panel/caja`, cobro desde Mesas y Pedidos, turno con cuadre, QR y enlace de Mercado Pago con la cuenta de cada restaurante |
| 6 | Delivery (Uber Direct) | **En curso** (código listo; falta una cotización real o de prueba de Uber) | `/panel/delivery`, pedido a domicilio desde `/[slug]`, despacho y seguimiento. La salida esperada pide una cotización de Uber y requiere credenciales del dueño |
| 7 | Configuración, reportes y suscripción | **Hecho** (solo plan gratis; los planes pagados esperan precios del dueño) | `/panel/reportes`; horario, Uber Direct y plan en `/panel/ajustes` |
| 8 | Pulido visual y QA | **Hecho en local** (no publicado) | Portada nueva, tres flujos críticos probados de punta a punta con Uber simulado. Falta para mostrarlo fuera de este equipo: dominio `simpleresto.app` y servicio Coolify |

**Hoja de ruta 2 (`SIMPLERESTO_ROADMAP_V2.md`), cerrada el 2026-12-22.** "Hecho" = código, pruebas contra Postgres con los proveedores simulados y pantallas principales revisadas en local. Sin ver con datos: la espera de la terminal Point, las cuentas de Uber Eats y Rappi ya conectadas y el paso a un espacio de empresa.

| Fase | Estado | Falta para usarla de verdad |
|---|---|---|
| 9 Vender | **Hecho** | Probar en una impresora de 80 mm |
| 10 Teléfono del cliente | **Hecho** | Un pago real de Mercado Pago; llaves VAPID; probar avisos en teléfonos reales |
| 11 Boleta electrónica | **Hecho** con OpenFactura | Cuenta de OpenFactura por razón social y emitir una boleta real. Hasta entonces la portada no promete boleta |
| 12 Inventario | **Hecho** | Lectura de facturas con IA sin probar en vivo |
| 13 Clientes | **Hecho** | — |
| 14 WhatsApp | **Hecho** | App y número de Meta por local |
| 15 IA | **Hecho** | Probada con respuestas reales el 2026-12-23: carta y factura desde una foto, descripción, traducción al inglés, resumen del día, preguntas y WhatsApp (con Meta simulado). Falta escuchar un mensaje de voz real. El 402 anterior era de una llave antigua, no de la cuenta en uso |
| 16 Varios locales, equipo, tótem | **Hecho** | — |
| 16 Mercado Pago Point | **Hecho** | Confirmar que Point admite Chile; activar el aviso `order` en el panel de Mercado Pago; una terminal real |
| 16 Uber Eats y Rappi | **Hecho** | Aprobación de Uber y credenciales de Rappi. No publica la carta ni los agotados en esas apps. Uber no documenta un aviso de "listo" |
| 16 PedidosYa | **Bloqueado** | Exige firmar un acuerdo antes de entregar la documentación |
| 16 API y MCP | **Hecho** | Sin OAuth |
| 16 Sin internet | **Hecho** | Solo venta y cobro en efectivo (ver `SIMPLERESTO_DOMAIN.md` §3) |
| 17 Orden del panel | **Hecho** | — |
| 18 Estaciones y tiempos | **Hecho** | Imprimir la comanda de cada estación en papel |
| 19 Precio por horario, porciones y combos | **Hecho** | — |
| 20 Finanzas | **Hecho** | Es gestión: no reemplaza la contabilidad ni paga a proveedores |
| 21 Clave de autorización y plano del salón | **Hecho** | — |
| 22 Preparaciones y traslados | **Hecho** | — |
| 23 Campañas por correo | **Hecho** | Ningún correo real enviado: falta una prueba con el correo de producción y revisar que no llegue a spam |

**Verificación de las fases 21 a 23 (2026-12-23):** 241 pruebas de Resto y la app pasan. En la suite completa fallan solo las 5 pruebas ajenas ya conocidas. La app compila para producción. En el navegador se probaron campaña y baja, abono y anulación, y pagar y deshacer un gasto. La comanda por estación no se ha impreso en papel.

**Verificación de las fases 17 a 20 (2026-12-22):** 223 pruebas de Resto y 13 de la app pasan. En la suite completa fallan solo las 5 pruebas ajenas ya conocidas. La app compila para producción (30 páginas). En el navegador se probó una venta a cuenta y una compra por pagar de punta a punta. Al revisar se corrigió un error de la Fase 15: el análisis con IA contaba como clientes que vuelven a todos los del período.

**Verificación final (2026-12-22):** 201 pruebas de Resto y 4 de la cola sin internet pasan. Suite completa: 792 de 797; las 5 que fallan (`boost/quota`, `fans` y el menú de SimplePropiedades) fallan igual en `main`. La app compila para producción. La venta sin internet se probó con la app y la API apagadas: venta, cobro con vuelto y cobro de una mesa abierta, registrados una sola vez al encenderlas. Las 15 secciones del panel se revisaron en tamaño teléfono sin desbordes.

## 7. Detalle de la entrega actual

**Fase 2 (2026-12-11).**

- **API:** migración `0242_simpleresto_public_menu`; slug del local (generado, editable, reservado, único); `publicMenu` en settings; `imageUrl` solo de nuestro storage; command **SetModifiers** con evento `product.modifiers_changed`; `GET /public/menus/:slug` sin sesión (`modules/resto/public`).
- **App:** `/[slug]` renderizado en el servidor (categorías con navegación fija, fotos, opciones con precio extra, agotados, 404 propio); foto (`BusinessCatalogImageField`) y editor de extras en el modal del producto; miniatura y cantidad de grupos en la carta; tarjeta "Menú público" en Ajustes (publicar, editar la dirección, ver y copiar el enlace).
- **Pruebas:** 55 pasan (8 nuevas de menú público contra Postgres). Lint y typecheck de la app y del módulo sin errores.
- **Navegador:** `/cafe-prueba-menu-41698c` en móvil, claro y oscuro, con el Latte marcado "Agotado hoy"; un local no publicado da 404. Con sesión (local de prueba `cafe-fase-dos`): producto creado con grupo de opciones desde el modal, foto subida y recortada desde el modal, menú publicado desde Ajustes, dirección guardada.
- **Rediseño "producto premium" (2026-12-11, a pedido del dueño):** menú público con portada, búsqueda, categorías que siguen el scroll, tarjetas con foto y ficha del producto (hoja inferior en móvil). Panel: cabecera de página propia, métricas que filtran, carta con buscador, índice de categorías y menú ⋯ por fila; modal en dos columnas con vista previa "Así se verá"; Inicio con saludo, anillo de avance, siguiente paso y accesos rápidos; Ajustes en secciones de dos columnas con barra de guardado; bienvenida con tipos de negocio con ícono. Todo vive en `apps/simpleresto` (clases `rm-*` y `rp-*` en `globals.css`, piezas en `components/ui/`); el shell compartido de `@simple/ui` no se tocó. Revisado en claro y oscuro, escritorio y móvil, salvo la bienvenida (`/panel/empezar`), que solo compila: el usuario de prueba ya tiene local.
- **Flag:** `public_menu` (además de `catalog`); en local, `RESTO_FLAGS_ENABLED=catalog,public_menu`.

**Fase 3 (2026-12-21).**

- **API:** módulo `modules/resto/ordering`, migración `0243_simpleresto_tables_orders`, 8 tipos de evento y stream SSE por local. Contratos en `SIMPLERESTO_DOMAIN.md` §3.
- **Panel:** `/panel/pedidos` (Nuevos, En curso, Cerrados), `/panel/mesas` (mapa por zona, ficha con QR, liberar, renovar QR) y `/panel/mesas/imprimir`.
- **Cliente:** `/{slug}/mesa/{token}` (carta, opciones, notas, carrito) y `/{slug}/pedido/{trackingToken}` (seguimiento cada 5 s).
- **Dependencia nueva:** `qrcode` (aprobada por el dueño), solo en la app.
- **Estilos:** se quitaron los `style` inline de toda la app; se usan clases del tema y `globals.css`.
- **Pruebas:** 48 pasan en `modules/resto` (13 de Ordering). Lint y typecheck sin errores.
- **Navegador (local de prueba `cafe-mesa-qr`):** 6 mesas creadas; pedido hecho desde el QR en móvil visible en el panel en menos de 0,1 s; opción obligatoria exigida; producto agotado durante el envío avisado y quitado; tomar y liberar reflejados en el teléfono del cliente; QR renovado deja el anterior en 404; dirección antigua redirige.
- **Sin probar:** escanear el QR con una cámara real e imprimir en papel.
- **Flag:** `ordering` (apagado por defecto); en local, `RESTO_FLAGS_ENABLED=catalog,public_menu,ordering`. Además el dueño activa "Atención en mesa".

**Fase 4 (2026-12-21).**

- **Sin tablas nuevas:** la cocina es una vista del pedido. La migración `0244_simpleresto_kitchen` solo agrega `ready_at` y `served_at`.
- **API:** commands `MarkOrderReady`, `RecallOrder` y `ServeOrder`; todas las transiciones menos la anulación pasan por un único punto (`transitionOrderRow`). Historial en el timeline del Core con el consumidor `resto.timeline`.
- **Cocina (`/panel/cocina`):** tres columnas (Por preparar, Preparando, Listos), tarjetas sin precios con notas destacadas, minutos con aviso a los 10 y a los 20, vista a pantalla completa y pantalla siempre encendida donde el navegador lo permite. En teléfono, pestañas.
- **Sonido:** al llegar un pedido y cada 30 s mientras quede alguno sin empezar; se puede apagar por dispositivo. Si el navegador bloquea el audio, la pantalla pide tocarla una vez.
- **Otras pantallas:** Pedidos con En preparación y Listos; Mesas con "Listo para llevar"; seguimiento del cliente con cuatro pasos.
- **Flag:** `kitchen` (requiere `ordering`) y la capability "Cocina con pantalla". Los cambios de estado dependen solo de `ordering`: un local sin pantalla también puede marcar listo o entregado desde Pedidos.
- **Pruebas:** 52 pasan en `modules/resto`.
- **Sin probar:** tablet real en una cocina (volumen, pantalla siempre encendida, pantalla completa del navegador).

**Fase 5 (2026-12-21).**

- **API:** módulo `modules/resto/settlement` y migración `0245_simpleresto_settlement`. Contratos y justificación de tablas en `SIMPLERESTO_DOMAIN.md` §3 y §5.
- **Core reutilizado:** `modules/mercadopago` (conexión por operador, preferencias, firma del webhook). Se le agregó la app `resto`, vencimiento del enlace y búsqueda por referencia; los cambios son opcionales y las otras apps no los usan.
- **Caja (`/panel/caja`):** abrir con efectivo inicial, cuentas por cobrar por mesa, cobros y movimientos del turno, retiros y entradas, cierre con diferencia y cierres anteriores.
- **Cobro:** un solo modal desde Caja, Mesas y Pedidos: elegir pedidos, efectivo con vuelto, tarjeta u otro medio (solo registro) y Mercado Pago con QR. Al terminar ofrece liberar la mesa.
- **Otras pantallas:** Mesas con "Por cobrar" y "Pagada"; "Pagado" en Pedidos, Cocina y el seguimiento del cliente, que muestra "Pagar con Mercado Pago" si hay un cobro vigente; conexión de la cuenta en Ajustes; Inicio con lo cobrado en el turno.
- **División de cuenta:** evaluada. Se resuelve cobrando por pedido; no se agregó un modo de checkout nuevo.
- **Flag:** `settlement` (requiere `ordering`), apagado por defecto.
- **Pruebas:** 134 pasan en Resto, plataforma, Mercado Pago y utilidades (13 de caja). Lint, typecheck y `next build` sin errores.
- **Navegador (`cafe-mesa-qr`):** abrir caja, cobrar uno de dos pedidos con vuelto, anular, retiro, entregar → por cobrar → cobrar → liberar, cierre con diferencia y seguimiento "Pagado"; escritorio y móvil.
- **Sin probar:** conectar una cuenta real de Mercado Pago y pagar de verdad. La pantalla del QR y el botón del cliente se revisaron con respuestas simuladas.

**Fase 6 (2026-12-21).**

- **API:** módulos `modules/uber-direct` (cliente y firma del webhook) y `modules/resto/delivery`, migración `0246_simpleresto_delivery`. Contratos y justificación de tablas en `SIMPLERESTO_DOMAIN.md` §3 y §5.
- **Panel (`/panel/delivery`):** pasos de configuración, conexión de la cuenta, punto de retiro, y despachos por enviar, en reparto y entregados.
- **Cliente:** en `/{slug}`, carrito → dirección → costo → confirmar; seguimiento con estado del reparto, repartidor, mapa y pago con Mercado Pago.
- **Otras pantallas:** "Delivery" en Pedidos, Cocina y Caja. Lo listo se despacha desde Delivery.
- **Zonas de reparto:** las define Uber al cotizar; no se dibujan zonas propias.
- **Flag:** `delivery` (requiere `ordering`; el pedido público, también `public_menu` y `catalog`), apagado por defecto.
- **Pruebas:** 163 pasan en Resto, Uber Direct, plataforma, Mercado Pago y utilidades. Lint, typecheck y `next build` sin errores.
- **Navegador (`cafe-mesa-qr`), con respuestas simuladas de Uber:** conectar (y rechazo de credenciales), punto de retiro, pedido en móvil, dirección sin cobertura, cobrar, pedir repartidor, seguimiento hasta entregado, despachar sin cobrar y cancelar.
- **Sin probar:** ninguna llamada real a Uber Direct, ni de prueba. Tampoco el pago en línea de un delivery en el navegador (sí en las pruebas automáticas, simulado).

**Fase 7 (2026-12-21).**

- **Sin tablas ni migraciones nuevas:** los reportes se calculan desde pagos y pedidos; el horario vive en la configuración del local; el plan sale de las suscripciones del Core.
- **API:** `modules/resto/reports`, `modules/resto/billing` y `modules/resto/shared/hours.ts`. Contratos en `SIMPLERESTO_DOMAIN.md` §3.
- **Reportes (`/panel/reportes`):** hoy, ayer, 7 días, 30 días o fechas a elección (máximo 92 días). Ventas comparadas con el período anterior, promedio por cobro, pedidos, preparación promedio, ventas por hora o por día (gráfico y tabla), lo más vendido, medios de pago y canal. Solo dueño y administradores con `sales:read`.
- **Configuración:** la pantalla es `/panel/ajustes` (equivale a `panel/configuracion` del documento maestro). Se agregan horario con varios turnos por día, estado de Uber Direct y "Tu plan". Mercado Pago ya estaba.
- **Horario en el menú público:** abierto o cerrado y la semana completa. Cerrado, no se cotizan pedidos a domicilio; los pedidos desde la mesa no se bloquean.
- **Plan:** "Gratis" de lanzamiento, sin precios inventados. Resto usa su propia ruta `GET /plan`: las rutas de suscripción del Core tratan una app desconocida como Autos, así que no deben llamarse desde Resto hasta corregirlo.
- **Flag:** no hay uno nuevo; Reportes requiere `ordering` y `settlement`.
- **Pruebas:** 217 de 220 pasan en Resto y los módulos del Core relacionados. Las 3 que fallan son de `modules/boost/quota.test.ts` y son anteriores: esperan nombres de plan de Autos y Propiedades que el código ya no usa. Typecheck, lint y `next build` sin errores.
- **Navegador (`cafe-mesa-qr`):** reportes con cobros de prueba, detalle por barra, tabla, período sin ventas y fechas; guardar un horario con turnos cruzados (rechazado) y corregido; menú público cerrado; plan. Escritorio, móvil y claro (reportes).
- **Sin probar:** reportes con meses de ventas reales, y el pedido a domicilio bloqueado por horario en el navegador (sí en las pruebas automáticas).

**Fase 8 (2026-12-21).**

- **Portada (`/`):** rehecha. Recorre un pedido por mesa, cocina, caja y reportes con pantallas de ejemplo rotuladas como tales. Solo promete lo que existe: sin boletas del SII y con Uber Direct a cuenta del local.
- **Mesa → cocina → caja: probado en el navegador.** Pedido desde el QR con opciones y nota, avance en cocina reflejado en el teléfono, cobro en efectivo con vuelto, mesa liberada y venta sumada en Reportes.
- **Delivery → Uber Direct: probado en el navegador con Uber simulado.** Cotización, pedido, cocina, cobro con tarjeta, repartidor, seguimiento y entrega.
- **Menú público en móvil: probado** a 390 px en claro y oscuro: búsqueda, categorías, ficha, pedido, y local cerrado (no deja pedir a domicilio).
- **Corregido:**
  - Sin webhook de Uber, el seguimiento del cliente quedaba detenido si nadie tenía abierto el panel. Ahora su propia pantalla hace releer el reparto, como máximo una vez por minuto.
  - Páginas de error y de "no encontrada" en español. "Reintentar" vuelve a pedir los datos.
  - Pedidos ofrecía "Despachar" con el reparto ya en camino. Textos contradictorios en el seguimiento y con el local cerrado.
  - El menú público podía mostrar un horario viejo guardado en caché.
  - 14 campos sin etiqueta para lectores de pantalla (`components/ui/field-control.tsx`) y contraste del número de pedidos atrasados en oscuro.
- **Pruebas:** 218 de 221. Las 3 que fallan son las mismas de `modules/boost/quota.test.ts`, anteriores a esta rama. Typecheck, lint y `next build` sin errores.
- **Sin probar:** un pago real de Mercado Pago, una llamada real a Uber Direct y teléfonos físicos (solo tamaño de pantalla emulado). `/panel/empezar` no se volvió a revisar a la vista en esta fase.

**Preparación para fusionar con `main` (2026-12-21).**

- `main` (475f7dd) ya está fusionado en esta rama. En los 13 archivos con choque ambas ramas habían agregado su app en el mismo sitio; quedaron las dos.
- Migraciones renumeradas a `0240`–`0246` sin cambiar su contenido: una base que ya las tenía no las repite. En una base vacía se aplican las 198 y repetirlas no aplica ninguna.
- Typecheck sin errores en la API y las 10 apps. Pruebas: 687 de 692; las 5 que fallan (`boost/quota`, `fans` por permisos de la carpeta temporal y el menú de SimplePropiedades) fallan igual en `main`.
- Al desplegar la API, el arranque crea las tablas de Resto. Las funciones siguen apagadas: `RESTO_RELEASED_FLAGS` está vacío.

## 8. Dependencias externas

| Necesidad | Fase | Estado |
|---|---|---|
| Dominio `simpleresto.app` + DNS | T12 | Diferido por el dueño |
| Servicio Coolify `simpleresto` | T12 | No creado |
| URL de retorno de SimpleResto autorizada en la aplicación de Mercado Pago y un webhook público | 5 | Pendiente. Sin webhook, el pago se confirma por consulta mientras la pantalla de cobro está abierta |
| Cuenta de Uber Direct con acceso a la API (credenciales de prueba y luego reales) | 6 | Pendiente del dueño. La página de Uber para comercios indica que la API es para negocios con más de 1.000 entregas al mes; puede requerir pedir acceso |
| Callbacks Google OAuth y Mercado Pago de producción | T12 / cobro online | Pendiente del dominio |
| Planes pagados y sus precios | 7 | Decisión pendiente del dueño. Se agregan en `modules/advertising/types.ts`; contratar desde el panel requiere además habilitar Resto en el checkout del Core |
| Credenciales de IA con presupuesto | T10 | Existe `GOOGLE_AI_API_KEY` en la API. Confirmar en AI Studio si la llave de producción es la vigente y si está en el plan gratuito: en ese plan Google puede usar los textos para mejorar sus productos, y WhatsApp envía mensajes de clientes |
| Proveedor de boleta electrónica (SII) | Post-MVP | Sin integración; no se promete facturación legal |

## 9. Riesgos

| Riesgo | Mitigación |
|---|---|
| Volver a documentar como hecho algo inexistente | Cada estado "Hecho" enlaza código y pruebas |
| Rama de SimpleFans en paralelo en la misma copia | Resto se desarrolla en un worktree aislado desde `main` |
| Outbox nuevo en el Core afecta a otras verticales | Tablas y helpers nuevos, opt-in; nadie más los usa todavía |
| Tiempo real con varias réplicas de la API | Hoy el aviso en vivo solo llega a los paneles conectados a la réplica que publica el evento. Con una sola réplica no afecta; antes de escalar, pasar el fanout a Redis o a `LISTEN/NOTIFY` |
| Montos de Uber Direct en pesos chilenos sin ejemplo oficial | Conversión en un solo lugar, con rechazo de montos inverosímiles. Confirmar con la primera cotización de prueba |
| Perder `RESTO_CREDENTIALS_KEY` | Las credenciales de proveedores van cifradas; sin la llave, cada local debe reconectarlas |
| Borrar los datos del navegador con ventas sin enviar | Se pierden: están solo en ese equipo. El panel lo advierte |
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

- API: 11 rutas bajo `/locations/:locationId` (ver [SIMPLERESTO_DOMAIN.md §3](./SIMPLERESTO_DOMAIN.md)), migración `0241_simpleresto_catalog`, 9 tipos de evento v1.
- Tests: 5 archivos, 44 tests OK (11 nuevos de Catalog contra Postgres). El entorno de pruebas se extrajo a `modules/resto/test-support.ts` y lo usan Tenant y Catalog.
- Navegador (API :4010 con `RESTO_FLAGS_ENABLED=catalog`, app :3007): carta vacía → crear categoría → crear "Latte" a $3.500 en Cafés → marcar agotado (pasa a "0 a la venta") → editar precio a $3.900 y descripción. Verificado en claro (ancho tablet) y oscuro (1280 px). La DB coincide y los eventos quedaron publicados.
- Corregido durante la verificación: el modal decía "Producto actualizado" sin cambios; crear categoría con la carta vacía no daba confirmación; Inicio decía "Agrega tus productos" aunque ya existieran.
- La carta sigue **apagada por defecto** (`RESTO_RELEASED_FLAGS` vacío). Para verla: `RESTO_FLAGS_ENABLED=catalog` en la API, o `settings.flags.catalog = true` en el local.
- Siguiente: Fase 3 del documento maestro (mesas, QR por mesa y pedido desde la mesa, con precios fijados por el servidor).
