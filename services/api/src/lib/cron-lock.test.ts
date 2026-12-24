import { afterEach, describe, expect, it, vi } from 'vitest';
import { runCronJob } from './cron-lock.js';

const locks = new Set<string>();
const release = vi.fn();

vi.mock('@simple/logger', () => ({ logger: { error: vi.fn(), info: vi.fn(), warn: vi.fn() } }));
vi.mock('../db/index.js', () => ({
    pgClient: {
        reserve: async () => Object.assign(
            async (parts: TemplateStringsArray, _namespace: number, name: string) => {
                if (parts.join('').includes('unlock')) {
                    locks.delete(name);
                    return [];
                }
                if (locks.has(name)) return [{ acquired: false }];
                locks.add(name);
                return [{ acquired: true }];
            },
            { release },
        ),
    },
}));

const pause = () => new Promise((resolve) => setTimeout(resolve, 5));

afterEach(() => {
    locks.clear();
    release.mockClear();
});

describe('runCronJob', () => {
    it('ejecuta todas las tareas que parten en el mismo minuto', async () => {
        const done: string[] = [];
        const names = ['24 h', '30 min', 'sin pagar', 'encuestas', 'membresías'];
        const results = await Promise.all(names.map((name) => runCronJob(name, async () => { await pause(); done.push(name); })));
        expect(results).toEqual(names.map(() => true));
        expect(done.sort()).toEqual([...names].sort());
        expect(release).toHaveBeenCalledTimes(names.length);
    });

    it('no usa más de tres conexiones a la vez', async () => {
        let current = 0;
        let highest = 0;
        await Promise.all(Array.from({ length: 8 }, (_, index) => runCronJob(`tarea ${index}`, async () => {
            current += 1;
            highest = Math.max(highest, current);
            await pause();
            current -= 1;
        })));
        expect(highest).toBe(3);
    });

    it('no se solapa consigo misma ni con otra réplica', async () => {
        const job = vi.fn(pause);
        expect(await Promise.all([runCronJob('una', job), runCronJob('una', job)])).toEqual([true, false]);
        locks.add('otra réplica');
        expect(await runCronJob('otra réplica', job)).toBe(false);
        expect(job).toHaveBeenCalledTimes(1);
    });

    it('suelta el turno aunque la tarea falle', async () => {
        await runCronJob('falla', async () => { throw new Error('corte'); });
        expect(locks.size).toBe(0);
        expect(await runCronJob('falla', async () => undefined)).toBe(true);
    });
});
