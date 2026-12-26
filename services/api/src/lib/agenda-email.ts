import { logger } from '@simple/logger';
import { isProduction } from '../env.js';
import { getEmailBrandProfile } from './email-brand.js';
import { ensureEmailLogoCache } from './email-brand-logo.js';
import {
    buildActionEmailPackage,
    buildActionEmailText,
    capitalize,
    emailParagraphs,
    type EmailHighlight,
} from './email-template.js';
import {
    getUserNotificationPrefs,
    shouldSendAgendaEmail,
    shouldSendRequestsEmail,
    type UserNotificationPrefs,
} from './user-notification-prefs.js';
import { logUserNotificationDelivery } from './user-notification-log.js';
import { touchUserLastNotificationAt } from './notification-delivery-meta.js';
import { formatAuthFromAddress, getAuthMailerTransporter } from './auth-email.js';

function agendaAppUrl(): string {
    return (process.env.AGENDA_APP_URL ?? 'http://localhost:3004').replace(/\/$/, '');
}

function panelUrl(path = '/panel/agenda'): string {
    return `${agendaAppUrl()}${path.startsWith('/') ? path : `/${path}`}`;
}

async function sendAgendaActionEmail(
    to: string,
    subject: string,
    input: {
        preheader: string;
        eyebrow: string;
        headline: string;
        body: string;
        buttonLabel: string;
        actionUrl: string;
        footnote: string;
        highlight?: EmailHighlight;
    },
): Promise<'sent' | 'skipped_dev'> {
    const transporter = getAuthMailerTransporter();
    const brand = getEmailBrandProfile(agendaAppUrl());
    await ensureEmailLogoCache();

    if (!transporter) {
        if (isProduction) {
            throw new Error('Agenda email delivery is not configured');
        }
        logger.info(`[agenda-email] (dev) ${subject} → ${to}: ${input.actionUrl}`);
        return 'skipped_dev';
    }

    const mail = buildActionEmailPackage({
        brand,
        preheader: input.preheader,
        eyebrow: input.eyebrow,
        headline: input.headline,
        bodyHtml: emailParagraphs(input.body),
        buttonLabel: input.buttonLabel,
        actionUrl: input.actionUrl,
        footnote: input.footnote,
        highlight: input.highlight,
    });

    const info = await transporter.sendMail({
        from: formatAuthFromAddress(brand),
        to,
        subject: `SimpleAgenda: ${subject}`,
        text: buildActionEmailText({
            appName: brand.appName,
            headline: input.headline,
            body: input.body,
            buttonLabel: input.buttonLabel,
            actionUrl: input.actionUrl,
            footnote: input.footnote,
            supportEmail: brand.supportEmail,
        }),
        html: mail.html,
        attachments: mail.attachments,
    });

    if (info.rejected?.length) {
        throw new Error(`Correo rechazado por el servidor SMTP: ${info.response ?? 'sin detalle'}`);
    }

    return 'sent';
}

export async function sendAgendaProfessionalNewBookingEmail(
    prefs: UserNotificationPrefs,
    input: { title: string; message: string; panelPath?: string },
): Promise<void> {
    if (!shouldSendRequestsEmail(prefs)) {
        logger.debug('[agenda-email] new booking skipped (prefs)', { userId: prefs.userId });
        return;
    }
    await sendAgendaActionEmail(prefs.email, input.title, {
        preheader: input.message,
        eyebrow: 'Nueva cita',
        headline: input.title,
        body: input.message,
        buttonLabel: 'Ver en el panel',
        actionUrl: panelUrl(input.panelPath ?? '/panel/agenda'),
        footnote: 'También verás este aviso en la campana del panel. Puedes desactivarlo en Mi negocio → Avisos a clientes.',
    });
    await touchUserLastNotificationAt(prefs.userId, 'email');
    await logUserNotificationDelivery(prefs.userId, 'email', 'professional_new_booking', input.title);
}

export async function sendAgendaProfessionalNewBookingEmailForUser(
    userId: string,
    input: { title: string; message: string; panelPath?: string },
): Promise<void> {
    const prefs = await getUserNotificationPrefs(userId);
    if (!prefs) return;
    await sendAgendaProfessionalNewBookingEmail(prefs, input);
}

/** Alguien se anotó en la lista de espera desde la página pública (respeta el ajuste de avisos de solicitudes). */
export async function sendAgendaWaitlistEmailForUser(userId: string, input: { clientName: string; clientPhone: string }): Promise<void> {
    const prefs = await getUserNotificationPrefs(userId);
    if (!prefs || !shouldSendRequestsEmail(prefs)) return;
    const title = 'Alguien quedó en tu lista de espera';
    const message = `${input.clientName} (${input.clientPhone}) quiere una hora contigo y quedó en la lista de espera.`;
    await sendAgendaActionEmail(prefs.email, title, {
        preheader: message,
        eyebrow: 'Lista de espera',
        headline: title,
        body: message,
        buttonLabel: 'Ver la lista de espera',
        actionUrl: panelUrl('/panel/agenda'),
        footnote: 'Puedes desactivar estos avisos en Mi negocio → Avisos a clientes.',
    });
    await touchUserLastNotificationAt(prefs.userId, 'email');
    await logUserNotificationDelivery(prefs.userId, 'email', 'agenda_waitlist', title);
}

export async function sendAgendaProfessionalCancellationEmail(
    prefs: UserNotificationPrefs,
    input: { clientName: string; dateLabel: string; reason?: string | null },
): Promise<void> {
    if (!shouldSendAgendaEmail(prefs)) {
        logger.debug('[agenda-email] cancellation skipped (prefs)', { userId: prefs.userId });
        return;
    }
    const title = 'Cancelaron una cita';
    const reasonSuffix = input.reason ? `\n\nMotivo: ${input.reason}` : '';
    const message = `${input.clientName} canceló la cita del ${input.dateLabel}.${reasonSuffix}`;
    await sendAgendaActionEmail(prefs.email, title, {
        preheader: message,
        eyebrow: 'Cita cancelada',
        headline: title,
        body: message,
        highlight: { label: 'Hora que quedó libre', value: capitalize(input.dateLabel), detail: input.clientName },
        buttonLabel: 'Ver agenda',
        actionUrl: panelUrl('/panel/agenda'),
        footnote: 'Puedes desactivar estos avisos en Mi negocio → Avisos a clientes.',
    });
    await touchUserLastNotificationAt(prefs.userId, 'email');
    await logUserNotificationDelivery(prefs.userId, 'email', 'professional_cancellation', title);
}

export async function sendAgendaProfessionalCancellationEmailForUser(
    userId: string,
    input: { clientName: string; dateLabel: string; reason?: string | null },
): Promise<void> {
    const prefs = await getUserNotificationPrefs(userId);
    if (!prefs) return;
    await sendAgendaProfessionalCancellationEmail(prefs, input);
}

/** Avisos de la publicidad en Instagram y Facebook (siempre por correo: es sobre algo que pagó). */
/** Aviso interno: alguien pide que le devuelvan su saldo de publicidad. */
export async function sendAdsRefundRequestEmail(to: string, input: { customer: string; amountClp: number }): Promise<void> {
    const amount = new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 }).format(input.amountClp);
    const body = `${input.customer} pide el reembolso de ${amount} de saldo en publicidad. Devuélvelo en Mercado Pago y luego regístralo en SimpleAdmin, en Publicidad.`;
    await sendAgendaActionEmail(to, `Reembolso de publicidad pedido: ${amount}`, {
        preheader: body.slice(0, 140),
        eyebrow: 'Publicidad',
        headline: 'Piden un reembolso',
        body,
        buttonLabel: 'Abrir SimpleAdmin',
        actionUrl: 'https://admin.simpleplataforma.app',
        footnote: 'Aviso interno para administradores de Simple.',
    });
}

export async function sendAgendaAdsEmailForUser(
    userId: string,
    input: { subject: string; headline: string; body: string; buttonLabel: string; panelPath: string },
): Promise<void> {
    const prefs = await getUserNotificationPrefs(userId);
    if (!prefs?.email) return;
    await sendAgendaActionEmail(prefs.email, input.subject, {
        preheader: input.body.slice(0, 140),
        eyebrow: 'Publicidad',
        headline: input.headline,
        body: input.body,
        buttonLabel: input.buttonLabel,
        actionUrl: panelUrl(input.panelPath),
        footnote: 'Recibes este correo porque pagaste una campaña de publicidad en SimpleAgenda.',
    });
    await logUserNotificationDelivery(userId, 'email', 'agenda_meta_ads', input.subject);
}
