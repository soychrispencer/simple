import { logger } from '@simple/logger';
import cron from 'node-cron';
import { db } from '../../db/index.js';
import { runCronJob } from '../../lib/cron-lock.js';
import { isProduction } from '../../env.js';
import { formatAuthFromAddress, getAuthMailerTransporter } from '../../lib/auth-email.js';
import { getEmailBrandProfileForVertical } from '../../lib/email-brand.js';
import { ensureEmailLogoCache } from '../../lib/email-brand-logo.js';
import { buildActionEmailPackage, buildActionEmailText, emailParagraphs } from '../../lib/email-template.js';
import {
    expireFansSubscriptions,
    formatDateEs,
    sendFansRenewalReminders,
    type RenewalReminderTarget,
} from './manual-payments.js';

function fansAppUrl(): string {
    return (process.env.FANS_APP_URL ?? 'https://simplefans.app').trim().replace(/\/+$/, '');
}

async function sendRenewalReminderEmail(target: RenewalReminderTarget): Promise<void> {
    const transporter = getAuthMailerTransporter();
    const renewUrl = `${fansAppUrl()}/creador/${encodeURIComponent(target.creatorHandle)}?renovar=1`;
    if (!transporter) {
        if (!isProduction) logger.info(`[fans] (dev) recordatorio de renovación → ${target.fanEmail}: ${renewUrl}`);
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
        bodyHtml: emailParagraphs(body),
        highlight: { label: 'Tu acceso vence el', value: dateLabel, detail: target.creatorDisplayName },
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
        logger.info(`[fans] recordatorios enviados: ${reminders} · suscripciones vencidas: ${expired}`);
    }
}

export function registerFansCronJobs() {
    const enabled = process.env.FANS_CRON_ENABLED === 'true';
    if (!isProduction && !enabled) {
        logger.info('[fans] cron jobs desactivados (no es producción y FANS_CRON_ENABLED != true)');
        return;
    }

    // Cada hora, al minuto 15.
    cron.schedule('15 * * * *', () => runCronJob('fans: renovaciones', () => runFansSubscriptionLifecycle()));
    logger.info('[fans] tareas programadas registradas');
}
