import { createHash, randomBytes } from 'node:crypto';
import nodemailer from 'nodemailer';
import { and, eq, isNull } from 'drizzle-orm';
import { isProduction, env } from '../env.js';
import { db } from '../db/index.js';
import { emailVerificationTokens } from '../db/schema.js';
import { asString } from '../modules/shared/index.js';
import { formatAgendaFromAddress, formatEmailFromAddress } from './smtp-from.js';
import { getEmailBrandProfile, type EmailBrandProfile } from './email-brand.js';
import { ensureEmailLogoCache } from './email-brand-logo.js';
import {
    buildActionEmailPackage,
    buildActionEmailText,
    escapeHtml,
    type ActionEmailPackage,
} from './email-template.js';
import {
    buildBookingEmailPackage,
    buildAppointmentReminderEmailPackage,
    fmtBookingDateTime,
    bookingEmailActionUrl,
    getBookingEmailState,
    type BookingEmailData,
    type BookingEmailPolicies,
    bookingPolicyLines,
    bookingPolicyExtra,
} from './booking-email.js';
import {
    getUserNotificationPrefs,
    getUserNotificationPrefsByEmail,
    shouldSendAccountEmail,
    shouldSendAgendaEmail,
} from './user-notification-prefs.js';

let passwordResetTransporter: ReturnType<typeof nodemailer.createTransport> | null | undefined;

const SESSION_SECRET = asString(env.SESSION_SECRET);
const EMAIL_VERIFICATION_TOKEN_TTL_MS = 1000 * 60 * 60 * 24 * 3;

function hashOpaqueToken(token: string): string {
    return createHash('sha256').update(`${SESSION_SECRET}:${token}`).digest('hex');
}

function buildPasswordResetUrl(origin: string, token: string, requestedReturnTo?: string): string {
    const params = new URLSearchParams({ token });
    if (requestedReturnTo) params.set('returnTo', resolveEmailVerificationReturnTo(origin, requestedReturnTo));
    return `${origin}/auth/reset-password?${params.toString()}`;
}

function resolveEmailVerificationReturnTo(origin: string, requestedReturnTo?: string | null): string {
    const fallback = defaultEmailVerificationReturnTo(origin);
    if (!requestedReturnTo) return fallback;
    try {
        const base = new URL(origin);
        const target = new URL(requestedReturnTo, base);
        if (target.origin !== base.origin) return fallback;
        return `${target.pathname}${target.search}${target.hash}`;
    } catch {
        return fallback;
    }
}

function buildEmailVerificationUrl(origin: string, token: string, requestedReturnTo?: string | null): string {
    const returnTo = resolveEmailVerificationReturnTo(origin, requestedReturnTo);
    const params = new URLSearchParams({
        token,
        returnTo,
    });
    return `${origin}/auth/confirmar-correo?${params.toString()}`;
}

function defaultEmailVerificationReturnTo(origin: string): string {
    try {
        const url = new URL(origin);
        const host = url.hostname.toLowerCase();
        const port = url.port;
        if (host.includes('simpleserenatas') || port === '3005') return '/panel';
        if (host.includes('admin.simpleplataforma') || host.includes('simpleadmin') || port === '3000') return '/';
    } catch {
        /* origin inválido */
    }
    return '/panel';
}

function isAuthEmailConfigured(): boolean {
    return Boolean(
        asString(process.env.SMTP_HOST)
        && asString(process.env.SMTP_FROM)
        && asString(process.env.SMTP_USER)
        && asString(process.env.SMTP_PASSWORD)
    );
}

export function getAuthMailerTransporter() {
    if (passwordResetTransporter !== undefined) return passwordResetTransporter;
    if (!isAuthEmailConfigured()) {
        passwordResetTransporter = null;
        return passwordResetTransporter;
    }
    passwordResetTransporter = nodemailer.createTransport({
        host: asString(process.env.SMTP_HOST),
        port: Number(process.env.SMTP_PORT ?? 587),
        secure: asString(process.env.SMTP_SECURE).toLowerCase() === 'true',
        // Defaults de nodemailer: 2 min de conexión y 10 min de socket. El registro espera este
        // envío, así que un SMTP lento dejaba la petición colgada en vez de fallar.
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 20_000,
        auth: asString(process.env.SMTP_USER)
            ? {
                user: asString(process.env.SMTP_USER),
                pass: asString(process.env.SMTP_PASSWORD),
            }
            : undefined,
    });
    return passwordResetTransporter;
}


export function formatAuthFromAddress(brand: EmailBrandProfile): string {
    if (brand.appName === 'SimpleAgenda') return formatAgendaFromAddress(brand.appName);
    return formatEmailFromAddress(brand.appName);
}

async function brandForAuthEmail(origin: string): Promise<EmailBrandProfile> {
    await ensureEmailLogoCache();
    return getEmailBrandProfile(origin);
}

function buildAuthActionMail(
    brand: EmailBrandProfile,
    input: Omit<Parameters<typeof buildActionEmailPackage>[0], 'brand'>,
): ActionEmailPackage {
    const mail = buildActionEmailPackage({ brand, ...input });
    if (!mail.attachments.length) {
        console.warn('[auth-email] logo inline no disponible (reinicia la API)', { appId: brand.appId });
    }
    return mail;
}

/** Bloquea correos no críticos de cuenta (p. ej. bienvenida). Nunca usar en verify/reset. */
async function skipAccountEmail(userId: string | undefined, kind: string): Promise<boolean> {
    if (!userId) return false;
    const prefs = await getUserNotificationPrefs(userId);
    if (!prefs || shouldSendAccountEmail(prefs)) return false;
    console.debug('[auth-email] skipped (emailNotifyAccount off)', { kind, userId });
    return true;
}

async function skipAgendaEmail(clientEmail: string, kind: string): Promise<boolean> {
    const prefs = await getUserNotificationPrefsByEmail(clientEmail);
    if (!prefs || shouldSendAgendaEmail(prefs)) return false;
    console.debug('[auth-email] skipped (emailNotifyAgenda off)', { kind, email: clientEmail });
    return true;
}

function logAuthEmailDelivery(kind: string, brand: EmailBrandProfile, info: any): void {
    console.info(`[auth-email] ${kind} sent`, {
        appName: brand.appName,
        messageId: info?.messageId,
        accepted: Array.isArray(info?.accepted) ? info.accepted.length : 0,
        rejected: Array.isArray(info?.rejected) ? info.rejected.length : 0,
        response: info?.response,
    });
}

/**
 * Restablecimiento de contraseña: siempre se envía (seguridad crítica).
 * No respeta email_notify_account.
 */
async function sendPasswordResetEmail(
    email: string,
    resetUrl: string,
    origin: string,
    _userId?: string,
): Promise<void> {
    const transporter = getAuthMailerTransporter();
    const brand = await brandForAuthEmail(origin);
    if (!transporter) {
        if (isProduction) {
            throw new Error('Password reset email delivery is not configured');
        }
        console.info(`Password reset link for ${email}: ${resetUrl}`);
        return;
    }
    const headline = 'Restablece tu contraseña';
    const body = 'Recibimos una solicitud para cambiar tu contraseña. Si fuiste tú, usa el botón para definir una nueva clave segura.';
    const footnote = 'Si no solicitaste este cambio, ignora este correo. Tu cuenta seguirá protegida.';
    const mail = buildAuthActionMail(brand, {
        preheader: `${brand.appName} · restablece tu contraseña`,
        eyebrow: 'Seguridad',
        headline: `Protege tu cuenta en ${brand.appName}`,
        bodyHtml: `<p style="margin:0 0 12px;">${escapeHtml(body)}</p><p style="margin:0;font-size:13px;color:#64748b;">El enlace expira en 24 horas.</p>`,
        buttonLabel: 'Restablecer contraseña',
        actionUrl: resetUrl,
        footnote,
    });
    const info = await transporter.sendMail({
        from: formatAuthFromAddress(brand),
        to: email,
        subject: `${brand.appName}: restablece tu contraseña`,
        text: buildActionEmailText({
            appName: brand.appName,
            headline,
            body,
            buttonLabel: 'Restablecer contraseña',
            actionUrl: resetUrl,
            footnote,
            supportEmail: brand.supportEmail,
        }),
        html: mail.html,
        attachments: mail.attachments,
    });
    logAuthEmailDelivery('password reset', brand, info);
}

/**
 * Verificación de correo: siempre se envía (activación de cuenta).
 * No respeta email_notify_account.
 */
async function sendEmailVerificationEmail(
    email: string,
    verificationUrl: string,
    origin: string,
    _userId?: string,
): Promise<void> {
    const transporter = getAuthMailerTransporter();
    const brand = await brandForAuthEmail(origin);
    if (!transporter) {
        if (isProduction) {
            throw new Error('Email verification delivery is not configured');
        }
        console.info(`Email verification link for ${email}: ${verificationUrl}`);
        return;
    }
    const headline = 'Confirma tu correo';
    const body = `Gracias por registrarte en ${brand.appName}. Solo falta confirmar que este correo es tuyo para activar tu cuenta y continuar.`;
    const footnote = 'Si no creaste esta cuenta, puedes ignorar este mensaje.';
    const mail = buildAuthActionMail(brand, {
        preheader: `Activa tu cuenta en ${brand.appName}`,
        eyebrow: 'Verificación',
        headline: `Te damos la bienvenida a ${brand.appName}`,
        bodyHtml: `<p style="margin:0 0 12px;">${escapeHtml(body)}</p><p style="margin:0;font-size:13px;color:#64748b;">El enlace es válido por 72 horas.</p>`,
        buttonLabel: 'Confirmar correo',
        actionUrl: verificationUrl,
        footnote,
    });
    const info = await transporter.sendMail({
        from: formatAuthFromAddress(brand),
        to: email,
        subject: `${brand.appName}: confirma tu correo`,
        text: buildActionEmailText({
            appName: brand.appName,
            headline,
            body,
            buttonLabel: 'Confirmar correo',
            actionUrl: verificationUrl,
            footnote,
            supportEmail: brand.supportEmail,
        }),
        html: mail.html,
        attachments: mail.attachments,
    });
    logAuthEmailDelivery('verification', brand, info);
    if (info.rejected?.length) {
        throw new Error(`Email verification rejected by SMTP provider: ${info.response ?? 'unknown response'}`);
    }
    if (!isProduction) {
        console.info(`[auth-email] (dev) Email verification link for ${email}: ${verificationUrl}`);
    }
}

async function sendPasswordChangedEmail(email: string, origin: string, userId?: string): Promise<void> {
    if (await skipAccountEmail(userId, 'password-changed')) return;
    const transporter = getAuthMailerTransporter();
    const brand = await brandForAuthEmail(origin);
    if (!transporter) {
        if (isProduction) {
            throw new Error('Password changed email delivery is not configured');
        }
        console.info(`Password changed notice for ${email} on ${brand.appName}`);
        return;
    }
    const headline = 'Contraseña actualizada';
    const body = `Tu contraseña de ${brand.appName} se cambió correctamente. Si no fuiste tú, contacta a soporte de inmediato.`;
    const footnote = 'Revisa tus dispositivos activos y vuelve a cambiar la clave si algo no cuadra.';
    const mail = buildAuthActionMail(brand, {
        preheader: `${brand.appName} · contraseña actualizada`,
        eyebrow: 'Seguridad',
        headline: 'Tu acceso fue actualizado',
        bodyHtml: `<p style="margin:0;">${escapeHtml(body)}</p>`,
        buttonLabel: 'Ir a la plataforma',
        actionUrl: origin,
        footnote,
    });
    const info = await transporter.sendMail({
        from: formatAuthFromAddress(brand),
        to: email,
        subject: `${brand.appName}: cambio de contraseña confirmado`,
        text: buildActionEmailText({
            appName: brand.appName,
            headline,
            body,
            buttonLabel: 'Abrir plataforma',
            actionUrl: origin,
            footnote,
            supportEmail: brand.supportEmail,
        }),
        html: mail.html,
        attachments: mail.attachments,
    });
    logAuthEmailDelivery('password changed', brand, info);
}

async function sendWelcomeEmail(email: string, name: string, origin: string, userId?: string): Promise<void> {
    if (await skipAccountEmail(userId, 'welcome')) return;
    const transporter = getAuthMailerTransporter();
    const brand = await brandForAuthEmail(origin);
    if (!transporter) {
        if (isProduction) {
            throw new Error('Welcome email delivery is not configured');
        }
        console.info(`Welcome email for ${email} on ${brand.appName}`);
        return;
    }
    const headline = '¡Cuenta activada!';
    const body = `Hola ${name}, tu correo quedó confirmado. Ya puedes usar ${brand.appName} con todas las funciones de tu perfil.`;
    const footnote = 'Si necesitas ayuda, escríbenos y te acompañamos.';
    const mail = buildAuthActionMail(brand, {
        preheader: `Bienvenido a ${brand.appName}`,
        eyebrow: 'Bienvenida',
        headline: `Todo listo en ${brand.appName}`,
        bodyHtml: `<p style="margin:0;">${escapeHtml(body)}</p>`,
        buttonLabel: 'Entrar ahora',
        actionUrl: origin,
        footnote,
    });
    const info = await transporter.sendMail({
        from: formatAuthFromAddress(brand),
        to: email,
        subject: `${brand.appName}: bienvenido a tu cuenta`,
        text: buildActionEmailText({
            appName: brand.appName,
            headline,
            body,
            buttonLabel: 'Entrar ahora',
            actionUrl: origin,
            footnote,
            supportEmail: brand.supportEmail,
        }),
        html: mail.html,
        attachments: mail.attachments,
    });
    logAuthEmailDelivery('welcome', brand, info);
}

async function sendAccountInvitationEmail(input: {
    email: string;
    inviteUrl: string;
    inviterName: string;
    accountName: string;
    role: 'admin' | 'agent';
    expiresAt: Date;
    origin: string;
}): Promise<boolean> {
    const transporter = getAuthMailerTransporter();
    if (!transporter) return false;

    const brand = await brandForAuthEmail(input.origin);
    const roleLabel = input.role === 'admin' ? 'administrador' : 'agente';
    const inviterName = input.inviterName.trim() || 'Una persona de tu equipo';
    const headline = `${inviterName} te invitó a ${input.accountName}`;
    const body = `${inviterName} quiere que te unas al espacio de trabajo ${input.accountName} en Simple como ${roleLabel}. La invitación está dirigida a ${input.email} y podrás aceptarla al iniciar sesión con ese correo.`;
    const expiresLabel = input.expiresAt.toLocaleDateString('es-CL', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        timeZone: 'America/Santiago',
    });
    const footnote = `Este enlace es personal, está dirigido a ${input.email} y vence el ${expiresLabel}. Si no esperabas esta invitación, puedes ignorar este correo.`;
    const mail = buildAuthActionMail(brand, {
        preheader: `Invitación al espacio de trabajo ${input.accountName}`,
        eyebrow: 'Invitación al equipo',
        headline,
        bodyHtml: `<p style="margin:0;">Hola,</p><p style="margin:12px 0 0;">${escapeHtml(inviterName)} te invita a trabajar en <strong>${escapeHtml(input.accountName)}</strong> como <strong>${roleLabel}</strong>.</p><p style="margin:12px 0 0;">Inicia sesión con <strong>${escapeHtml(input.email)}</strong> para revisar y aceptar la invitación.</p>`,
        buttonLabel: 'Revisar invitación',
        actionUrl: input.inviteUrl,
        footnote,
    });
    const info = await transporter.sendMail({
        from: formatAuthFromAddress(brand),
        to: input.email,
        subject: `${brand.appName}: invitación a ${input.accountName}`,
        text: buildActionEmailText({
            appName: brand.appName,
            headline,
            body,
            buttonLabel: 'Revisar invitación',
            actionUrl: input.inviteUrl,
            footnote,
            supportEmail: brand.supportEmail,
        }),
        html: mail.html,
        attachments: mail.attachments,
    });
    logAuthEmailDelivery('account invitation', brand, info);
    const acceptedRecipients = Array.isArray(info?.accepted)
        ? info.accepted.map((recipient: unknown) => String(recipient).trim().toLowerCase())
        : [];
    return acceptedRecipients.includes(input.email.trim().toLowerCase());
}

async function sendBookingConfirmationEmail(clientEmail: string, data: BookingEmailData & { cancelUrl: string; appUrl: string }): Promise<void> {
    if (await skipAgendaEmail(clientEmail, 'booking-confirmation')) return;
    const transporter = getAuthMailerTransporter();
    if (!transporter) {
        if (isProduction) {
            throw new Error('Booking confirmation email delivery is not configured');
        }
        console.info(`[agenda] Booking confirmation for ${clientEmail}: ${data.cancelUrl}`);
        return;
    }
    const bookingState = getBookingEmailState(data);
    const seriesCount = data.seriesDates && data.seriesDates.length > 1 ? data.seriesDates.length : 0;
    const subject = data.rescheduled
        ? `Nuevo horario de tu cita con ${data.professionalName}`
        : bookingState === 'payment_pending'
            ? `Tu cita con ${data.professionalName} está pendiente de pago`
            : seriesCount > 0
                ? (bookingState === 'approval_pending'
                    ? `Tu solicitud de ${seriesCount} sesiones con ${data.professionalName} fue recibida`
                    : `Tus ${seriesCount} sesiones con ${data.professionalName} están confirmadas`)
                : (bookingState === 'approval_pending'
                    ? `Tu solicitud de cita con ${data.professionalName} fue recibida`
                    : `Tu cita con ${data.professionalName} está confirmada`);

    const dateStr = fmtBookingDateTime(data.startsAt, data.timezone);
    const seriesLines = seriesCount > 0 && data.seriesDates
        ? ['', `Citas agendadas (${seriesCount}):`, ...data.seriesDates.map((d, i) => `  ${i + 1}. ${fmtBookingDateTime(d, data.timezone)}`)]
        : [];
    const paymentTextLines: string[] = [];
    if (bookingState === 'payment_pending' && data.paymentMethods && data.price && parseFloat(data.price) > 0) {
        const amount = data.depositAmount && parseFloat(data.depositAmount) > 0 ? parseFloat(data.depositAmount) : parseFloat(data.price);
        const amountStr = new Intl.NumberFormat('es-CL', { style: 'currency', currency: data.currency || 'CLP', maximumFractionDigits: 0 }).format(amount);
        if (data.paymentMethods.checkoutUrl) {
            paymentTextLines.push('', `Pagar con Mercado Pago (${amountStr}): ${data.paymentMethods.checkoutUrl}`);
        } else if (data.paymentMethods.bankTransferData) {
            const bt = data.paymentMethods.bankTransferData;
            paymentTextLines.push(
                '',
                `Pago por transferencia (${amountStr}):`,
                ...(bt.bank ? [`Banco: ${bt.bank}`] : []),
                ...(bt.accountType ? [`Tipo: ${bt.accountType}`] : []),
                ...(bt.accountNumber ? [`N° cuenta: ${bt.accountNumber}`] : []),
                ...(bt.holderName ? [`Titular: ${bt.holderName}`] : []),
                ...(bt.holderRut ? [`RUT: ${bt.holderRut}`] : []),
                ...(bt.alias ? [`Alias: ${bt.alias}`] : []),
            );
        } else if (data.paymentMethods.paymentLinkUrl) {
            paymentTextLines.push('', `Link de pago (${amountStr}): ${data.paymentMethods.paymentLinkUrl}`);
        } else if (data.paymentMethods.instructions) {
            paymentTextLines.push('', `Instrucciones de pago (${amountStr}): ${data.paymentMethods.instructions}`);
        }
    }
    const textBody = [
        subject,
        '',
        `Fecha y hora: ${dateStr}`,
        data.serviceName ? `Servicio: ${data.serviceName}` : '',
        `Modalidad: ${['presential', 'presencial'].includes(data.modality) ? 'Presencial' : 'Online'}`,
        ...seriesLines,
        ...paymentTextLines,
        bookingState === 'payment_pending' && paymentTextLines.length === 0 ? `Estado y opciones de pago: ${bookingEmailActionUrl(data)}` : '',
        ...(data.policies ? ['', 'Antes de tu cita:', ...bookingPolicyLines(data.policies, bookingPolicyExtra(data)).map((line) => `- ${line}`), ...(data.policies.policiesUrl ? [`Políticas completas: ${data.policies.policiesUrl}`] : [])] : []),
        '',
        `Para cambiar la hora o cancelar: ${data.cancelUrl}`,
        '',
        'SimpleAgenda',
    ].filter(Boolean).join('\n');

    await ensureEmailLogoCache();
    const mail = buildBookingEmailPackage(data);
    await transporter.sendMail({
        from: formatAgendaFromAddress('SimpleAgenda'),
        to: clientEmail,
        subject,
        text: textBody,
        html: mail.html,
        attachments: mail.attachments,
    });
}

async function sendAppointmentReminderEmail(clientEmail: string, data: {
    clientName: string;
    professionalName: string;
    dateLabel: string;
    modality: string;
    meetingUrl?: string | null;
    location?: string | null;
    cancelUrl: string;
    appUrl?: string;
    kind?: '24h' | '30min' | 'manual';
    policies?: BookingEmailPolicies | null;
    price?: string | null;
    currency?: string;
    depositAmount?: string | null;
    paymentMethods?: BookingEmailData['paymentMethods'];
}): Promise<boolean> {
    if (await skipAgendaEmail(clientEmail, 'appointment-reminder')) return false;
    const transporter = getAuthMailerTransporter();
    if (!transporter) {
        if (isProduction) throw new Error('Appointment reminder delivery is not configured');
        console.info(`[agenda] Reminder for ${clientEmail}: ${data.dateLabel}`);
        return false;
    }
    const appUrl = data.appUrl ?? 'https://simpleagenda.app';
    const kind = data.kind ?? '24h';
    const subject = kind === '30min'
        ? `Recordatorio: tu cita con ${data.professionalName} es en 30 minutos`
        : kind === 'manual'
            ? `Recordatorio de tu cita con ${data.professionalName}`
            : `Recordatorio: tu cita con ${data.professionalName} es mañana`;
    const whenLine = kind === '30min'
        ? `Te recordamos que tienes una cita en 30 minutos: ${data.dateLabel}.`
        : kind === 'manual'
            ? `Te recordamos que tienes una cita agendada: ${data.dateLabel}.`
            : `Te recordamos que tienes una cita mañana: ${data.dateLabel}.`;
    const locationLine = data.modality === 'online'
        ? (data.meetingUrl ? `Enlace: ${data.meetingUrl}` : 'Modalidad: Online')
        : (data.location ? `Lugar: ${data.location}` : 'Modalidad: Presencial');
    const paymentTextLines: string[] = [];
    if (data.paymentMethods && data.price && parseFloat(data.price) > 0) {
        const amount = data.depositAmount && parseFloat(data.depositAmount) > 0 ? parseFloat(data.depositAmount) : parseFloat(data.price);
        const amountStr = new Intl.NumberFormat('es-CL', { style: 'currency', currency: data.currency || 'CLP', maximumFractionDigits: 0 }).format(amount);
        if (data.paymentMethods.checkoutUrl) {
            paymentTextLines.push('', `Pagar con Mercado Pago (${amountStr}): ${data.paymentMethods.checkoutUrl}`);
        } else if (data.paymentMethods.bankTransferData) {
            const bt = data.paymentMethods.bankTransferData;
            paymentTextLines.push(
                '',
                `Pago por transferencia (${amountStr}):`,
                ...(bt.bank ? [`Banco: ${bt.bank}`] : []),
                ...(bt.accountType ? [`Tipo: ${bt.accountType}`] : []),
                ...(bt.accountNumber ? [`N° cuenta: ${bt.accountNumber}`] : []),
                ...(bt.holderName ? [`Titular: ${bt.holderName}`] : []),
                ...(bt.holderRut ? [`RUT: ${bt.holderRut}`] : []),
                ...(bt.alias ? [`Alias: ${bt.alias}`] : []),
            );
        } else if (data.paymentMethods.paymentLinkUrl) {
            paymentTextLines.push('', `Link de pago (${amountStr}): ${data.paymentMethods.paymentLinkUrl}`);
        } else if (data.paymentMethods.instructions) {
            paymentTextLines.push('', `Instrucciones de pago (${amountStr}): ${data.paymentMethods.instructions}`);
        }
    }
    const text = [
        subject,
        '',
        `Hola ${data.clientName},`,
        whenLine,
        locationLine,
        ...paymentTextLines,
        ...(data.policies && (kind === '24h' || kind === 'manual') ? ['', ...bookingPolicyLines(data.policies).map((line) => `- ${line}`), ...(data.policies.policiesUrl ? [`Políticas completas: ${data.policies.policiesUrl}`] : [])] : []),
        '',
        data.cancelUrl ? `Para cambiar la hora o cancelar: ${data.cancelUrl}` : '',
        '',
        'SimpleAgenda',
    ].filter(Boolean).join('\n');
    await ensureEmailLogoCache();
    const mail = buildAppointmentReminderEmailPackage({ ...data, appUrl, kind });
    const delivery = await transporter.sendMail({
        from: formatAgendaFromAddress('SimpleAgenda'),
        to: clientEmail,
        subject,
        text,
        html: mail.html,
        attachments: mail.attachments,
    });
    const recipientAccepted = delivery.accepted.some((recipient: string | { address: string }) => {
        const address = typeof recipient === 'string' ? recipient : recipient.address;
        return address.trim().toLowerCase() === clientEmail.trim().toLowerCase();
    });
    if (!recipientAccepted) {
        throw new Error('Appointment reminder recipient was not accepted');
    }
    return true;
}

async function sendAppointmentReviewEmail(clientEmail: string, data: {
    clientName: string;
    professionalName: string;
    reviewUrl: string;
}): Promise<boolean> {
    if (await skipAgendaEmail(clientEmail, 'appointment-review')) return false;
    const transporter = getAuthMailerTransporter();
    if (!transporter) {
        console.info(`[agenda] Review survey for ${clientEmail}: ${data.reviewUrl}`);
        return false;
    }
    const subject = `¿Cómo estuvo tu atención con ${data.professionalName}?`;
    const text = [
        `Hola ${data.clientName},`,
        '',
        `Gracias por tu visita con ${data.professionalName}.`,
        'Tu opinión nos ayuda a mejorar y toma menos de 30 segundos:',
        data.reviewUrl,
        '',
        'SimpleAgenda',
    ].join('\n');
    const html = `
        <div style="font-family:system-ui,-apple-system,sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#111827">
            <h2 style="font-size:18px;margin:0 0 12px">${subject}</h2>
            <p style="font-size:14px;line-height:1.6;margin:0 0 16px">
                Hola ${data.clientName}, gracias por atenderte con <strong>${data.professionalName}</strong>.
                Cuéntanos cómo fue tu experiencia calificando de 1 a 5 estrellas:
            </p>
            <p style="margin:24px 0">
                <a href="${data.reviewUrl}" style="display:inline-block;background:#0d9488;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:10px;font-weight:600;font-size:14px">
                    Calificar atención
                </a>
            </p>
            <p style="font-size:12px;color:#6b7280;margin:0">SimpleAgenda</p>
        </div>
    `;
    const delivery = await transporter.sendMail({
        from: formatAgendaFromAddress('SimpleAgenda'),
        to: clientEmail,
        subject,
        text,
        html,
    });
    return delivery.accepted.length > 0;
}

async function issueEmailVerification(userId: string, email: string, origin: string, returnTo?: string | null): Promise<void> {
    const rawToken = randomBytes(32).toString('hex');
    const now = new Date();
    const expiresAt = new Date(now.getTime() + EMAIL_VERIFICATION_TOKEN_TTL_MS);
    // Un solo enlace vigente: evita tokens huérfanos si el correo falló o se reenvía.
    await db.delete(emailVerificationTokens).where(and(
        eq(emailVerificationTokens.userId, userId),
        isNull(emailVerificationTokens.usedAt),
    ));
    await db.insert(emailVerificationTokens).values({
        userId,
        tokenHash: hashOpaqueToken(rawToken),
        expiresAt,
    });
    try {
        await sendEmailVerificationEmail(
            email,
            buildEmailVerificationUrl(origin, rawToken, returnTo),
            origin,
            userId,
        );
    } catch (error) {
        await db.delete(emailVerificationTokens).where(and(
            eq(emailVerificationTokens.userId, userId),
            eq(emailVerificationTokens.tokenHash, hashOpaqueToken(rawToken)),
            isNull(emailVerificationTokens.usedAt),
        ));
        throw error;
    }
}
export {
    buildPasswordResetUrl,
    hashOpaqueToken,
    isAuthEmailConfigured,
    sendPasswordResetEmail,
    sendEmailVerificationEmail,
    sendPasswordChangedEmail,
    sendWelcomeEmail,
    sendAccountInvitationEmail,
    sendBookingConfirmationEmail,
    sendAppointmentReminderEmail,
    sendAppointmentReviewEmail,
    issueEmailVerification,
};
export type { BookingEmailData };
