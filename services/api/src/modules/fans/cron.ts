import cron from 'node-cron';
import { db, pgClient } from '../../db/index.js';
import { isProduction } from '../../env.js';
import { formatAuthFromAddress, getAuthMailerTransporter } from '../../lib/auth-email.js';
import { getEmailBrandProfileForVertical } from '../../lib/email-brand.js';
import { ensureEmailLogoCache } from '../../lib/email-brand-logo.js';
import { buildActionEmailPackage, buildActionEmailText, escapeHtml } from '../../lib/email-template.js';
import {
    expireFansSubscriptions,
    formatDateEs,
    sendFansRenewalReminders,
    type RenewalReminderTarget,
} from './manual-payments.js';

const FANS_CRON_ADVISORY_LOCK_KEY = 839_205;

function fansAppUrl(): string {
    return (process.env.FANS_APP_URL ?? 'https://simplefans.app').trim().replace(/\/+$/, '');
}

async function sendRenewalReminderEmail(target: RenewalReminderTarget): Promise<void> {
    const transporter = getAuthMailerTransporter();
    const renewUrl = `${fansAppUrl()}/creador/${encodeURIComponent(target.creatorHandle)}?renovar=1`;
    if (!transporter) {
        if (!isProduction) console.info(`[fans] (dev) recordatorio de renovación → ${target.fanEmail}: ${renewUrl}`);
        return;
    }

    const brand = getEmailBrandProfileForVertical('fans');
    await ensureEmailLogoCache();
    const dateLabel = formatDateEs(target.expiresAt);
    const headline = `Tu suscripción a @${target.creatorHandle} vence el ${dateLabel}`;
    const body = `Hola ${target.fanName || ''}, tu acceso a ${target.creatorDisplayName} termina el ${dateLabel}. Renueva en un par de toques para no perder su contenido.`;
    const footnote = 'Puedes desactivar estos recordatorios desde tus suscripciones en SimpleFans.';

    const mail = buildActionEmailPackage({
        brand,
        preheader: headline,
        eyebrow: 'Renovación',
        headline,
        bodyHtml: `<p style="margin:0;">${escapeHtml(body)}</p>`,
        buttonLabel: 'Renovar suscripción',
        actionUrl: renewUrl,
        footnote,
    });

    await transporter.sendMail({
        from: formatAuthFromAddress(brand),
        to: target.fanEmail,
        subject: headline,
        text: buildActionEmailText({
            appName: brand.appName,
            headline,
            body,
            buttonLabel: 'Renovar suscripción',
            actionUrl: renewUrl,
            footnote,
            supportEmail: brand.supportEmail,
        }),
        html: mail.html,
        attachments: mail.attachments,
    });
}

export async function runFansSubscriptionLifecycle(now = new Date()) {
    const reminders = await sendFansRenewalReminders({ db, now, sendEmail: sendRenewalReminderEmail });
    const expired = await expireFansSubscriptions(db, now);
    if (reminders > 0 || expired > 0) {
        console.info(`[fans] recordatorios enviados: ${reminders} · suscripciones vencidas: ${expired}`);
    }
}

export function registerFansCronJobs() {
    const enabled = process.env.FANS_CRON_ENABLED === 'true';
    if (!isProduction && !enabled) {
        console.info('[fans] cron jobs desactivados (no es producción y FANS_CRON_ENABLED != true)');
        return;
    }

    const runWithLock = async (job: () => Promise<void>) => {
        const lockConnection = await pgClient.reserve();
        let acquired = false;
        try {
            const result = await lockConnection`SELECT pg_try_advisory_lock(${FANS_CRON_ADVISORY_LOCK_KEY}) AS acquired`;
            acquired = result[0]?.acquired === true;
            if (!acquired) return;
            await job();
        } catch (error) {
            console.error('[fans] cron lock/job error:', error);
        } finally {
            try {
                if (acquired) await lockConnection`SELECT pg_advisory_unlock(${FANS_CRON_ADVISORY_LOCK_KEY})`;
            } finally {
                lockConnection.release();
            }
        }
    };

    // Cada hora, al minuto 15.
    cron.schedule('15 * * * *', () => {
        void runWithLock(() => runFansSubscriptionLifecycle());
    });
    console.info('[fans] cron de renovaciones registrado (advisory lock %s)', FANS_CRON_ADVISORY_LOCK_KEY);
}
