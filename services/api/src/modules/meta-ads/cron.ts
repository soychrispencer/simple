import cron from 'node-cron';
import { syncMetaAdCampaigns } from './service.js';

let running = false;

/** Cada 30 minutos: publica las campañas pagadas en espera y trae estado y métricas desde Meta. */
export function registerMetaAdsCronJobs() {
    if (process.env.META_ADS_CRON_ENABLED === 'false') return;
    cron.schedule('*/30 * * * *', async () => {
        if (running) return;
        running = true;
        try {
            const result = await syncMetaAdCampaigns();
            if (result.synced || result.launched) console.info(`[meta-ads] sync: ${result.synced} actualizadas, ${result.launched} publicadas`);
        } catch (error) {
            console.error('[meta-ads] sync cron error:', error);
        } finally {
            running = false;
        }
    });
    console.info('[meta-ads] sincronización con Meta programada');
}
