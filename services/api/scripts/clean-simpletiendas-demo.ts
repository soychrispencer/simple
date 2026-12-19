#!/usr/bin/env tsx
/**
 * Limpieza segura del catálogo demo de SimpleTiendas antes de salir a producción.
 * Por defecto corre en modo `--dry-run` (solo muestra qué se borraría).
 * Para ejecutar la eliminación real: `pnpm --filter=@simple/api run db:clean:tiendas-demo -- --confirm`
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { inArray } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { accounts, tiendaStores, users } from '../src/db/schema.js';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const apiRoot = path.resolve(scriptDir, '..');

for (const candidate of [path.join(apiRoot, '.env'), path.join(apiRoot, '.env.local')]) {
    if (!existsSync(candidate)) continue;
    for (const line of readFileSync(candidate, 'utf8').split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        const idx = trimmed.indexOf('=');
        if (idx <= 0) continue;
        const key = trimmed.slice(0, idx).trim();
        if (key && !process.env[key]) process.env[key] = trimmed.slice(idx + 1).trim();
    }
}

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
    console.error('DATABASE_URL no está configurada.');
    process.exit(1);
}

const DEMO_EMAILS = [
    'demo.tienda@simpletiendas.cl',
    'demo.tech@simpletiendas.cl',
    'demo.outdoor@simpletiendas.cl',
    'demo.belleza@simpletiendas.cl',
    'demo.comprador@simpletiendas.cl',
    'matias.fuentes@simpletiendas.cl',
];

const DEMO_STORE_SLUGS = [
    'andes-cafe-hogar',
    'norte-tech-chile',
    'cumbre-outdoor-chile',
    'aura-belleza-chile',
];

async function main() {
    const confirm = process.argv.includes('--confirm');
    const client = postgres(DATABASE_URL!, { max: 1 });
    const db = drizzle(client);

    try {
        const demoUsers = await db
            .select({ id: users.id, email: users.email })
            .from(users)
            .where(inArray(users.email, DEMO_EMAILS));
        const demoStores = await db
            .select({ id: tiendaStores.id, slug: tiendaStores.slug, accountId: tiendaStores.accountId })
            .from(tiendaStores)
            .where(inArray(tiendaStores.slug, DEMO_STORE_SLUGS));

        console.log(`[clean-simpletiendas-demo] Modo: ${confirm ? 'ELIMINACIÓN REAL' : 'DRY-RUN (vista previa)'}`);
        console.log(`- Usuarios demo encontrados (${demoUsers.length}):`, demoUsers.map((u) => u.email));
        console.log(`- Tiendas demo encontradas (${demoStores.length}):`, demoStores.map((s) => s.slug));

        if (!confirm) {
            console.log('[clean-simpletiendas-demo] No se borró nada. Agrega -- --confirm para ejecutar la limpieza.');
            return;
        }

        const accountIds = Array.from(new Set(demoStores.map((s) => s.accountId)));
        if (demoStores.length > 0) {
            await db.delete(tiendaStores).where(inArray(tiendaStores.id, demoStores.map((s) => s.id)));
        }
        if (accountIds.length > 0) {
            await db.delete(accounts).where(inArray(accounts.id, accountIds));
        }
        if (demoUsers.length > 0) {
            await db.delete(users).where(inArray(users.id, demoUsers.map((u) => u.id)));
        }

        console.log('[clean-simpletiendas-demo] Limpieza completada.');
    } finally {
        await client.end();
    }
}

main().catch((err) => {
    console.error('[clean-simpletiendas-demo] Error:', err);
    process.exit(1);
});
