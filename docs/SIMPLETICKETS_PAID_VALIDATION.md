# SimpleTickets — Validación del Flujo Pagado

> **Estado:** Listo para ejecutar en sandbox (Fases 1–4 implementadas localmente). No ejecutar compra real en producción hasta completar la sección de sandbox.
> **Nota técnica:** Las migraciones reales de SimpleTickets comienzan en `0208_simpletickets_foundation` y `0209_simpletickets_fase4`. Ejecutar este checklist al configurar credenciales reales/sandbox de Mercado Pago y SMTP en staging o entorno piloto.

Checklist operativo antes de vender entradas reales. No reemplaza pruebas de carga ni observabilidad continua; valida el camino feliz y los fallos controlados con Mercado Pago.

## 0. Precondiciones de entorno

En `simple-api` (producción o staging equivalente):

- [ ] `TICKETS_APP_URL=https://simpletickets.app`
- [ ] `API_BASE_URL=https://api.simpleplataforma.app` (HTTPS)
- [ ] `MP_OPERATOR_APP_ID`, `MP_OPERATOR_APP_SECRET` y `MP_OPERATOR_OAUTH_STATE_SECRET` configurados
- [ ] `MERCADO_PAGO_WEBHOOK_SECRET` configurado
- [ ] SMTP configurado para correos de entrega de tickets y reembolsos
- [ ] Migración `0208_simpletickets_foundation` (y posteriores) aplicada

Callback OAuth esperado:

`https://api.simpleplataforma.app/api/integrations/mercadopago/callback`

Webhook de pago:

`https://api.simpleplataforma.app/api/tickets/payments/mercadopago/webhook?order=<publicId>`

## 1. Sandbox — compra pagada

1. Crear organizador de prueba e iniciar sesión en SimpleTickets (`localhost:3006` o staging).
2. Conectar Mercado Pago (cuenta de prueba / app de test).
3. Crear evento borrador con al menos un tipo de entrada pagada (> $0).
4. Subir portada y publicar el evento.
5. Abrir la URL pública `/evento/<slug>` en otra sesión/navegador.
6. Completar checkout con comprador de prueba y pagar en Mercado Pago sandbox.
7. Verificar:
   - [ ] El webhook confirma el pedido (`paid`) tras verificación S2S.
   - [ ] Se emiten entradas individuales con QR opaco.
   - [ ] Llega el correo de entrega (y queda registrado en `ticket_deliveries`).
   - [ ] `/orden/<publicId>?token=<accessToken>` muestra las entradas y permite descarga PDF / reenvío.
8. Escanear un QR en `/panel/accesos` y confirmar admisión atómica e idempotente (y rechazo al reintentar).

## 2. Sandbox — cancelación / devolución

1. Verificar expiración automática de reserva (15 min) liberando cupos sin compra confirmada.
2. En Fase 2: probar reembolso individual y cancelación de evento con anulación de tickets.

## 3. Compra real controlada (monto mínimo)

Solo después de sandbox en verde y revisión legal/tributaria:

1. Usar credenciales de producción de Mercado Pago del organizador real.
2. Publicar un evento de prueba con precio mínimo y aforo bajo.
3. Comprar **una** entrada con tarjeta real.
4. Confirmar webhook, emisión, correo, PDF y acceso.
5. Reembolsar desde Mercado Pago / panel y archivar el evento.
