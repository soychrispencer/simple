import cron from 'node-cron';
import { logger } from '@simple/logger';
import { processPendingTicketDeliveries, scheduleEventRemindersAndFollowups } from './deliveries.js';
import { releaseExpiredTicketReservations } from './inventory.js';

let registered = false;

export function registerTicketsCronJobs(): void {
    if (registered) return;
    registered = true;

    cron.schedule('* * * * *', async () => {
        try {
            const released = await releaseExpiredTicketReservations(50);
            if (released.releasedOrders > 0) {
                logger.info('[tickets-cron] reservas expiradas liberadas', released);
            }
        } catch (error) {
            logger.error('[tickets-cron] error liberando reservas expiradas', {
                error: error instanceof Error ? error.message : String(error),
            });
        }

        try {
            await processPendingTicketDeliveries(20);
        } catch (error) {
            logger.error('[tickets-cron] error procesando entregas de correo', {
                error: error instanceof Error ? error.message : String(error),
            });
        }
    });

    cron.schedule('*/5 * * * *', async () => {
        try {
            const queued = await scheduleEventRemindersAndFollowups();
            if (queued.remindersQueued > 0 || queued.followupsQueued > 0) {
                logger.info('[tickets-cron] recordatorios y follow-ups encolados', queued);
            }
        } catch (error) {
            logger.error('[tickets-cron] error programando recordatorios', {
                error: error instanceof Error ? error.message : String(error),
            });
        }
    });
}
