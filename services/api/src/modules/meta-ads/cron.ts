import { logger } from '@simple/logger';
import cron from 'node-cron';
import { runCronJob } from '../../lib/cron-lock.js';
import { syncMetaAdCampaigns } from './service.js';

/** Cada 30 minutos: publica las campañas pagadas en espera y trae estado y métricas desde Meta. */
export function registerMetaAdsCronJobs() {
    if (process.env.META_ADS_CRON_ENABLED === 'false') return;
    cron.schedule('*/30 * * * *', () => runCronJob('campañas: sincronizar con Meta', async () => {
        const result = await syncMetaAdCampaigns();
        if (result.synced || result.launched) logger.info(`[meta-ads] sync: ${result.synced} actualizadas, ${result.launched} publicadas`);
    }));
    logger.info('[meta-ads] sincronización con Meta programada');
}
