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
