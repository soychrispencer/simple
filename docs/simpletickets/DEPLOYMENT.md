# Despliegue y Entorno — SimpleTickets

> **Atención:** `simpletickets.app` pertenece a un tercero. No lo agregues a `CORS_ORIGINS`, Google ni Mercado Pago; reemplázalo por el dominio propio cuando exista.

## 1. Puertos y dominios

- **Desarrollo local:**
  - `apps/simpletickets`: `http://localhost:3006`
  - `@simple/api`: `http://127.0.0.1:4000` (con rewrite same-origin `/api/*` desde Next.js)
- **Producción prevista (Coolify + Docker):**
  - App: `https://simpletickets.app` (`NEXT_PUBLIC_API_URL` vacío + `API_INTERNAL_URL=https://api.simpleplataforma.app`)
  - API: `https://api.simpleplataforma.app`

## 2. Variables de entorno requeridas

### En `services/api`
- `DATABASE_URL` (PostgreSQL)
- `SESSION_SECRET` (secreto robusto en producción)
- `API_BASE_URL` (HTTPS en producción para webhooks Mercado Pago)
- `TICKETS_APP_URL=https://simpletickets.app` (en local `http://localhost:3006`)
- `CORS_ORIGINS` (incluir el dominio propio de la app)
- `MP_OPERATOR_APP_ID`, `MP_OPERATOR_APP_SECRET`, `MP_OPERATOR_OAUTH_STATE_SECRET`
- `MERCADO_PAGO_WEBHOOK_SECRET` (en local opcional `MERCADO_PAGO_WEBHOOK_ALLOW_UNSIGNED=true`)
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`
- `STORAGE_PROVIDER` (`local` en dev, `cloudflare-r2` en prod)

### En `apps/simpletickets`
- `API_INTERNAL_URL` (`http://127.0.0.1:4000` en dev, `https://api.simpleplataforma.app` en prod)
- `NEXT_PUBLIC_API_URL` (vacío en prod para usar rewrite same-origin)
- `NEXT_PUBLIC_APP_URL` (`http://localhost:3006` en dev, `https://simpletickets.app` en prod)

## 3. Regla de lanzamiento

No habilitar ventas reales en producción hasta completar:
1. Pruebas automatizadas de concurrencia, idempotencia y aislamiento en verde.
2. Checklist de [SIMPLETICKETS_PAID_VALIDATION.md](../SIMPLETICKETS_PAID_VALIDATION.md) en sandbox y compra real controlada con monto mínimo.
3. Revisión legal y tributaria (Ley 21.719, SERNAC, SII).

## 4. Antes de publicar (revisado el 22 de diciembre de 2026)

1. **Dominio:** `simpletickets.app` pertenece a un tercero. Sigue en el código por decisión del dueño, pero no se puede publicar ahí. `scripts/coolify-env-audit.mjs` marca `TICKETS_APP_URL` como prohibida por ese motivo: hay que actualizar esa regla cuando exista el dominio definitivo.
2. **`TICKETS_APP_URL` es obligatoria en la API.** Sin ella (ni `MERCADO_PAGO_PUBLIC_ORIGIN_TICKETS`), los enlaces de los correos y de los QR para compartir apuntan a `http://localhost:3006`.
3. **`TICKETS_QR_SECRET`** con valor propio y estable: si cambia, los QR ya emitidos dejan de servir.
4. **Migraciones:** `pnpm run db:apply:post-journal` aplica `0250`, `0251`, `0252` y los índices `0270` a `0275`.
5. **IA (opcional):** `GEMINI_API_KEY` o `GOOGLE_AI_API_KEY`. Sin clave, el borrador automático y las respuestas a dudas quedan apagados y lo demás funciona igual.
6. **Imagen Docker:** `apps/simpletickets/Dockerfile` está escrito pero nunca se ha construido.
7. **Probar con servicios reales:** pago y devolución parcial con Mercado Pago, correos, y la cámara del escáner en un teléfono.
