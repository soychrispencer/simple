import cron from 'node-cron';
import { eq, sql } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { ticketQueueEntries, ticketResaleListings } from '../../db/schema/tickets.js';
import { runCronJob } from '../../lib/cron-lock.js';
import { processCampaigns, recoverAbandonedOrders } from './campaigns.js';
import { processPendingTicketDeliveries, scheduleEventRemindersAndFollowups } from './deliveries.js';
import { releaseExpiredTicketReservations } from './inventory.js';
import { settleResaleSeller } from './resale.js';
import { autoNotifyWaitlists } from './seatmaps-and-waitlist.js';

let registered = false;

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
        await runCronJob('tickets: reservas vencidas', () => releaseExpiredTicketReservations(50));
        await runCronJob('tickets: correos', () => processPendingTicketDeliveries(20));
        await runCronJob('tickets: campañas', () => processCampaigns(40));
    });

    cron.schedule('*/5 * * * *', async () => {
        await runCronJob('tickets: recordatorios', scheduleEventRemindersAndFollowups);
        await runCronJob('tickets: lista de espera', autoNotifyWaitlists);
        await runCronJob('tickets: compras abandonadas', () => recoverAbandonedOrders(30));
        await runCronJob('tickets: reventa', retryResaleSettlements);
    });

    cron.schedule('17 4 * * *', () => runCronJob('tickets: limpieza de la fila', () =>
        db.delete(ticketQueueEntries).where(sql`${eq(ticketQueueEntries.status, 'done')} AND ${ticketQueueEntries.createdAt} < now() - interval '2 days'`)));
}
