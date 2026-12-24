import { logger } from '@simple/logger';
import { pgClient } from '../db/index.js';

/** Primer número de los candados de tareas programadas; el segundo sale del nombre de la tarea. */
const CRON_LOCK_NAMESPACE = 839_200;
/** Cada tarea ocupa una conexión mientras corre: con este tope siempre quedan libres para las visitas. */
const MAX_PARALLEL_JOBS = 3;

const active = new Set<string>();
const waiting: Array<() => void> = [];
let running = 0;

async function takeSlot(): Promise<void> {
    if (running < MAX_PARALLEL_JOBS) {
        running += 1;
        return;
    }
    // Quien termina le cede su lugar directamente, así que aquí no se vuelve a sumar.
    await new Promise<void>((resolve) => { waiting.push(resolve); });
}

function freeSlot(): void {
    const next = waiting.shift();
    if (next) next();
    else running -= 1;
}

async function runWithDatabaseLock(name: string, job: () => Promise<unknown>): Promise<boolean> {
    // El candado pertenece a la sesión de PostgreSQL: se toma y se suelta en la misma conexión.
    const connection = await pgClient.reserve();
    let acquired = false;
    try {
        const [row] = await connection`SELECT pg_try_advisory_lock(${CRON_LOCK_NAMESPACE}::int, hashtext(${name})) AS acquired`;
        acquired = row?.acquired === true;
        if (!acquired) return false;
        await job();
        return true;
    } finally {
        try {
            if (acquired) await connection`SELECT pg_advisory_unlock(${CRON_LOCK_NAMESPACE}::int, hashtext(${name}))`;
        } finally {
            connection.release();
        }
    }
}

/**
 * Ejecuta una tarea programada en una sola réplica a la vez y sin solaparse consigo misma.
 *
 * Cada tarea tiene su propio candado: si compartieran uno, las que parten en el mismo
 * minuto se saltarían entre ellas. Devuelve `false` si ya se estaba ejecutando. Los
 * errores quedan en el registro y no detienen al resto.
 */
export async function runCronJob(name: string, job: () => Promise<unknown>): Promise<boolean> {
    if (active.has(name)) return false;
    active.add(name);
    await takeSlot();
    try {
        return await runWithDatabaseLock(name, job);
    } catch (error) {
        logger.error(`[cron] error en ${name}`, error);
        return true;
    } finally {
        freeSlot();
        active.delete(name);
    }
}
