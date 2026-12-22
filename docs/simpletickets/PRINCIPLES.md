# Principios de SimpleTickets

## 1. Principios de negocio

1. **Cero comisión por venta de plataforma:** SimpleTickets no cobra porcentaje sobre el valor de las entradas (`platform_fee_amount = 0`).
2. **El dinero pertenece al organizador:** SimpleTickets no actúa como billetera ni custodio de fondos. Cada organizador conecta su propia cuenta de pasarela.
3. **Transparencia total:** Se distingue siempre entre el precio de la entrada, la comisión de SimpleTickets (`$0`) y la tarifa externa del procesador de pagos.
4. **Separación clara de hipótesis vs. definiciones:** Precios de planes, límites numéricos y condiciones comerciales se parametrizan en configuración, no en código rígido, hasta validarse con organizadores reales.
5. **Control del organizador sobre su audiencia:** El organizador conserva acceso a sus compradores y asistentes conforme a los consentimientos y a la Ley 21.719.

## 2. Principios de arquitectura e integración con Simple Core

1. **Reutilizar Simple Core, nunca duplicar:** Autenticación (`users`), espacios de trabajo (`accounts`, `account_users`), almacenamiento (`StorageProvider`), notificaciones in-app (`platform_notifications`), diseño (`@simple/ui`) y OAuth de Mercado Pago (`modules/mercadopago`) se consumen desde Core.
2. **Aislamiento de verticales:** Ningún cambio de SimpleTickets puede alterar ni romper `simpleautos`, `simplepropiedades`, `simpleagenda`, `simpleserenatas`, `simplefans` o `simpleadmin`.
3. **Fuente única de verdad en PostgreSQL:** Sin cachés mutables en memoria para inventario, órdenes, pagos o tickets.
4. **Aislamiento estricto por organización (`account_id`):** Toda consulta privada valida pertenencia vigente en `account_users` y filtra por `account_id`.

## 3. Reglas invariantes de ingeniería

1. **Nunca sobrevender:** Todo descuento o reserva de cupo ocurre dentro de una transacción PostgreSQL con locks determinísticos (`ORDER BY id ASC FOR UPDATE`) y `CHECK (sold_count + reserved_count <= quota)`.
2. **No confiar en redirecciones del navegador:** Ningún ticket definitivo se emite por volver a una URL de éxito; solo mediante webhook autenticado y verificación server-to-server (o flujo explícito de entrada gratuita `$0`).
3. **Idempotencia en pagos, webhooks, reembolsos y check-in:** Un webhook repetido o un doble clic en puerta jamás duplica entradas ni genera dos ingresos válidos.
4. **QR opaco sin PII:** El código QR contiene un token criptográficamente aleatorio verificado contra su hash SHA-256 en el servidor, sin exponer email, RUT ni datos personales en el código.
5. **Validación de acceso online-first y atómica:** En v1 no se aprueban accesos offline; la validación ejecuta `UPDATE ... WHERE status = 'valid'` y un índice único parcial impide dos admisiones exitosas para el mismo ticket.
6. **Honestidad operativa:** No presentar funcionalidades simuladas como listas para producción real.
