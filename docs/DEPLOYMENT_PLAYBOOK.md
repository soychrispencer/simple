# Deployment Playbook

Guía unificada para despliegue, migraciones de storage y operación de Instagram/Cloudflare.

## Alcance

Este playbook reemplaza la necesidad de consultar múltiples documentos para una misma operación.
Centraliza los pasos mínimos para:

- Deploy de apps/API.
- Migración histórica a Cloudflare R2 (completada).
- Operación del Worker de overlays para Instagram.

## Flujo recomendado

1. Revisar variables en `services/api/.env.example` y entorno de plataforma.
2. Ejecutar build y verificación:
   - `pnpm run lint`, `pnpm run typecheck` y `pnpm run test`
   - `pnpm run build`
3. Desplegar API y apps según `docs/COOLIFY_DEPLOYMENT.md`.
4. Validar endpoints críticos y health checks.
5. Si hay migración de media, seguir checklists de R2 y worker.

## Storage y migración

- Variables: bloque `CLOUDFLARE_R2_*` de `services/api/.env.example`
- Migración histórica de storage (completada; solo R2).
- Worker edge: `infrastructure/cloudflare/workers/instagram-overlay/README.md`

## Instagram / Cloudflare

- Fuente principal: `infrastructure/cloudflare/workers/instagram-overlay/README.md`
- Configurar bucket, token R2 y despliegue de worker antes de activar rutas en backend.

## Documentos de referencia

- Deploy plataforma: `docs/COOLIFY_DEPLOYMENT.md`
- Variables de entorno: `services/api/.env.example` y `.env*.example` de cada app

## Nota de mantenimiento

Si una guía de deploy/migración cambia, actualiza este playbook y deja el detalle profundo en el documento temático correspondiente.
