# SimpleResto — Hoja de ruta 2 (fases 9 a 20)

> **Estado 2026-12-22:** fases 9 a 20 construidas, salvo PedidosYa. Lo que falta para usarlas con proveedores reales está en `SIMPLERESTO_IMPLEMENTATION_STATUS.md` §6. La tabla de abajo describe el punto de partida.

Investigación del 2026-12-21. Propuesta: cada fase se confirma con el dueño antes de empezar.
Siguen vigentes los principios de `SIMPLERESTO_PRINCIPLES.md`: ser completo no significa mostrar más botones.
Todo lo nuevo se activa cuando el local lo necesita, y la IA sugiere dentro de cada pantalla, sin menú propio.

## 1. Qué ofrece hoy el mercado

Precios y funciones publicados por cada empresa, consultados el 2026-12-21. "No publicado" no significa que no exista.

| Función | Fudo (Chile) | Toteat (Chile) | Justo (Chile) | SimpleResto hoy |
|---|---|---|---|---|
| Venta en mostrador y toma de pedidos del personal | Sí | Sí | Sí (PDV) | **No** |
| Propina | Sí | No publicado | No publicado | **No** |
| Dividir la cuenta | Sí | No publicado como función | No publicado | **No** |
| Comanda y precuenta impresas | Sí | Sí | No publicado | **No** |
| Boleta electrónica del SII | Incluida, sin costo | Todos los planes | No publicado | **No** |
| Inventario, recetas y mermas | Plan Avanzado | Plan Avanzado | Inventario en PDV y Élite | **No** |
| Pantalla de cocina | Módulo pagado | Plan Avanzado | PDV, 360 y Élite | Sí |
| Pedido con QR en la mesa | Plan Avanzado | No publicado | No publicado | Sí |
| Apps de delivery en un solo lugar | Módulo pagado | 3, 8 o ilimitadas según plan | No publicado | **No** |
| Repartidores propios de la plataforma | No publicado | No publicado | JustoDelivery | Uber Direct (sin prueba real) |
| Fidelización | Puntos | Descuentos y promociones | Sí | **No** |
| Reservas | Sí | Plan Corporativo | Sí | **No** |
| Pedidos por WhatsApp con IA | Sí (IA desde $42.500/mes) | No publicado | Sí (cobro por conversación) | **No** |
| Análisis con IA | Fudo AI; gastos desde una foto | Desde $27.990/mes | Conexión MCP en Élite | **No** |
| Funciona sin internet | "100 % online" | Sí | No publicado | **No** |

**Precios de referencia al mes, sin IVA:** Fudo $25.500 / $34.500 / $52.500 más módulos. Toteat desde $39.900 más 0,7 % de la venta. Justo UF 0,5 a UF 7 por local.

**Fuera de Chile:**
- **Toast:** agentes de IA que arman turnos según la venta esperada, mejoran la carta y sugieren precios; venta sugerida al tomar el pedido; reservas y lista de espera.
- **Square:** tótem y teléfono con pedidos por voz (IA) y compras centralizadas.
- **Brasil (iFood, Goomer, Brendi):** pedidos por WhatsApp con texto o audio.

## 2. Conclusión

1. **Falta la base.** Hoy solo el cliente puede crear un pedido. Sin venta en mostrador, propina, descuentos, cuenta dividida, comandas impresas y boleta, un restaurante chileno no puede reemplazar su sistema actual. Va primero.
2. **Lo moderno ya es estándar:** WhatsApp con IA, reservas, fidelización e inventario no diferencian por sí solos.
3. **Dónde ganar:** todo incluido y conectado, en vez de módulos sueltos; la IA dentro del trabajo diario; una experiencia del cliente mejor (pagar, dividir y dejar propina desde el teléfono); y seguir vendiendo con mala señal.

## 3. Fases

### Fase 9 — Vender: mostrador, garzones y cuenta completa
- Venta rápida: buscar, tocar, cobrar. Para comer aquí o para llevar.
- Garzón desde su teléfono: abre la mesa, agrega productos, envía a cocina, mueve o une mesas.
- Propina sugerida, siempre opcional para el cliente, separada de la venta y visible en el cierre de caja por persona.
- Dividir la cuenta por personas, por productos o por monto.
- Descuentos y cortesías con motivo y permiso.
- Comanda y precuenta para impresora de 80 mm desde el navegador.
- **Depende de:** nada externo. **Termina cuando** un café puede operar un día entero sin otro sistema (salvo la boleta).

### Fase 10 — El teléfono del cliente
- Pagar la cuenta desde la mesa, dividirla y dejar propina.
- Pedidos para retirar, ahora o programados.
- "Suele pedirse con…" según ventas reales; alérgenos y filtros; carta en otros idiomas; llamar al garzón.
- App instalable (PWA) para el equipo, con aviso de pedidos nuevos.
- **Depende de:** cuenta de Mercado Pago del local para probar un pago real.

### Fase 11 — Boleta electrónica
- Boleta al cobrar, envío por correo o QR, nota de crédito al anular y reintento si falla el SII.
- A través de un proveedor con API. Candidatos vistos: SimpleAPI (varios RUT, desde 5 UF al año) y OpenFactura ($360.000 al año por razón social).
- **Depende de:** elegir proveedor y, por cada local, certificado digital y folios. **Riesgo:** ningún proveedor confirma en su web la emisión por cuenta de terceros; hay que preguntarlo. Se puede adelantar en cuanto haya proveedor.

### Fase 12 — Inventario que se cuida solo
- Ingredientes, recetas, costo y margen por plato; mermas y conteos.
- Descuento automático al vender y "agotado" automático.
- Foto de la factura del proveedor → la IA propone la compra → el dueño confirma.
- Lista de compra sugerida según la venta esperada.

### Fase 13 — Clientes que vuelven
- Ficha del cliente a partir de sus pedidos, con consentimiento. Reutiliza los contactos del Core.
- Puntos o visitas, cupones y tarjetas de regalo.
- Reservas y lista de espera con aviso, conectadas al mapa de mesas.
- Opinión después de comer: privada para el local, con enlace a Google para todos por igual.

### Fase 14 — WhatsApp que atiende y vende
- Responde horario, carta y estado del pedido; toma pedidos y reservas por texto o audio.
- El servidor fija precios y el cliente confirma antes de crear el pedido. Pasa a una persona cuando hace falta.
- **Depende de:** número de WhatsApp Business por local y presupuesto de IA. Meta prohíbe los asistentes generales, pero permite los que atienden a un negocio.

### Fase 15 — IA dentro del trabajo diario
- Crear la carta desde una foto o PDF; descripciones y traducciones.
- Resumen del día en lenguaje simple, con la causa y una acción sugerida.
- Venta esperada por hora; platos que conviene destacar, ajustar o retirar.
- Preguntar por los datos del negocio en español. Cada respuesta muestra de dónde salió.
- Todo se acepta, edita o descarta, con límite de gasto por local.
- Crear la carta desde una foto es candidata a adelantarse: acorta mucho la puesta en marcha.

### Fase 16 — Crecer
- PedidosYa, Uber Eats y Rappi en la misma pantalla de pedidos. PedidosYa exige un acuerdo de confidencialidad y desarrollo en su ambiente de pruebas.
- Cobro en terminales Mercado Pago Point enviado desde la caja.
- Turnos y asistencia del equipo; varios locales; tótem de autoservicio; modo sin internet completo; API y conexión para asistentes de IA (MCP).

### Fases 17 a 20 — Ordenar y completar (2026-12-22)

El dueño pidió un menú más corto, menos desorden y seguir comparando con la competencia.

| Fase | Qué entró | Quién ya lo ofrecía |
|---|---|---|
| 17 Orden | Menú lateral de seis áreas con pestañas, buscador de secciones y Ajustes por grupos | — |
| 18 Cocina y servicio | Estaciones con su comanda y tiempos de la comida ("marchar") | Square, Toteat |
| 19 Carta | Precio por horario, porciones que se descuentan solas y combos | Lightspeed, Toast, Fudo |
| 20 Finanzas | Gastos y proveedores, resultado del mes, flujo de caja, ventas a cuenta y auditoría | Fudo |

### Fases 21 a 23 — Las candidatas que quedaban (2026-12-23)

| Fase | Qué entró |
|---|---|
| 21 Salón y control | Clave corta para autorizar anulaciones y descuentos; plano visual del salón |
| 22 Producción | Preparaciones (subrecetas) con su costo y rendimiento; traslados entre locales con diferencias |
| 23 Campañas | Correos a clientes que aceptaron promociones, por grupo, con cupón, programación y conteo de quienes volvieron |

**Siguiente candidata:** campañas por WhatsApp. Requiere plantillas aprobadas por Meta y tiene costo por mensaje.

## 4. Orden y motivo

| Orden | Fase | Por qué |
|---|---|---|
| 1 | 9 | Sin esto no reemplaza a ningún sistema |
| 2 | 10 | Es lo que el comensal ve y recuerda |
| 3 | 11 | Obliga a tener proveedor: iniciar la conversación ya |
| 4 | 12 | Ahorro directo para el dueño |
| 5 | 13 | Usa los pedidos y clientes ya registrados |
| 6 | 14 | Necesita pedidos para llevar (10) y reservas (13) |
| 7 | 15 | Rinde más con costos (12) e historial de ventas |
| 8 | 16 | Depende de convenios y de locales en marcha |

**Transversal:** cifrar las credenciales de Uber y Mercado Pago antes del primer cliente real.

## 5. Decisiones del dueño

- Proveedor de boleta electrónica (Fase 11).
- Número de WhatsApp y presupuesto de IA (Fases 12, 14 y 15).
- Contacto comercial con PedidosYa, Rappi y Uber Eats (Fase 16).
- Precios. Lo que más se nota frente a la competencia sería un precio sin módulos ni comisión por venta.

### Nombre y app para el público (decidido el 2026-12-24)

- **SimpleResto es el nombre definitivo** del sistema para locales.
- **La app para pedir comida será una marca aparte**, con nombre por definir y conectada a SimpleResto. Es una etapa futura: por ahora no se construye nada de ella. Precisa el punto "Fuera de alcance" del documento maestro, que ya la dejaba como fase separada.
- **Solo comida:** no incluirá otros tipos de negocio.
- **Cada local decide si aparece.** Se activa desde SimpleResto y nunca viene encendido.
- **Los pedidos llegarían a la misma cocina y caja** que el resto, como un canal más.
- **Cuándo:** al tener suficientes locales activos en una misma comuna. Falta definir cuántos.
- **Pendiente del dueño:** registrar `simpleresto.app` y revisar la marca en INAPI.

## 6. Sin confirmar

- Las reglas exactas de propina y de boleta en las fuentes oficiales (BCN y SII): sus páginas no se pudieron leer. Verificar antes de las fases 9 y 11.
- Si Mercado Pago Point permite en Chile operar con las cuentas de cada restaurante.
- El detalle de las novedades de otoño 2026 de Toast.

## 7. Fuentes

- Fudo: https://fu.do/es-cl/precios/ · Toteat: https://toteat.com/precios · Justo: https://www.getjusto.com/planes
- Toast: https://support.toasttab.com/en/article/Everything-Toast-announced-in-our-Spring-26-Release · https://www.nrn.com/restaurant-technology/toast-unveils-an-array-of-new-ai-agents-for-restaurants
- Fases 17 a 20: https://www.lightspeedhq.com/pos/restaurant/features/ · https://squareup.com/us/en/point-of-sale/restaurants/features · Fudo, Toteat y Toast (enlaces de arriba)
- Square: https://www.pymnts.com/restaurant-technology/2026/square-launches-voice-ai-equipped-kiosk-tackle-qsr-staffing-shortages/ · https://squareup.com/us/en/press/square-releases-food-beverage
- Brasil: https://canaltech.com.br/apps/ifood-lanca-agente-de-ia-que-permite-fazer-pedidos-pelo-whatsapp-veja-como-usar/ · https://www.mobiletime.com.br/noticias/27/07/2026/goomer-assistente-ia/
- WhatsApp: https://respond.io/blog/whatsapp-general-purpose-chatbots-ban
- Propina: https://www.sernac.cl/portal/604/w3-article-81623.html
- Boleta: https://www.simpleapi.cl/Precios · https://www.openfactura.cl/
- Point: https://www.mercadopago.cl/developers/es/docs/mp-point/payment-processing · PedidosYa: https://integrar.pedidosya.com/es/documentation
