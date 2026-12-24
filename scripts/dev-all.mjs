#!/usr/bin/env node
/**
 * Levanta la API y las apps juntas.
 *
 *   pnpm run dev:all                       todas, con webpack (menos RAM)
 *   pnpm run dev:all:turbo                 todas, con Turbopack
 *   pnpm run dev:all agenda tickets        solo esas apps y la API
 */
import concurrently from 'concurrently';
import { DEV_APPS } from './dev-apps.mjs';

const args = process.argv.slice(2);
const script = args.includes('--turbo') ? 'dev' : 'dev:webpack';
const wanted = args.filter((arg) => !arg.startsWith('--')).map((arg) => (arg.startsWith('simple') ? arg : `simple${arg}`));

const unknown = wanted.filter((name) => !DEV_APPS.some((app) => app.name === name));
if (unknown.length > 0) {
    console.error(`[dev-all] No existe: ${unknown.join(', ')}. Apps: ${DEV_APPS.map((app) => app.name).join(', ')}.`);
    process.exit(1);
}

const apps = wanted.length > 0 ? DEV_APPS.filter((app) => wanted.includes(app.name)) : DEV_APPS;

const { result } = concurrently([
    ...apps.map((app) => ({
        name: app.name,
        prefixColor: app.color,
        command: `pnpm run wait:api && pnpm --filter=${app.filter} run ${script}`,
    })),
    { name: 'api', prefixColor: 'blue', command: 'pnpm --filter=@simple/api run dev' },
]);

result.catch(() => {
    process.exitCode = 1;
});
