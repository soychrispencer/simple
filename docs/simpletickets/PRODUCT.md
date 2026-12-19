# SimpleTickets — Definición de Producto

## 1. Visión y posicionamiento

**SimpleTickets** es la plataforma web del ecosistema Simple para que bandas, productoras, bares, teatros, universidades, empresas y organizadores independientes creen eventos, vendan entradas online sin comisión por venta, emitan tickets digitales con QR único y controlen el acceso en puerta desde un solo panel.

- **Mercado inicial:** Chile · **Moneda inicial:** `CLP` · **Idioma:** Español (`es-CL`) · **Zona horaria por defecto:** `America/Santiago`.
- **Segmento de entrada:** Música independiente, conciertos de admisión general y productoras pequeñas/medianas.

## 2. Clasificación de definiciones

- **Definido:** Visión, filosofía de no-comisión por venta, integración con Simple Core, reglas de seguridad financiera e inventario.
- **Propuesto:** Estructura modular A–N, planes comerciales iniciales (`Free`, `Evento`, `Pro`, `Productora`) y UX de comprador/organizador.
- **Pendiente de validar:** Disposición a pagar de productores, fricción de onboarding con Mercado Pago OAuth vs otras pasarelas, tarifas reales negociadas y flujo tributario final.

## 3. Módulos funcionales

| Módulo | Alcance | Fase |
|---|---|---|
| **A. Sitio público** | Portada de eventos, búsqueda, filtros por ciudad/categoría/fecha, página del evento (`/evento/[slug]`), perfil público de organizador (`/organizador/[slug]`) y páginas legales | Fase 1 |
| **B. Panel organizador** | Resumen financiero (bruto, tarifa pasarela, devoluciones, neto), gestión de eventos, órdenes y asistentes | Fase 1 |
| **C. Creación de eventos** | Wizard por pasos con borrador, vista previa, fechas/hora, recinto, capacidad, visibilidad y estados (`draft`, `scheduled`, `published`, `paused`, `sold_out`, `completed`, `cancelled`) | Fase 1 |
| **D. Tipos de entradas** | Categorías pagadas y gratuitas (`paid`, `free`, `invitation`, `courtesy`), precios CLP, cupos, límites por compra, orden y ventanas de venta | Fase 1 |
| **E. Checkout y compra** | Compra móvil sin cuenta obligatoria, reserva temporal (15 min), precio final transparente, cupones (Fase 2) | Fase 1 |
| **F. Órdenes y pagos** | Entidades separadas (`Order`, `Payment`, `Ticket`), webhook firmado + verificación S2S, idempotencia | Fase 1 |
| **G. Tickets digitales y QR** | Ticket individual por unidad, QR opaco CSPRNG, vista web `/orden/[publicId]`, PDF descargable y entrega por correo | Fase 1 |
| **H. Control de acceso** | Scanner PWA con cámara y lectura manual, puerta/operador, resultado atómico (`admitted`, `already_used`, `invalid`, `voided`, `wrong_event`) | Fase 1 (núcleo) / Fase 2 (multi-puerta/staff) |
| **I. Gestión de asistentes** | Listado, búsqueda, filtros, reenvío de ticket, anulación autorizada, exportación CSV (Fase 2) | Fase 1 (básico) / Fase 2 (CSV/anulación) |
| **J. Promociones** | Cupones porcentuales y fijos, códigos privados, vigencias, límites de uso, promotores | Fase 2 / Fase 3 |
| **K. Comunicación** | Confirmación, envío/reenvío de tickets, avisos de cancelación y reembolso, recordatorios | Fase 1 (transaccional) / Fase 3 (recordatorios) |
| **L. Reportes y analítica** | Ventas por día y tipo, ingresos brutos/netos/comisión pasarela, asistencia, conversión y cupones | Fase 1 (resumen) / Fase 2-3 (avanzado) |
| **M. Admin Simple** | Gestión acotada y auditable en SimpleAdmin (organizaciones, eventos, órdenes, incidencias de pago, planes) | Fase 2 |

## 4. Criterio de MVP terminado

El MVP está completo cuando un usuario puede ejecutar de extremo a extremo:
1. Registrarse y verificar correo.
2. Crear o seleccionar su organización en Simple.
3. Conectar su cuenta Mercado Pago (para eventos pagados) o crear un evento gratuito.
4. Crear un evento, configurar tipos de entradas y publicarlo.
5. Desde una sesión de comprador (sin registro), reservar y comprar una entrada real (sandbox y prueba controlada).
6. Confirmar el pago vía webhook autenticado y S2S.
7. Recibir el ticket QR por correo, visualizarlo en `/orden/[publicId]` y descargarlo en PDF.
8. Consultar la venta y asistente desde `/panel`.
9. Escanear el QR desde otro teléfono en `/panel/accesos` y recibir confirmación atómica de acceso (y rechazo si se intenta escanear nuevamente).
