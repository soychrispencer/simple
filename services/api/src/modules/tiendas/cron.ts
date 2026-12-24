import { logger } from '@simple/logger';
import cron from 'node-cron';
import { isProduction } from '../../env.js';
import { runCronJob } from '../../lib/cron-lock.js';
import { releaseExpiredTiendaOrders, renewTiendaMercadoPagoConnections } from './order-lifecycle.js';

export function registerTiendasCronJobs(): void {
    if (!isProduction && process.env.TIENDAS_CRON_ENABLED !== 'true') {
        logger.info('[tiendas] cron jobs desactivados (no es producción y TIENDAS_CRON_ENABLED != true)');
        return;
    }
    cron.schedule('*/5 * * * *', () => runCronJob('tiendas: pedidos sin pagar', () => releaseExpiredTiendaOrders()));
    cron.schedule('40 12 * * *', () => runCronJob('tiendas: conexiones de Mercado Pago', () => renewTiendaMercadoPagoConnections()));
}
