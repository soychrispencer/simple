# Configuración de Variables de Entorno en Coolify

Para cada servicio ir a **Settings → Environment Variables** y pegar el bloque correspondiente.
Los valores reales de cada secreto están en el gestor de secretos de Coolify o en `services/api/.env` (local, gitignored).

> **Seguridad:** Nunca commitear contraseñas, tokens ni claves en el repositorio. Si algún secreto estuvo en git o en docs versionadas, **rotarlo de inmediato** en Coolify y en el proveedor (Mercado Pago, Google, Meta, etc.).

> ⚠️ Las variables `NEXT_PUBLIC_*` se hornean en el build. Si las cambias debes hacer **Redeploy** (no solo Restart).
>
> ⚠️ **Patrón API en frontends (producción):** `NEXT_PUBLIC_API_URL` vacío + `API_INTERNAL_URL=https://api.simpleplataforma.app`. El navegador llama `/api/*` same-origin (rewrite → API) y la cookie de sesión queda en el dominio de la app. **Redeploy** tras cambiar cualquier `NEXT_PUBLIC_*`.

---

## 1. API (`api.simpleplataforma.app`)

### Setup del servicio

- **Build Pack**: `Dockerfile`
- **Dockerfile Location**: `services/api/Dockerfile`
- **Port / Exposed Port**: `4000`
- **Healthcheck recomendado**: `/health`

Acceso Coolify (solo en vault / variables de entorno del operador, no en git):

- `COOLIFY_URL` — URL del panel; preferir HTTPS.
- `COOLIFY_EMAIL` — usuario del panel
- `COOLIFY_PASSWORD` — contraseña (set in vault)
- `COOLIFY_API_TOKEN` — token de API (set in vault)

### Despliegue automatizado (Cursor / CLI)

1. Copiar `.env.deploy.example` → `.env.deploy` y configurar `COOLIFY_URL` + `COOLIFY_API_TOKEN` (archivo gitignored). HTTPS es el valor predeterminado; para autorizar el panel HTTP público en esta máquina, agregar `COOLIFY_ALLOW_INSECURE_HTTP=true`.
2. Tras `git push` a `main`: `pnpm run coolify:deploy` (todos los `simple*`) o `pnpm run coolify:deploy -- --app simple-api`.
3. Auditar variables: `pnpm run coolify:env-audit` · corregir automáticamente: `pnpm run coolify:env-fix`.
4. Regla Cursor: `.cursor/rules/coolify-deploy.mdc` (`alwaysApply`) para que el agente despliegue sin pedir credenciales de nuevo.

Opcional en Windows (variables de usuario persistentes):

```powershell
[System.Environment]::SetEnvironmentVariable('COOLIFY_URL', 'https://<dominio-coolify>', 'User')
[System.Environment]::SetEnvironmentVariable('COOLIFY_API_TOKEN', '<token>', 'User')
```

Si Coolify solo escucha por HTTP, se puede acceder mediante un túnel SSH local. Usa una llave dedicada en `authorized_keys`, limitada al forward de Coolify y sin shell:

```text
restrict,port-forwarding,permitopen="127.0.0.1:8000",permitopen="127.0.0.1:6001",permitopen="127.0.0.1:6002",command="/bin/false" ssh-ed25519 <llave-publica>
```

El túnel SSH reenvía el panel, las actualizaciones en tiempo real y el Web Terminal únicamente por loopback. El repositorio incluye `scripts/coolify-tunnel.ps1`; con el túnel activo, `.env.deploy` usa `COOLIFY_URL=http://127.0.0.1:18000`. Ejecuta:

```powershell
.\scripts\coolify-tunnel.ps1 -SshUser <usuario> -SshPort 22
```

```env
PORT=4000
API_HOST=0.0.0.0
API_BASE_URL=https://api.simpleplataforma.app

DATABASE_URL=                        # ver .env local → DATABASE_URL

CORS_ORIGINS=https://simpleautos.app,https://www.simpleautos.app,https://simplepropiedades.app,https://www.simplepropiedades.app,https://simpleplataforma.app,https://www.simpleplataforma.app,https://simpleagenda.app,https://www.simpleagenda.app,https://simpleserenatas.app,https://www.simpleserenatas.app,https://simplefans.app,https://www.simplefans.app,https://admin.simpleplataforma.app

SESSION_SECRET=                      # ver .env local → SESSION_SECRET
AUTH_COOKIE_SAMESITE=none

GOOGLE_CLIENT_ID=                    # ver .env local → GOOGLE_CLIENT_ID
GOOGLE_CLIENT_SECRET=                # ver .env local → GOOGLE_CLIENT_SECRET
# ⚠️ NO definir GOOGLE_REDIRECT_URI en producción: cada app usa {origin}/auth/google/callback
# Registrar en Google Cloud Console → Authorized redirect URIs (una por app):
#   https://simpleautos.app/auth/google/callback
#   https://simplepropiedades.app/auth/google/callback
#   https://simpleserenatas.app/auth/google/callback
#   https://simpleagenda.app/auth/google/callback
#   https://simpletickets.app/auth/google/callback
#   https://admin.simpleplataforma.app/auth/google/callback
#   https://simpleplataforma.app/auth/google/callback

# Google Calendar OAuth de SimpleAgenda (callback API, distinto del acceso con Google):
#   https://api.simpleplataforma.app/api/agenda/google-calendar/callback

# Storage: variables descritas en services/api/.env.example. Producción: cloudflare-r2.
STORAGE_PROVIDER=cloudflare-r2
CLOUDFLARE_R2_ACCOUNT_ID=            # ver .env local → CLOUDFLARE_R2_ACCOUNT_ID
CLOUDFLARE_R2_ACCESS_KEY_ID=         # ver .env local → CLOUDFLARE_R2_ACCESS_KEY_ID
CLOUDFLARE_R2_SECRET_ACCESS_KEY=     # ver .env local → CLOUDFLARE_R2_SECRET_ACCESS_KEY
CLOUDFLARE_R2_BUCKET_NAME=simple-media
CLOUDFLARE_R2_PUBLIC_URL=            # ver .env local → CLOUDFLARE_R2_PUBLIC_URL
CLOUDFLARE_R2_PRIVATE_BUCKET_NAME=simple-private-media  # bucket privado, sin dominio público; adjuntos y documentos
CLOUDFLARE_R2_PRIVATE_ACCESS_KEY_ID=   # token R2 acotado a simple-private-media
CLOUDFLARE_R2_PRIVATE_SECRET_ACCESS_KEY=
# CLOUDFLARE_WORKER_URL=             # opcional — overlays Instagram
# No usar Backblaze: si quedan BACKBLAZE_* / B2_* en Coolify, eliminarlas (`pnpm coolify:env-fix`).

# Adjuntos privados: crea el bucket sin dominio público y configura un token R2 de lectura/escritura limitado a ese bucket.
# El par CLOUDFLARE_R2_PRIVATE_* separado evita reutilizar el token público con alcance exclusivo a simple-media.
# Para adjuntos existentes, confirma el alcance de producción y ejecuta un dry-run antes de copiar o actualizar referencias:
# Ejecuta un dry-run y revisa el conteo antes de aplicar la copia/actualización:
# pnpm --filter @simple/api run db:migrate:private-media
# pnpm --filter @simple/api run db:migrate:private-media -- --apply

GOOGLE_MAPS_API_KEY=                 # ver .env local → GOOGLE_MAPS_API_KEY

SMTP_HOST=smtp-relay.brevo.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=                           # ver .env local → SMTP_USER
SMTP_PASSWORD=                       # ver .env local → SMTP_PASSWORD
SMTP_FROM=Simple <noreply@simpleplataforma.app>

MERCADO_PAGO_ACCESS_TOKEN=           # ver .env local → MERCADO_PAGO_ACCESS_TOKEN
MERCADO_PAGO_WEBHOOK_SECRET=         # ⚠️ OBLIGATORIO en prod — Mercado Pago → Tu integración → Webhooks → firma secreta
MERCADO_PAGO_PUBLIC_ORIGIN_AUTOS=https://simpleautos.app
MERCADO_PAGO_PUBLIC_ORIGIN_PROPIEDADES=https://simplepropiedades.app
MERCADO_PAGO_PUBLIC_ORIGIN_SERENATAS=https://simpleserenatas.app
MERCADO_PAGO_PUBLIC_ORIGIN_AGENDA=https://simpleagenda.app
# Simple Agenda: cobro activo (trial 30d → Pro). Solo poner true para gratis de lanzamiento.
# AGENDA_LAUNCH_MODE=false
# En apps/simpleagenda (build): NEXT_PUBLIC_AGENDA_LAUNCH_MODE no hace falta si no hay launch.
SERENATAS_APP_URL=https://simpleserenatas.app
# Google Calendar OAuth redirect (registrar en GCP → OAuth client):
# https://simpleserenatas.app/api/serenatas/google-calendar/callback
# SimpleAgenda utiliza el callback de la API:
# https://api.simpleplataforma.app/api/agenda/google-calendar/callback

MP_AGENDA_APP_ID=                    # ver .env local → MP_AGENDA_APP_ID
MP_AGENDA_APP_SECRET=                # ver .env local → MP_AGENDA_APP_SECRET
AGENDA_APP_URL=https://simpleagenda.app
# OAuth del flujo actual de integraciones. Para una app separada, definir ID y secreto juntos.
# Si ambos quedan vacíos, se usa el par MP_AGENDA_* legado; no definir un override parcial.
MP_OPERATOR_APP_ID=
MP_OPERATOR_APP_SECRET=
MP_OPERATOR_REDIRECT_URI=https://api.simpleplataforma.app/api/integrations/mercadopago/callback
# Mantener registrada también la ruta antigua mientras existan conexiones que la usen:
# https://api.simpleplataforma.app/api/agenda/mercadopago/callback

INSTAGRAM_APP_ID=1220805133562499
INSTAGRAM_APP_SECRET=                # ver .env local → INSTAGRAM_APP_SECRET
INSTAGRAM_REDIRECT_URI=https://api.simpleplataforma.app/api/integrations/instagram/callback

# TikTok Content Posting API (OAuth + video.publish)
TIKTOK_CLIENT_KEY=                   # ver .env local → TIKTOK_CLIENT_KEY
TIKTOK_CLIENT_SECRET=                # ver .env local → TIKTOK_CLIENT_SECRET
TIKTOK_REDIRECT_URI=https://api.simpleplataforma.app/api/integrations/tiktok/callback
# Registrar redirect en TikTok Developer Portal con scopes: user.info.basic, video.publish

# YouTube Shorts (reutiliza GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET)
# 1) Google Cloud Console → APIs & Services → Enable "YouTube Data API v3"
# 2) OAuth client (Web) → Authorized redirect URIs (agregar además de login Google):
#    https://api.simpleplataforma.app/api/integrations/youtube/callback
# 3) OAuth consent screen → agregar scopes youtube.upload y youtube.readonly
#    Si la app está en "Testing", agregar usuarios de prueba que conectarán YouTube.
# 4) API_BASE_URL debe ser https://api.simpleplataforma.app (define el redirect OAuth).

ENABLE_ADMIN_BOOTSTRAP=false

# SimpleFans (ver sección 10)
FANS_APP_URL=https://simplefans.app
# Contenido de creadores en el bucket privado de R2 (usa CLOUDFLARE_R2_PRIVATE_* de arriba).
# Sin R2, el contenido queda en el disco del contenedor y se pierde en cada redeploy.
# FANS_MEDIA_STORAGE=r2
# FANS_R2_BUCKET_NAME=              # opcional: bucket propio; si no, usa el privado general (carpeta fans-vault/)
# FANS_MEDIA_SECRET=                # opcional: firma de enlaces de contenido; si falta usa SESSION_SECRET
# FANS_PLATFORM_MP_CURRENCY=CLP     # moneda en que Mercado Pago cobra los planes de creadores
# FANS_PLATFORM_BANK_TRANSFER=      # opcional: JSON con la cuenta de Artestudio para cobrar planes por transferencia
# FANS_TREASURY_USDC_ADDRESS=       # opcional: billetera de la plataforma para cobrar planes en USDC
# FANS_TREASURY_USDC_NETWORK=base
# FANS_TURN_URL= / FANS_TURN_USERNAME= / FANS_TURN_CREDENTIAL=   # opcional: servidor TURN para transmisiones en vivo
```

---

## 2. SimpleAutos (`simpleautos.app`)

### Setup del servicio

- **Build Pack**: `Dockerfile`
- **Dockerfile Location**: `apps/simpleautos/Dockerfile`
- **Port / Exposed Port**: `3000`
- **Healthcheck recomendado**: `/`
- **Importante**: si cambias `NEXT_PUBLIC_API_URL` o `NEXT_PUBLIC_APP_URL`, debes hacer `Redeploy`, no `Restart`

```env
# Same-origin en el browser (cookies de sesión). Rewrite server-side → API.
NEXT_PUBLIC_API_URL=
API_INTERNAL_URL=https://api.simpleplataforma.app
NEXT_PUBLIC_APP_URL=https://simpleautos.app
GOOGLE_AI_API_KEY=                   # ver .env local de simpleautos → GOOGLE_AI_API_KEY
# Maps / Places: preferir clave en simple-api (GOOGLE_MAPS_BROWSER_KEY o GOOGLE_MAPS_API_KEY)
# expuesta vía GET /api/public/maps-browser-key. En Google Cloud Console → HTTP referrers:
#   https://simpleautos.app/*
#   https://www.simpleautos.app/*
#   https://simplepropiedades.app/*
#   https://www.simplepropiedades.app/*
#   https://simpleresto.app/*
#   https://www.simpleresto.app/*
#   http://localhost:3002/*
#   http://localhost:3003/*
#   http://localhost:3007/*
# APIs: Maps JavaScript API + Places API (New). Redeploy si usás NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY.
```

---

## 3. SimplePropiedades (`simplepropiedades.app`)

### Setup del servicio

- **Build Pack**: `Dockerfile`
- **Dockerfile Location**: `apps/simplepropiedades/Dockerfile`
- **Port / Exposed Port**: `3000`
- **Healthcheck recomendado**: `/`
- **Importante**: si cambias `NEXT_PUBLIC_API_URL` o `NEXT_PUBLIC_APP_URL`, debes hacer `Redeploy`, no `Restart`

```env
NEXT_PUBLIC_API_URL=
API_INTERNAL_URL=https://api.simpleplataforma.app
NEXT_PUBLIC_APP_URL=https://simplepropiedades.app
# Maps: misma clave browser que Autos. En GCP incluir referrers:
#   https://simplepropiedades.app/*
#   https://www.simplepropiedades.app/*
```

---

## 4. SimpleAdmin (`admin.simpleplataforma.app`)

```env
NEXT_PUBLIC_API_URL=
API_INTERNAL_URL=https://api.simpleplataforma.app
NEXT_PUBLIC_APP_URL=https://admin.simpleplataforma.app
```

---

## 5. SimpleAgenda (`simpleagenda.app`)

```env
NEXT_PUBLIC_API_URL=
API_INTERNAL_URL=https://api.simpleplataforma.app
NEXT_PUBLIC_APP_URL=https://simpleagenda.app
```

---

## 6. SimplePlataforma (`simpleplataforma.app`)

- **Build Pack**: `Dockerfile`
- **Dockerfile Location**: `apps/simpleplataforma/Dockerfile`
- **Port / Exposed Port**: `3000`
- **Healthcheck recomendado**: `/`

Páginas legales (Google OAuth / consola de desarrollador):

- Política de privacidad: `https://simpleplataforma.app/privacidad`
- Términos y condiciones: `https://simpleplataforma.app/terminos`

```env
NEXT_PUBLIC_API_URL=
API_INTERNAL_URL=https://api.simpleplataforma.app
NEXT_PUBLIC_APP_URL=https://simpleplataforma.app   # ⚠️ requerido — links absolutos y OAuth
```

---

## 7. SimpleSerenatas (`simpleserenatas.app`)

### Setup del servicio

- **Build Pack**: `Dockerfile`
- **Dockerfile Location**: `apps/simpleserenatas/Dockerfile`
- **Port / Exposed Port**: `3000` (interno; el dominio público puede ser otro)
- **Healthcheck recomendado**: `/`
- **Importante**: redeploy completo si cambias `NEXT_PUBLIC_*`

```env
# Vacío en cliente: el navegador usa /api (rewrite → API). Evita cookies cross-site bloqueadas.
NEXT_PUBLIC_API_URL=
API_INTERNAL_URL=https://api.simpleplataforma.app
NEXT_PUBLIC_APP_URL=https://simpleserenatas.app

# Google Places (libro de direcciones). Opción A: en build de esta app:
NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY=   # referrer: simpleserenatas.app, APIs: Places + Maps JS
# Opción B (recomendada): solo en simple-api → GOOGLE_MAPS_BROWSER_KEY o GOOGLE_MAPS_API_KEY;
# la app la obtiene en runtime vía GET /api/public/maps-browser-key (mismo origen).

# Google Calendar: ver bloque simple-api (SERENATAS_APP_URL + redirect URI en GCP).

# Meta Pixel (campañas Instagram / Ads Manager). Requiere redeploy al cambiar.
# ID en Meta Business Suite → Eventos → Orígenes de datos → Píxeles.
NEXT_PUBLIC_META_PIXEL_ID=
```

Desarrollo local: `http://localhost:3005` (incluido en `CORS_ORIGINS` de `services/api/.env.example`).

---

## 8. SimpleTickets (`simpletickets.app`)

> **Atención:** `simpletickets.app` pertenece a un tercero. No lo agregues a `CORS_ORIGINS`, Google ni Mercado Pago; reemplázalo por el dominio propio cuando exista.

### Setup del servicio

- **Build Pack**: `Dockerfile`
- **Dockerfile Location**: `apps/simpletickets/Dockerfile`
- **Port / Exposed Port**: `3000`
- **Healthcheck recomendado**: `/`
- **Importante**: redeploy completo si cambias `NEXT_PUBLIC_*`

```env
NEXT_PUBLIC_API_URL=
API_INTERNAL_URL=https://api.simpleplataforma.app
NEXT_PUBLIC_APP_URL=https://simpletickets.app
```

En `simple-api`:

```env
TICKETS_APP_URL=https://simpletickets.app
MERCADO_PAGO_PUBLIC_ORIGIN_TICKETS=https://simpletickets.app
TICKETS_QR_SECRET=                  # secreto aleatorio estable y respaldado
```

En la aplicación OAuth que usa el flujo nuevo (`MP_OPERATOR_APP_ID` / `MP_OPERATOR_APP_SECRET`, o `MP_AGENDA_*` si ambos overrides están vacíos), registra la URL nueva exactamente como aparece en el bloque compartido de la API. Configura `MP_OPERATOR_APP_ID` y `MP_OPERATOR_APP_SECRET` como un par: si se define uno, el código no completa el otro desde la app heredada. SimpleAgenda inicia el flujo nuevo en
`/api/integrations/mercadopago/callback`; el callback anterior
`https://api.simpleplataforma.app/api/agenda/mercadopago/callback` permanece activo para conexiones iniciadas desde el flujo antiguo.
Si ambos flujos usan la misma aplicación OAuth, agrega la URL nueva sin reemplazar ni quitar la anterior. Si usan aplicaciones distintas, conserva la URL antigua en la aplicación heredada. Así no se afectan conexiones en curso ni clientes que todavía usan esa ruta.
`MP_OPERATOR_REDIRECT_URI` en la configuración compartida de la API es opcional si `API_BASE_URL` ya genera la URL registrada; cuando se define, Simple utiliza exactamente el mismo valor al iniciar autorización y al intercambiar el código por tokens.

Verifica el Client ID en la misma aplicación de Mercado Pago donde está guardada esa URL. Solo reutiliza el par existente si coincide. Cuando el panel usa el proxy del mismo dominio, el retorno en la API vuelve a `/api/integrations/mercadopago/complete` en el dominio del panel. Allí se comprueban la sesión y la membresía del espacio original antes de guardar la conexión.

Desarrollo local: `http://localhost:3006`.

### Validación pagada

Antes del primer evento real, seguir el checklist en
[`docs/SIMPLETICKETS_PAID_VALIDATION.md`](./SIMPLETICKETS_PAID_VALIDATION.md).

Resumen mínimo en `simple-api`:

1. Generar y respaldar `TICKETS_QR_SECRET` (≥ 32 caracteres). No rotarlo a la ligera: invalida QR ya emitidos.
2. Confirmar OAuth operator (`MP_OPERATOR_APP_ID` / `MP_OPERATOR_APP_SECRET`) y el callback
   `https://api.simpleplataforma.app/api/integrations/mercadopago/callback`.
3. En el panel de SimpleTickets, verificar que no aparezcan blockers de runtime y que Mercado Pago figure conectado.
4. Ejecutar compra sandbox → webhook → emisión → escaneo → reembolso/cancelación.

---

## 9. SimpleResto (`simpleresto.app`)

**Registro diferido (18 de noviembre de 2026):** la búsqueda de SAV mostró `simpleresto.app` disponible por US$4,99 el primer año y US$14,76 por año de renovación ([página .app de SAV](https://sav.com/domains/app)). RDAP de Google Registry devuelve 404 y no hay NS, SOA ni A. La sesión autenticada de SAV mostró el dominio, pero “Add to Cart” falló con un error genérico en tres intentos y el carrito permaneció vacío. No se compró ni se aceptaron términos. El dueño decidió no comprarlo ahora y cerré la búsqueda. No registrar ni configurar DNS/HTTPS hasta que vuelva a decidirlo.

### Setup del servicio

- **Build Pack**: `Dockerfile`
- **Dockerfile Location**: `apps/simpleresto/Dockerfile`
- **Port / Exposed Port**: `3000`
- **Healthcheck recomendado**: `/`
- **Importante**: redeploy completo si cambias `NEXT_PUBLIC_*`

```env
NEXT_PUBLIC_API_URL=
API_INTERNAL_URL=https://api.simpleplataforma.app
NEXT_PUBLIC_APP_URL=https://simpleresto.app
```

En `simple-api`:

```env
RESTO_APP_URL=https://simpleresto.app
GOOGLE_AI_API_KEY=                   # secreto de servidor para funciones Gemini; mantenerlo fuera de NEXT_PUBLIC_*
```

Google OAuth redirect a registrar:

`https://simpleresto.app/auth/google/callback`

Desarrollo local: `http://localhost:3007`.

### Smoke mínimo

1. `https://simpleresto.app/` responde 200.
2. `https://api.simpleplataforma.app/api/resto/v1/health` responde 200 (`phase` T0–T12).
3. Login Google → panel → Location bootstrap.
4. Publicar producto en Carta → abrir `/m/{slug}` sin sesión.
5. QR en Ajustes apunta a `https://simpleresto.app/m/{slug}` (no localhost).

---

## 10. SimpleFans (`simplefans.app`)

Dominio comprado el 7 de diciembre de 2026. La API de SimpleFans ya vive en `simple-api`; esta sección crea la app web.

### Setup del servicio

- **Build Pack**: `Dockerfile`
- **Dockerfile Location**: `apps/simplefans/Dockerfile`
- **Port / Exposed Port**: `3000`
- **Domains**: `https://simplefans.app,https://www.simplefans.app`
- **Healthcheck recomendado**: `/robots.txt`
- **Importante**: redeploy completo si cambias `NEXT_PUBLIC_*`

```env
NEXT_PUBLIC_API_URL=
API_INTERNAL_URL=https://api.simpleplataforma.app
NEXT_PUBLIC_APP_URL=https://simplefans.app
```

En `simple-api`: `FANS_APP_URL=https://simplefans.app`, `simplefans.app` y `www.simplefans.app` en `CORS_ORIGINS` (ya están en la lista por defecto de `services/api/src/lib/cors.ts`) y el bucket privado de R2 configurado (ver bloque de la API).

### DNS

Registros en el proveedor del dominio, apuntando al servidor de Coolify (misma IP que los demás dominios `.app`):

| Tipo | Nombre | Valor |
|------|--------|-------|
| `A` | `@` | IP del servidor Coolify |
| `A` | `www` | IP del servidor Coolify |

Coolify emite el certificado HTTPS cuando el DNS ya resuelve. Los `.app` exigen HTTPS (HSTS precargado): la app no abre por `http://`.

### Google (inicio de sesión)

En GCP → proyecto `simple-plataforma` → cliente OAuth web, agregar:

- **Orígenes JavaScript autorizados**: `https://simplefans.app`
- **URI de redireccionamiento autorizados**: `https://simplefans.app/auth/google/callback`

### Smoke mínimo

1. `https://simplefans.app/`, `/robots.txt` y `/sitemap.xml` responden 200.
2. `/terminos`, `/privacidad`, `/contenido` y `/denuncias` cargan.
3. Crear cuenta con correo y con Google; el correo de confirmación enlaza a `https://simplefans.app`.
4. Subir una foto en el Estudio y verla en el perfil; en el registro de `simple-api` aparece `[SimpleFans] Contenido guardado en R2`.
5. Al compartir `https://simplefans.app` en un chat se ve la imagen de vista previa.

---

## Diferencias clave local vs producción

| Variable | Local | Producción |
|---|---|---|
| `API_BASE_URL` | `http://localhost:4000` | `https://api.simpleplataforma.app` |
| `AUTH_COOKIE_SAMESITE` | `lax` | `none` |
| `MERCADO_PAGO_PUBLIC_ORIGIN_AUTOS` | `http://localhost:3002` | `https://simpleautos.app` |
| `MERCADO_PAGO_PUBLIC_ORIGIN_PROPIEDADES` | `http://localhost:3003` | `https://simplepropiedades.app` |
| `MERCADO_PAGO_PUBLIC_ORIGIN_AGENDA` | `http://localhost:3004` | `https://simpleagenda.app` |
| `AGENDA_APP_URL` | `http://localhost:3004` | `https://simpleagenda.app` |
| `AGENDA_LAUNCH_MODE` | (omitir / false) | omitir — Agenda cobra trial→Pro; solo `true` para gratis lanzamiento |
| `MERCADO_PAGO_PUBLIC_ORIGIN_SERENATAS` | `http://localhost:3005` | `https://simpleserenatas.app` |
| `TICKETS_APP_URL` | `http://localhost:3006` | `https://simpletickets.app` |
| `MERCADO_PAGO_PUBLIC_ORIGIN_TICKETS` | `http://localhost:3006` | `https://simpletickets.app` |
| `TICKETS_QR_SECRET` | opcional (cae a `SESSION_SECRET`) | obligatorio si `TICKETS_APP_URL` está seteado |
| `RESTO_APP_URL` | `http://localhost:3007` | `https://simpleresto.app` |
| `ENABLE_ADMIN_BOOTSTRAP` | `true` | `false` |

---

## Troubleshooting comunes

### Cambios en código no se reflejan después de redeploy (Cache de Docker)

Si haces cambios en el código (como el tamaño del logo 80x80 o posición top-left en templates Premium) y no se ven reflejados en producción después de un redeploy normal, el problema es el **caché de capas de Docker**.

**Solución en Coolify:**

1. Ve a tu servicio (ej: `api`)
2. Settings → Build
3. Busca opción **"No Cache"** o **"Disable Build Cache"** y actívala
4. Guarda y haz **Redeploy**
5. Después del deploy exitoso, puedes desactivar "No Cache" para futuros builds más rápidos

**Alternativa - Forzar rebuild sin caché via CLI:**
```bash
# Conectarse al servidor de Coolify (usar IP/host del vault, no commitear)
ssh root@<COOLIFY_SERVER_IP>

# Listar builds
docker builder ls

# Limpiar caché de build
docker builder prune -f

# O forzar rebuild sin caché del servicio específico
docker compose -f /data/coolify/services/<service-id>/docker-compose.yml build --no-cache
```

### Instagram: Logo pequeño o posición incorrecta en publicaciones

Si la vista previa del template se ve bien pero al publicar en Instagram el logo aparece:
- Más pequeño (ej: 48px en vez de 80px)
- En posición incorrecta (ej: centrado en vez de top-left para Premium)

**Causa raíz**: El servicio API en producción está usando código antiguo debido al caché de Docker.

**Pasos para verificar y solucionar:**

1. **Verificar que el commit está en main:**
   ```bash
   git log --oneline -3
   # Debería mostrar el commit con los cambios del logo
   ```

2. **Verificar que el build local tiene los cambios:**
   ```bash
   cd services/api
   pnpm run build
   grep "width: 80, height: 80" dist/index.js
   # Debe mostrar la línea con el logo 80x80
   ```

3. **Forzar redeploy SIN caché en Coolify** (ver sección anterior)

4. **Verificar en producción** haciendo una nueva publicación de prueba

---

## Auditoría de variables (operaciones)

Acciones manuales en Coolify → **Settings → Environment Variables** de cada servicio.

| Servicio | Variable | Valor esperado en producción |
|----------|----------|------------------------------|
| **simple-api** | `MERCADO_PAGO_WEBHOOK_SECRET` | **Agregar** si falta (firma webhooks MP). |
| **simple-api** | `GOOGLE_REDIRECT_URI` | **No definir** (multi-app usa `{origin}/auth/google/callback`). |
| **simple-api** | `AUTH_COOKIE_SAMESITE` | `none` |
| **simple-api** | `BACKBLAZE_S3_*`, `BACKBLAZE_*` | **Eliminar** — storage activo es `CLOUDFLARE_R2_*`. |
| **simpleautos** | `NEXT_PUBLIC_API_URL` | Vacío (`""`) |
| **simpleautos** | `API_INTERNAL_URL` | `https://api.simpleplataforma.app` |
| **simplepropiedades** | `NEXT_PUBLIC_API_URL` | Vacío (`""`) |
| **simplepropiedades** | `API_INTERNAL_URL` | `https://api.simpleplataforma.app` |
| **simpleserenatas** | `NEXT_PUBLIC_API_URL` | Vacío (`""`) |
| **simpleserenatas** | `API_INTERNAL_URL` | `https://api.simpleplataforma.app` |
| **simpleagenda** | `NEXT_PUBLIC_API_URL` | Vacío (`""`) |
| **simpleagenda** | `API_INTERNAL_URL` | `https://api.simpleplataforma.app` |
| **simpletickets** | `NEXT_PUBLIC_API_URL` | Vacío (`""`) |
| **simpletickets** | `API_INTERNAL_URL` | `https://api.simpleplataforma.app` |
| **simple-api** | `TICKETS_APP_URL` | `https://simpletickets.app` |
| **simpleadmin** | `NEXT_PUBLIC_API_URL` | Vacío (`""`) |
| **simpleadmin** | `API_INTERNAL_URL` | `https://api.simpleplataforma.app` |
| **simpleplataforma** | `NEXT_PUBLIC_API_URL` | Vacío (`""`) |
| **simpleplataforma** | `NEXT_PUBLIC_APP_URL` | `https://simpleplataforma.app` |
| **simpleplataforma** | `API_INTERNAL_URL` | `https://api.simpleplataforma.app` |
| **simplefans** | `NEXT_PUBLIC_API_URL` | Vacío (`""`) |
| **simplefans** | `API_INTERNAL_URL` | `https://api.simpleplataforma.app` |
| **simplefans** | `NEXT_PUBLIC_APP_URL` | `https://simplefans.app` |
| **simple-api** | `FANS_APP_URL` | `https://simplefans.app` |

Tras cambiar `NEXT_PUBLIC_*` o `API_INTERNAL_URL` en cualquier frontend: **Redeploy** (no Restart).

SimpleResto no aparece en las variables activas mientras su dominio siga diferido. Si el dueño decide registrarlo, seguir la sección 9 y agregar sus orígenes solo después de verificar el dominio.

**Credenciales expuestas en chat o logs:** rotar de inmediato en Coolify y en el proveedor (Google OAuth, Mercado Pago, SMTP, `COOLIFY_API_TOKEN`, contraseñas de cuenta). Guardar solo en vault / Secrets del Cloud Agent — nunca en git.

**Healthchecks en Coolify** (opcional pero recomendado; sin ellos el estado muestra `running:unknown` aunque HTTP responda 200):

| Servicio | Path | Puerto |
|----------|------|--------|
| simple-api | `/health` | 4000 |
| Frontends `simple*` | `/` | 3000 |

**Nota:** Coolify puede mostrar cada variable duplicada (build + runtime). Es normal.

---

## Checklist post-configuración

- [ ] `simple-api`: `MERCADO_PAGO_WEBHOOK_SECRET` configurado
- [ ] `simple-api`: sin variables `BACKBLAZE_*` legadas
- [ ] Todos los frontends: `NEXT_PUBLIC_API_URL` vacío + `API_INTERNAL_URL=https://api.simpleplataforma.app`
- [ ] `simple-api`: `GOOGLE_REDIRECT_URI` **sin definir** en producción
- [ ] Google Cloud: redirect URIs `{app}/auth/google/callback` registrados por cada dominio
- [ ] Healthchecks configurados en Coolify (opcional)
- [ ] API: redeploy después de agregar/cambiar variables
- [ ] Cada app frontend: redeploy completo (no restart) si cambias `NEXT_PUBLIC_*`
- [ ] Confirmar que cada servicio apunta a su Dockerfile correcto
- [ ] Confirmar que `simpleautos` y `simplepropiedades` usan puerto interno `3000`
- [ ] Confirmar que el API usa puerto interno `4000`
- [ ] Verificar `https://api.simpleplataforma.app/health` responde 200
- [ ] Verificar `https://simpleautos.app/` responde 200
- [ ] Verificar `https://simplepropiedades.app/` responde 200
- [ ] Verificar `https://simpleserenatas.app/` responde 200
- [ ] Verificar `https://simpletickets.app/` responde 200
- [ ] Verificar `https://simpleresto.app/` responde 200
- [ ] `simple-api`: `RESTO_APP_URL=https://simpleresto.app`
- [ ] Verificar `https://api.simpleplataforma.app/api/resto/v1/health` responde 200
- [ ] Confirmar que `simpleserenatas` usa Dockerfile multi-stage y puerto interno `3000`
- [ ] Verificar login con Google en cada app
- [ ] Verificar subida de imágenes (variables `CLOUDFLARE_R2_*` de `services/api/.env.example`)
- [ ] Verificar flujo OAuth de Instagram en panel de un usuario Pro

---

## Rate limiting en proxy (recomendado)

El rate limit de auth en la API (`authRateLimitBuckets` en memoria) **no se comparte entre réplicas**. En producción conviene limitar en el reverse proxy (Traefik o nginx) las rutas sensibles.

### Traefik (middleware `rateLimit`)

```yaml
# docker-compose / labels del servicio API
labels:
  - traefik.http.middlewares.api-auth-ratelimit.ratelimit.average=20
  - traefik.http.middlewares.api-auth-ratelimit.ratelimit.burst=40
  - traefik.http.routers.api.middlewares=api-auth-ratelimit
  # Router adicional o regla PathPrefix para auth:
  - traefik.http.routers.api-auth.rule=Host(`api.simpleplataforma.app`) && PathPrefix(`/api/auth`)
  - traefik.http.routers.api-auth.middlewares=api-auth-ratelimit
```

Ajustar `average` / `burst` según tráfico legítimo (login, registro, reset password).

### nginx (`limit_req`)

```nginx
limit_req_zone $binary_remote_addr zone=auth_api:10m rate=30r/m;

server {
    location /api/auth/ {
        limit_req zone=auth_api burst=20 nodelay;
        proxy_pass http://api_upstream;
    }
}
```

Documentación de referencia; **no** está aplicado automáticamente en este repo — configurar en Coolify/proxy según el stack real.

---

## Notas sobre Caché de Docker en Producción

El Dockerfile de la API (`services/api/Dockerfile`) copia el código fuente y hace build en la imagen:

```dockerfile
COPY services ./services
COPY packages ./packages
COPY apps ./apps
RUN pnpm run build --workspace=@simple/api
```

**Problema**: Docker cachea estas capas. Si solo cambias código fuente sin modificar el Dockerfile, Docker puede reutilizar la capa cacheada con el código antiguo.

**Solución definitiva**: Cuando haces cambios de código que deben reflejarse inmediatamente (como ajustes visuales de Instagram), siempre fuerza el redeploy **sin caché** o usa:

```bash
# Invalidar caché completo del builder
docker system prune -a --volumes
```

⚠️ **Nota**: `docker system prune` borra TODAS las imágenes y contenedores no usados. Úsalo con precaución.
