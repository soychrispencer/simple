# Scripts

Scripts de mantenimiento y soporte para desarrollo local y deploy.

## Scripts actuales

- `pnpm run build:packages` (raíz) — compila solo los paquetes compartidos que cambiaron; lo ejecutan `dev:*` y `typecheck`
- `setup-env.mjs` — Configurar variables de entorno
- `free-dev-ports.mjs` — Liberar puertos de desarrollo
- `wait-for-api.mjs` — Esperar a que el API esté listo
- `coolify-deploy.mjs` — Deploy a Coolify
- `coolify-tunnel.ps1` — Abrir túnel SSH restringido al panel de Coolify; exige llave instalada y host verificado
- `coolify-env-audit.mjs` — Auditar env vars de Coolify
- `coolify-env-set.mjs` — Configurar env vars en Coolify

## Convenciones

- Scripts idempotentes, sin efectos secundarios entre apps
- Incluir encabezado de uso y variables esperadas
- Scripts obsoletos se eliminan, no se archivan
