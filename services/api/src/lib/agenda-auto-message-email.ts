import { logger } from '@simple/logger';
import { isProduction } from '../env.js';
import { getEmailBrandProfile } from './email-brand.js';
import { ensureEmailLogoCache } from './email-brand-logo.js';
import { buildActionEmailPackage, buildActionEmailText, emailParagraphs } from './email-template.js';
import { getUserNotificationPrefsByEmail, shouldSendAgendaEmail } from './user-notification-prefs.js';
import { formatAuthFromAddress, getAuthMailerTransporter } from './auth-email.js';

export type AgendaAutoMessageEmail = {
    to: string;
    subject: string;
    eyebrow: string;
    headline: string;
    body: string;
    buttonLabel: string;
    actionUrl: string;
    professionalName: string;
    unsubscribeUrl: string;
};

/**
 * Mensaje automático de un profesional a su cliente (cumpleaños, sin volver, fin de pack).
 * Siempre lleva el enlace para darse de baja.
 */
export async function sendAgendaAutoMessageEmail(input: AgendaAutoMessageEmail): Promise<'sent' | 'skipped'> {
    const prefs = await getUserNotificationPrefsByEmail(input.to);
    if (prefs && !shouldSendAgendaEmail(prefs)) return 'skipped';

    const appUrl = (process.env.AGENDA_APP_URL ?? 'http://localhost:3004').replace(/\/$/, '');
    const transporter = getAuthMailerTransporter();
    if (!transporter) {
        if (isProduction) throw new Error('Agenda email delivery is not configured');
        logger.info(`[agenda-auto-message] (dev) ${input.subject} → ${input.to}\n${input.body}\n${input.actionUrl}\nBaja: ${input.unsubscribeUrl}`);
        return 'sent';
    }
    const brand = getEmailBrandProfile(appUrl);
    await ensureEmailLogoCache();

    const footnote = `Te escribe ${input.professionalName} a través de SimpleAgenda.`;
    const mail = buildActionEmailPackage({
        brand,
        preheader: input.headline,
        eyebrow: input.eyebrow,
        headline: input.headline,
        bodyHtml: emailParagraphs(input.body),
        buttonLabel: input.buttonLabel,
        actionUrl: input.actionUrl,
        footnote,
        links: [{ label: 'No quiero recibir estos mensajes', url: input.unsubscribeUrl }],
    });
    const info = await transporter.sendMail({
        from: formatAuthFromAddress(brand),
        to: input.to,
        subject: input.subject,
        text: `${buildActionEmailText({
            appName: brand.appName,
            headline: input.headline,
            body: input.body,
            buttonLabel: input.buttonLabel,
            actionUrl: input.actionUrl,
            footnote,
            supportEmail: brand.supportEmail,
        })}\n\nDarte de baja: ${input.unsubscribeUrl}`,
        html: mail.html,
        attachments: mail.attachments,
        headers: { 'List-Unsubscribe': `<${input.unsubscribeUrl}>` },
    });
    if (info.rejected?.length) {
        throw new Error(`Correo rechazado por el servidor SMTP: ${info.response ?? 'sin detalle'}`);
    }
    return 'sent';
}
