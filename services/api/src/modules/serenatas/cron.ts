import { logger } from '@simple/logger';
import cron from 'node-cron';
import { isProduction } from '../../env.js';
import { runCronJob } from '../../lib/cron-lock.js';
import { runPendingSerenataLifecycle } from './lifecycle.js';

export function registerSerenatasCronJobs() {
    const serenatasEnabled = process.env.SERENATAS_CRON_ENABLED === 'true';

    if (!isProduction && !serenatasEnabled) {
        logger.info('[serenatas] cron jobs desactivados (no es producción y SERENATAS_CRON_ENABLED != true)');
        return;
    }

    if (isProduction && serenatasEnabled) {
        logger.info('[serenatas] SERENATAS_CRON_ENABLED=true en producción — preferir una sola réplica con cron');
    }

    cron.schedule('*/5 * * * *', () => runCronJob('serenatas: solicitudes sin respuesta', runPendingSerenataLifecycle));
    logger.info('[serenatas] tareas programadas registradas');
}
