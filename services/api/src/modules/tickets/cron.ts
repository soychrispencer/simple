import cron from 'node-cron';
import { eq, sql } from 'drizzle-orm';
import { logger } from '@simple/logger';
import { db } from '../../db/index.js';
import { ticketQueueEntries, ticketResaleListings } from '../../db/schema/tickets.js';
import { processCampaigns, recoverAbandonedOrders } from './campaigns.js';
import { processPendingTicketDeliveries, scheduleEventRemindersAndFollowups } from './deliveries.js';
import { releaseExpiredTicketReservations } from './inventory.js';
import { settleResaleSeller } from './resale.js';
import { autoNotifyWaitlists } from './seatmaps-and-waitlist.js';

let registered = false;
const running = new Set<string>();

/** Una tarea que falla no detiene a las demás, y no se solapa consigo misma. */
async function runTask(name: string, task: () => Promise<unknown>): Promise<void> {
    if (running.has(name)) return;
    running.add(name);
    try {
        await task();
    } catch (error) {
        logger.error(`[tickets-cron] error en ${name}`, { error: error instanceof Error ? error.message : String(error) });
    } finally {
        running.delete(name);
    }
}

/** Reintenta devolver el dinero a quienes vendieron en la reventa y quedaron pendientes por un corte. */
async function retryResaleSettlements(): Promise<void> {
    const rows = await db.select({ id: ticketResaleListings.id }).from(ticketResaleListings)
        .where(sql`${ticketResaleListings.status} = 'sold' AND ${ticketResaleListings.refundStatus} = 'pending' AND ${ticketResaleListings.soldAt} < now() - interval '5 minutes'`).limit(20);
    for (const row of rows) await settleResaleSeller(row.id);
}

export function registerTicketsCronJobs(): void {
    if (registered) return;
    registered = true;

    cron.schedule('* * * * *', async () => {
        await runTask('reservas vencidas', () => releaseExpiredTicketReservations(50));
        await runTask('correos', () => processPendingTicketDeliveries(20));
        await runTask('campañas', () => processCampaigns(40));
    });

    cron.schedule('*/5 * * * *', async () => {
        await runTask('recordatorios', scheduleEventRemindersAndFollowups);
        await runTask('lista de espera', autoNotifyWaitlists);
        await runTask('compras abandonadas', () => recoverAbandonedOrders(30));
        await runTask('reventa', retryResaleSettlements);
    });

    cron.schedule('17 4 * * *', () => runTask('limpieza de la fila', () =>
        db.delete(ticketQueueEntries).where(sql`${eq(ticketQueueEntries.status, 'done')} AND ${ticketQueueEntries.createdAt} < now() - interval '2 days'`)));
}
