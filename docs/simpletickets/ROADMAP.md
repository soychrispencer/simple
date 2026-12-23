# Roadmap de Desarrollo — SimpleTickets

## Fase 0 — Auditoría y Preparación ✅
- Auditoría completa del monorepo `Simple` (`fbf019a`).
- Detección de discrepancias con documentación previa (`docs/SIMPLETICKETS_PLAN.md`).
- Diseño de arquitectura modular, modelo de datos, estrategia de pagos y riesgos.

## Fase 1 — MVP Funcional (Ciclo Comercial Real) ✅ Completado
- **E1.1:** ✅ Esquema DB (`ticket_*`), migración `0208_simpletickets_foundation.sql` aplicada en PostgreSQL local, registro de `'tickets'` en Core (MP OAuth, CORS, email brand, `@simple/types`).
- **E1.2:** ✅ API de organizadores, recintos, eventos, tipos de entrada y subida de portadas.
- **E1.3:** ✅ Inventario atómico con reservas TTL 15 min, cron de liberación, checkout idempotente, pasarela Mercado Pago (token organizador, fee `0`), webhooks firmados + S2S, flujo gratuito `$0`.
- **E1.4:** ✅ Emisión de tickets individuales con token QR opaco, PDF descargable, outbox `ticket_deliveries`, y endpoint atómico de check-in.
- **E1.5:** ✅ Aplicación `apps/simpletickets` (sitio público, checkout móvil sin cuenta, `/orden/[publicId]`, `/panel` organizador, `/panel/accesos` Scanner PWA).
- **E1.6:** ✅ Migración `0208` aplicada localmente; pendiente ejecutar prueba end-to-end en sandbox Mercado Pago con productor piloto.

## Fase 2 — Operación Profesional ✅ Implementado
- ✅ Puertas configurables y múltiples operadores simultáneos en recinto.
- ✅ Roles granulares (`organizer_admin`, `producer`, `finance`, `access`, `marketing`) + `/panel/equipo`.
- ✅ Cupones (% y monto fijo), cortesías, desbloqueo de entradas `code_only` por código/enlace + `/panel/promociones`.
- ✅ Reembolsos totales registrados en `ticket_refunds` + cancelación masiva de evento con reembolso coordinado.
- ✅ Reportes agregados (`/panel/reportes`) y exportación CSV sanitizada de ventas y asistentes.
- ✅ Vista de supervisión, incidentes y planes configurables en `SimpleAdmin` (`/tickets`).

## Fase 3 — Comercialización SaaS ✅ Implementado (Evaluación pasarela secundaria pendiente)
- ✅ Configuración dinámica de planes (`Free`, `Evento`, `Pro`, `Productora`) desde `ticket_plan_configs` con resolución y enforcement parametrizable (`isHypothesis` / `SIMPLE_TICKETS_ENFORCE_PLANS`).
- ✅ Cobro de suscripciones y licencias individuales por evento vía Core `payment_orders` + Mercado Pago y activación en `ticket_event_licenses` (`/panel/planes`).
- ✅ Múltiples marcas organizadoras bajo una organización (`Productora`) seleccionables en eventos y configurables en `/panel/configuracion`.
- ✅ Promotores y enlaces de atribución (`?ref=` / `/panel/promociones` / reportes) y recordatorios automáticos pre/post evento (`cron.ts` + `deliveries.ts`).
- ⏳ Evaluación de pasarela secundaria (Flow / Webpay Plus propio) según validación comercial en Chile.

## Fase 4 — Diferenciación ✅ Implementado
- ✅ Mapas de recintos y asientos numerados configurables por evento (`ticket_seat_maps`, `ticket_seats`) con reserva atómica en checkout y asignación en QR/PDF.
- ✅ Listas de espera por evento (`ticket_waitlist_entries`) y envío masivo de disponibilidad desde el panel.
- ✅ Transferencia controlada de entradas (`ticket_transfers`) con rotación criptográfica del QR token (`ticket_tokens`) para anular copias previas.
- ✅ API pública REST (`/api/v1/tickets/*`) con API Keys (`stk_live_...`) y webhooks salientes firmados HMAC-SHA256 desde `/panel/desarrolladores`.

## Fase 5 — Funciones avanzadas ✅ Implementado en local (22 de diciembre de 2026)

**Vender más**
- ✅ Etapas de precio por fecha o cantidad, aporte libre, mesas y packs que admiten a varias personas, abonos para varios eventos.
- ✅ Adicionales antes y después de comprar, tarjetas de regalo, aporte voluntario, premios por invitar amigos.
- ✅ Venta incrustada en otros sitios (`/widget.js`, `/embed/[slug]`), píxel de Meta y Google Analytics por marca.
- ✅ Recuperación de compras sin terminar, mensajes segmentados, seguir organizadores y guardar eventos.
- ✅ Embudo de visita a compra, origen del tráfico y proyección de venta.

**Proteger la entrada**
- ✅ QR que cambia cada 20 segundos, QR visible solo cerca del evento, fila virtual, límite por persona, eventos con invitación o aprobación.
- ✅ Reventa oficial con precio máximo y QR nuevo para quien compra.

**El día del evento**
- ✅ Escáner con entrada, salida y reingreso; sigue sin conexión con lista guardada y envía todo al volver la red.
- ✅ Taquilla, entrega de adicionales y saldo para consumir dentro del evento.

**Después**
- ✅ Devoluciones totales, parciales o como saldo; solicitudes del comprador; cancelación y cambio de fecha con aviso.
- ✅ Opiniones de compradores verificados y certificados de asistencia.
- ✅ Consulta de eventos desde asistentes de IA (`/llms.txt`, `/api/public/tickets/mcp`), borrador desde texto o afiche y respuestas a dudas.

**Pendiente**
- ⏳ Con credenciales externas: Apple Wallet, Google Wallet, clave de IA en producción.
- ⏳ No construido: cuotas propias, membresías recurrentes, SMS, ingreso facial, recarga de saldo en línea, segunda pasarela.
