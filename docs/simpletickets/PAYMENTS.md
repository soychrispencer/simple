# Estrategia y Arquitectura de Pagos — SimpleTickets

## 1. Principio financiero fundamental

**SimpleTickets no recauda, custodia ni redistribuye dinero de las entradas.**

- Cada organizador conecta su propia cuenta de pasarela (OAuth en Mercado Pago en Fase 1).
- El pago del comprador se liquida directamente en la cuenta del organizador, sujeto únicamente a las tarifas y plazos propios de la pasarela.
- `platform_fee_amount` (comisión SimpleTickets) es siempre `0` en las órdenes de entradas.

## 2. Comparativa de pasarelas en Chile

| Pasarela | Modelo de flujo | Custodia Simple | Fricción onboarding banda/productora | Fase |
|---|---|---|---|---|
| **Mercado Pago (OAuth Marketplace)** | `marketplace_fee = 0`, preferencia creada con token OAuth del organizador | **No** (abono directo a cuenta MP del organizador) | Baja (conectar cuenta MP en 2 clics) | **Fase 1 (MVP)** |
| **Flow** | Requiere credenciales API por comercio o acuerdo partner/subcomercio | Sin acuerdo partner, requiere BYO API Key del organizador | Media | **Fase 2-3 (Evaluación)** |
| **Transbank Webpay Plus** | Código de comercio propio por organizador | No (con código propio), pero Webpay Mall centraliza liquidación | Alta (contrato Transbank por cada organizador) | **Fase 2-3 (Productoras con contrato)** |
| **Khipu** | Transferencia bancaria directa por comercio | Requiere credenciales por comercio | Media (solo transferencias, sin tarjetas) | **Evaluación futura** |

## 3. Reglas obligatorias de procesamiento

1. **Verificación Server-to-Server (S2S):** La redirección de `back_urls` es solo informativa para el usuario; nunca emite entradas. La emisión ocurre únicamente cuando un webhook verificado (o conciliación S2S) consulta `GET /v1/payments/{id}` con el token del organizador y valida:
   - `status === 'approved'`
   - `transaction_amount === order.totalAmount`
   - `currency_id === 'CLP'`
   - `external_reference === order.id`
2. **Idempotencia:** Toda orden usa `(event_id, idempotency_key)` y cada pago confirmado registra `UNIQUE (provider, provider_payment_id)` y `ticket_payment_webhook_events`.
3. **Refresh de OAuth:** Los tokens de Mercado Pago tienen caducidad temporal; el backend debe refrescar automáticamente con `refresh_token` cuando `mp_token_expires_at` está próximo a expirar.
4. **Separación de facturación SaaS:** Cuando se habiliten los planes pagos (`Evento`, `Pro`, `Productora`), esos cobros usarán el flujo Core `payment_orders` hacia la cuenta propia de Simple, totalmente separado de `ticket_orders`.

## 4. Validaciones pendientes con proveedores y asesoría

- Confirmar en sandbox y producción el comportamiento de `x-signature` en webhooks de pagos creados con `access_token` OAuth de vendedor en Mercado Pago Chile.
- Validar políticas de retención/contracargos de Mercado Pago para espectáculos en vivo.
- Revisión contable/tributaria sobre DTE de entradas (emitidas por el organizador) y boletas/facturas SaaS de Simple (Circular SII 39/2025).
