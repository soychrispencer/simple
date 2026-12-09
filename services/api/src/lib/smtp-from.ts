/**
 * Remitente transaccional unificado (dominio padre Simple).
 * `SMTP_FROM` define el email (p. ej. noreply@simpleplataforma.app); el nombre
 * visible puede variar por vertical (SimpleSerenatas, SimpleAutos, etc.).
 */

function asString(value: unknown): string {
    return typeof value === 'string' ? value.trim() : '';
}

/** Extrae la dirección de correo de `SMTP_FROM` (con o sin nombre visible). */
export function parseSmtpFromEmail(smtpFrom = asString(process.env.SMTP_FROM)): string {
    if (!smtpFrom) return '';
    const bracketed = smtpFrom.match(/<([^<>]+)>/);
    if (bracketed?.[1]) return bracketed[1].trim();
    return smtpFrom;
}

/** `Nombre visible <email@SMTP_FROM>` — el email siempre sale de `SMTP_FROM`. */
export function formatEmailFromAddress(displayName: string, smtpFrom = asString(process.env.SMTP_FROM)): string {
    const email = parseSmtpFromEmail(smtpFrom);
    const name = displayName.trim() || 'Simple';
    return email ? `${name} <${email}>` : name;
}

/** Correo de SimpleAgenda: remitente y contacto de la vertical (alias en Zoho, dominio autenticado en Brevo). */
export const AGENDA_CONTACT_EMAIL = 'agenda@simpleplataforma.app';

/** `SimpleAgenda <agenda@…>`. Se puede cambiar con `SMTP_FROM_AGENDA` sin tocar el código. */
export function formatAgendaFromAddress(displayName = 'SimpleAgenda', smtpFromAgenda = asString(process.env.SMTP_FROM_AGENDA)): string {
    const email = parseSmtpFromEmail(smtpFromAgenda) || AGENDA_CONTACT_EMAIL;
    return `${displayName.trim() || 'SimpleAgenda'} <${email}>`;
}
