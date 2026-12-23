# Seguridad, Privacidad y Cumplimiento Legal

## 1. Seguridad técnica

- **Autenticación y sesiones:** Cookie `HttpOnly` JWT firmada con `SESSION_SECRET` (Core `@simple/api`), `requireVerifiedSession` en todo el panel `/api/tickets/*`.
- **Aislamiento por organización (`account_id`):** Todas las rutas privadas validan membresía activa en `account_users` en PostgreSQL antes de leer o mutar recursos.
- **Protección de webhooks:** Verificación HMAC `x-signature` con secreto configurado (en producción se rechazan webhooks sin firma válida) + verificación S2S contra la pasarela.
- **Tokens QR no predecibles:** Generación con `crypto.randomBytes(32)` (256 bits de entropía), almacenamiento exclusivo del hash SHA-256 en `ticket_tokens`, validación constante y sin PII dentro del payload del QR.
- **QR que cambia solo:** `ST2.<código>.<intervalo>.<firma>` con HMAC por entrada, intervalos de 20 segundos y tolerancia de dos. La cámara rechaza el código impreso; la búsqueda manual queda para el personal.
- **Escáner sin conexión:** la lista guardada en el teléfono contiene nombres y claves de verificación. Se puede borrar desde la pantalla de Puerta. Dos teléfonos sin conexión no se enteran de lo que hizo el otro: los choques se informan al volver la red.
- **Acceso público a órdenes (`/orden/:publicId`):** Protegido con token opaco de acceso de orden (`accessToken` entregado al crear checkout y en el correo), evitando enumeración secuencial de compradores.
- **Protección contra abuso:** Rate limiting en checkout, reenvío de correos, login y validación de check-in; validación estricta de payloads con Zod.
- **Secretos:** Tokens OAuth del organizador nunca se envían al frontend; se recomienda cifrado en reposo cuando se habilite clave de cifrado dedicada (`TICKETS_TOKEN_ENCRYPTION_KEY`).

## 2. Protección de datos personales — Ley 21.719 (Chile)

La Ley 21.719 (entrada en vigencia: **1 de diciembre de 2026**) aplica plenamente desde el lanzamiento:

- **Minimización y finalidad:** En checkout solo se recogen los datos necesarios para emitir y entregar la entrada (nombre, apellido, email y teléfono opcional).
- **Separación de consentimientos:** El envío transaccional de entradas y avisos del evento está separado de comunicaciones promocionales (`marketing_opt_in` desmarcado por defecto y explícito).
- **Roles de tratamiento:** SimpleTickets actúa como proveedor tecnológico / encargado de tratamiento respecto a los asistentes del organizador, y como responsable respecto a la cuenta del organizador. Se debe formalizar mediante Términos y Contrato de Encargo de Tratamiento antes de abrir ventas reales.
- **Derechos ARCOP:** Páginas públicas `/privacidad` y `/terminos` con canal claro de contacto para acceso, rectificación, cancelación, oposición y portabilidad.

## 3. Protección al consumidor — Ley 19.496 / SERNAC

- **Precio total informado:** El checkout muestra el valor final exacto (`$0` comisión Simple) antes de iniciar el pago, sin cargos ocultos.
- **Identidad del organizador:** Cada página pública de evento y orden muestra el nombre comercial/legal del organizador, correo de soporte y condiciones de devolución definidas para el evento.
- **Prevención de sobreventa:** Garantizada por restricciones transaccionales en PostgreSQL (`CHECK` + locks `FOR UPDATE`).
- **Cancelación y cambios:** Debe existir flujo documentado y operativo de reembolso / comunicación a compradores antes de ventas comerciales reales.
