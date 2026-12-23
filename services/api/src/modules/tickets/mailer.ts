import { createHmac, timingSafeEqual } from 'node:crypto';
import { formatAuthFromAddress, getAuthMailerTransporter } from '../../lib/auth-email.js';
import { getEmailBrandProfileForVertical } from '../../lib/email-brand.js';
import { ensureEmailLogoCache } from '../../lib/email-brand-logo.js';
import { buildActionEmailPackage, buildActionEmailText, escapeHtml } from '../../lib/email-template.js';
import { getTicketsSecret, resolveTicketsAppOrigin } from './utils.js';

export type TicketsMailResult = { status: 'sent' | 'skipped' | 'failed'; error?: string };

/** Convierte texto plano del organizador en HTML seguro, respetando sus párrafos. */
export function plainTextToHtml(text: string): string {
    return text
        .trim()
        .split(/\n{2,}/)
        .map((p) => `<p style="margin:0 0 12px;">${escapeHtml(p).replace(/\n/g, '<br/>')}</p>`)
        .join('');
}

export async function sendTicketsMail(input: {
    to: string;
    subject: string;
    headline: string;
    body: string;
    buttonLabel: string;
    actionUrl: string;
    organizerName?: string | null;
    supportEmail?: string | null;
    unsubscribeUrl?: string | null;
}): Promise<TicketsMailResult> {
    const transporter = getAuthMailerTransporter();
    if (!transporter) return { status: 'skipped', error: 'SMTP no configurado en este entorno.' };
    try {
        await ensureEmailLogoCache();
        const brand = getEmailBrandProfileForVertical('tickets');
        const support = input.supportEmail || brand.supportEmail;
        const footnote = [
            input.organizerName ? `Organizado por ${input.organizerName}.` : '',
            `Si necesitas ayuda escribe a ${support}.`,
            input.unsubscribeUrl ? `Para no recibir más novedades de este organizador: ${input.unsubscribeUrl}` : '',
        ].filter(Boolean).join(' ');
        const mail = buildActionEmailPackage({
            brand,
            preheader: input.subject,
            eyebrow: 'SimpleTickets',
            headline: input.headline,
            bodyHtml: plainTextToHtml(input.body),
            buttonLabel: input.buttonLabel,
            actionUrl: input.actionUrl,
            footnote,
        });
        await transporter.sendMail({
            from: formatAuthFromAddress(brand),
            to: input.to,
            subject: input.subject,
            text: buildActionEmailText({
                appName: brand.appName,
                headline: input.headline,
                body: input.body,
                buttonLabel: input.buttonLabel,
                actionUrl: input.actionUrl,
                footnote,
                supportEmail: support,
            }),
            html: mail.html,
            attachments: mail.attachments,
            ...(input.unsubscribeUrl ? { headers: { 'List-Unsubscribe': `<${input.unsubscribeUrl}>` } } : {}),
        });
        return { status: 'sent' };
    } catch (error) {
        return { status: 'failed', error: error instanceof Error ? error.message.slice(0, 300) : 'Error enviando correo' };
    }
}

export function signUnsubscribe(accountId: string, email: string): string {
    return createHmac('sha256', getTicketsSecret()).update(`unsubscribe:${accountId}:${email.toLowerCase()}`).digest('base64url');
}

export function verifyUnsubscribe(accountId: string, email: string, supplied: string): boolean {
    const a = Buffer.from(signUnsubscribe(accountId, email));
    const b = Buffer.from(supplied);
    return a.length === b.length && timingSafeEqual(a, b);
}

export function buildUnsubscribeUrl(accountId: string, email: string): string {
    const params = new URLSearchParams({ a: accountId, e: email.toLowerCase(), s: signUnsubscribe(accountId, email) });
    return `${resolveTicketsAppOrigin()}/preferencias?${params}`;
}
