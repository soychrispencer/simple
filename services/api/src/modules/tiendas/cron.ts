import cron from 'node-cron';
import { isProduction } from '../../env.js';
import { releaseExpiredTiendaOrders, renewTiendaMercadoPagoConnections } from './order-lifecycle.js';

const running = new Set<string>();

/** Los bloqueos por fila evitan duplicar trabajo entre réplicas; aquí solo se evita solaparse. */
async function runTask(name: string, task: () => Promise<unknown>): Promise<void> {
    if (running.has(name)) return;
    running.add(name);
    try {
        await task();
    } catch (error) {
        console.error(`[tiendas-cron] error en ${name}`, error);
    } finally {
        running.delete(name);
    }
}

export function registerTiendasCronJobs(): void {
    if (!isProduction && process.env.TIENDAS_CRON_ENABLED !== 'true') {
        console.info('[tiendas] cron jobs desactivados (no es producción y TIENDAS_CRON_ENABLED != true)');
        return;
    }
    cron.schedule('*/5 * * * *', () => runTask('pedidos sin pagar', () => releaseExpiredTiendaOrders()));
    cron.schedule('40 12 * * *', () => runTask('conexiones de Mercado Pago', () => renewTiendaMercadoPagoConnections()));
}
