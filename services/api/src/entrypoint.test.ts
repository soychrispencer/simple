import { existsSync, globSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';

const API_ROOT = resolve(__dirname, '..');
const read = (path: string) => readFileSync(resolve(API_ROOT, path), 'utf8');

// Nadie importa estos archivos, así que TypeScript no avisa si faltan: sin ellos la API no arranca.
it('existe el código de arranque que usan package.json y entrypoint.sh', () => {
    const { scripts } = JSON.parse(read('package.json')) as { scripts: Record<string, string> };
    const compiled = [scripts.start, read('entrypoint.sh')].flatMap((text) => [...text!.matchAll(/dist\/([\w/-]+)\.js/g)].map((match) => match[1]!));
    expect(compiled).toContain('server');
    for (const entry of compiled) expect(existsSync(resolve(API_ROOT, `src/${entry}.ts`)), entry).toBe(true);
});

it('el arranque registra todas las tareas programadas', () => {
    const server = read('src/server.ts');
    const crons = globSync('src/modules/*/cron.ts', { cwd: API_ROOT }).map((file) => file.replace(/\\/g, '/').split('/').at(-2)!);
    expect(crons.length).toBeGreaterThanOrEqual(5);
    for (const name of crons) expect(server, name).toContain(`./modules/${name}/cron.js`);
});
