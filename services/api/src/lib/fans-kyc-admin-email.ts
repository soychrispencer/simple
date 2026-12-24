import { logger } from '@simple/logger';
import { inArray } from 'drizzle-orm';
import type { DrizzleDb } from '../db/index.js';
import { users } from '../db/schema.js';
import { isProduction } from '../env.js';
import { getEmailBrandProfile } from './email-brand.js';
import { ensureEmailLogoCache } from './email-brand-logo.js';
import { buildActionEmailPackage, buildActionEmailText, escapeHtml } from './email-template.js';
import { formatAuthFromAddress, getAuthMailerTransporter } from './auth-email.js';

const KIND_LABELS: Record<string, string> = {
    human_2257: 'Persona real',
    ai_operator_kyc: 'Operador de perfil IA',
    ai_twin_consent: 'Gemelo IA autorizado',
};

function adminAppUrl(): string {
    return (process.env.ADMIN_APP_URL ?? (isProduction ? 'https://admin.simpleplataforma.app' : 'http://localhost:3000')).replace(/\/$/, '');
}

/**
 * Destinatarios del aviso: FANS_KYC_NOTIFY_EMAILS (separados por coma) o, si no está,
 * los usuarios con rol superadmin.
 */
async function resolveRecipients(db: DrizzleDb): Promise<string[]> {
    const fromEnv = (process.env.FANS_KYC_NOTIFY_EMAILS ?? '')
        .split(',')
        .map((e) => e.trim())
        .filter((e) => e.includes('@'));
    if (fromEnv.length > 0) return fromEnv;

    const rows = await db
        .select({ email: users.email })
        .from(users)
        .where(inArray(users.role, ['superadmin']));
    return rows.map((r) => r.email).filter((e): e is string => Boolean(e));
}

/**
 * Avisa al equipo que hay una verificación de creador por revisar.
 * No incluye datos personales (nombre legal, fecha de nacimiento ni documento): solo el perfil.
 */
export async function sendFansKycReviewRequestEmail(
    db: DrizzleDb,
    input: { handle: string; displayName: string; kind: string; documentCountry: string },
): Promise<'sent' | 'skipped'> {
    const recipients = await resolveRecipients(db);
    if (recipients.length === 0) return 'skipped';

    const actionUrl = `${adminAppUrl()}/fans`;
    const transporter = getAuthMailerTransporter();
    const subject = `SimpleFans: nueva verificación de @${input.handle}`;
    if (!transporter) {
        if (isProduction) throw new Error('Fans KYC email delivery is not configured');
        logger.info(`[fans-kyc-email] (dev) ${subject} → ${recipients.length} destinatario(s): ${actionUrl}`);
        return 'skipped';
    }

    const brand = getEmailBrandProfile('https://simplefans.app');
    await ensureEmailLogoCache();
    const kindLabel = KIND_LABELS[input.kind] ?? input.kind;
    const body = `${input.displayName} (@${input.handle}) envió su verificación de identidad · ${kindLabel} · documento de ${input.documentCountry}. Revisa la foto del documento y la selfie para aprobarla o rechazarla.`;
    const footnote = 'Mientras no la apruebes, el creador no puede publicar ni vender.';

    const mail = buildActionEmailPackage({
        brand,
        preheader: `@${input.handle} espera la aprobación de su verificación.`,
        eyebrow: 'Verificación pendiente',
        headline: 'Un creador espera tu revisión',
        bodyHtml: `<p style="margin:0;">${escapeHtml(body)}</p>`,
        buttonLabel: 'Revisar en SimpleAdmin',
        actionUrl,
        footnote,
    });

    const info = await transporter.sendMail({
        from: formatAuthFromAddress(brand),
        to: recipients.join(', '),
        subject,
        text: buildActionEmailText({
            appName: brand.appName,
            headline: 'Un creador espera tu revisión',
            body,
            buttonLabel: 'Revisar en SimpleAdmin',
            actionUrl,
            footnote,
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
