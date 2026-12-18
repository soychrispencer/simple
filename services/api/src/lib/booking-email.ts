import { agendaNoShowPolicySentence, bookingTermsFromRecord } from '@simple/utils';
import { getAgendaEmailBrand } from './email-brand.js';
import {
    buildActionEmailPackage,
    buildDetailTableHtml,
    buildInfoBoxHtml,
    buildStatusPillHtml,
    escapeHtml,
    type ActionEmailPackage,
} from './email-template.js';

/** Condiciones que se recuerdan en el correo: plazo para cambiar, regla si no llega y enlace a las políticas. */
export type BookingEmailPolicies = {
    cancellationHours: number;
    /** Solo cuando la cita tiene pago por adelantado (total o abono). */
    noShowSentence: string | null;
    /** Página con las políticas completas del profesional, si las escribió. */
    policiesUrl: string | null;
};

/** Arma las condiciones del correo con la configuración del profesional y el pago de la cita. */
export function bookingEmailPolicies(
    profile: {
        slug?: string | null;
        cancellationHours?: number | null;
        depositNoShowPolicy?: string | null;
        bookingTermsText?: string | null;
        encuadre?: string | null;
    },
    _appUrl: string,
    appointment: { paymentStatus?: string | null; bookingPaymentMethod?: string | null },
): BookingEmailPolicies {
    // Las políticas viven en simpleagenda.app/<slug>/politicas: con dominio propio esa ruta no aplica.
    const policiesBase = ((process.env.AGENDA_APP_URL ?? '').trim() || 'https://simpleagenda.app').replace(/\/$/, '');
    const cancellationHours = Math.max(0, Number(profile.cancellationHours ?? 24));
    const status = appointment.paymentStatus ?? '';
    const paidInAdvance = status === 'pending' || status === 'partial'
        || (status === 'paid' && Boolean(appointment.bookingPaymentMethod) && appointment.bookingPaymentMethod !== 'manual');
    const hasTerms = Boolean(bookingTermsFromRecord(profile)) && Boolean(profile.slug);
    return {
        cancellationHours,
        noShowSentence: paidInAdvance ? agendaNoShowPolicySentence(profile.depositNoShowPolicy ?? 'forfeit', cancellationHours) : null,
        policiesUrl: hasTerms ? `${policiesBase}/${encodeURIComponent(profile.slug as string)}/politicas` : null,
    };
}

/** Líneas cortas de condiciones (para el texto plano y el HTML). */
export function bookingPolicyLines(policies: BookingEmailPolicies, extra: string[] = []): string[] {
    return [
        policies.cancellationHours > 0
            ? `Puedes cambiar la hora o cancelar hasta ${policies.cancellationHours} h antes, desde el enlace de este correo.`
            : 'Puedes cambiar la hora o cancelar desde el enlace de este correo.',
        ...(policies.noShowSentence ? [policies.noShowSentence] : []),
        ...extra,
    ];
}

function buildPoliciesBoxHtml(policies: BookingEmailPolicies, accent: string, extra: string[] = []): string {
    const items = bookingPolicyLines(policies, extra)
        .map((line) => `<li style="margin:0 0 6px;">${escapeHtml(line)}</li>`)
        .join('');
    const link = policies.policiesUrl
        ? `<p style="margin:8px 0 0;"><a href="${escapeHtml(policies.policiesUrl)}" style="color:${accent};font-weight:600;">Ver políticas completas</a></p>`
        : '';
    return buildInfoBoxHtml({
        title: 'Antes de tu cita',
        tone: 'blue',
        bodyHtml: `<ul style="margin:0;padding-left:18px;">${items}</ul>${link}`,
    });
}

export type BookingEmailData = {
    appointmentId: string;
    clientName: string;
    professionalName: string;
    slug: string;
    serviceName: string | null;
    startsAt: Date;
    endsAt: Date;
    durationMinutes: number;
    modality: string;
    price: string | null;
    currency: string;
    /** Abono pedido al reservar (si se pidió solo una parte del precio). */
    depositAmount?: string | null;
    meetingUrl?: string | null;
    location?: string | null;
    timezone: string;
    status: string;
    paymentStatus?: string;
    rescheduled?: boolean;
    seriesDates?: Date[] | null;
    seriesFrequency?: 'weekly' | 'biweekly' | 'monthly' | null;
    paymentMethods?: {
        requiresAdvancePayment: boolean;
        mpConnected: boolean;
        paymentLinkUrl: string | null;
        bankTransferData: Record<string, string> | null;
        checkoutUrl?: string | null;
        instructions?: string | null;
    } | null;
    policies?: BookingEmailPolicies | null;
};

export function fmtBookingDateTime(date: Date, timezone: string): string {
    return date.toLocaleString('es-CL', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
        timeZone: timezone,
    });
}

export function getBookingEmailState(data: BookingEmailData) {
    if (data.paymentStatus === 'pending') return 'payment_pending';
    if (data.status === 'pending') return 'approval_pending';
    return 'confirmed';
}

export function bookingEmailActionUrl(data: BookingEmailData & { appUrl: string }) {
    if (getBookingEmailState(data) !== 'payment_pending' || !data.slug) return data.appUrl;
    const url = new URL(encodeURIComponent(data.slug), `${data.appUrl.replace(/\/$/, '')}/`);
    url.searchParams.set('payment', 'pending');
    url.searchParams.set('appt', data.appointmentId);
    return url.href;
}

/** Línea del abono: cuánto se pagó y que el resto va en la cita. */
export function bookingPolicyExtra(data: Pick<BookingEmailData, 'depositAmount' | 'price' | 'currency'>): string[] {
    const deposit = data.depositAmount ? parseFloat(data.depositAmount) : 0;
    const price = data.price ? parseFloat(data.price) : 0;
    if (!(deposit > 0) || !(price > deposit)) return [];
    const fmt = (n: number) => new Intl.NumberFormat('es-CL', { style: 'currency', currency: data.currency || 'CLP', maximumFractionDigits: 0 }).format(n);
    return [`El abono es de ${fmt(deposit)}; el resto (${fmt(price - deposit)}) se paga en la cita.`];
}

function formatMoneyLabel(raw: string | null | undefined, currency = 'CLP'): string | null {
    if (!raw) return null;
    const parsed = parseFloat(raw);
    if (!(parsed > 0)) return null;
    return new Intl.NumberFormat('es-CL', { style: 'currency', currency: currency || 'CLP', maximumFractionDigits: 0 }).format(parsed);
}

function buildPaymentInstructionsBoxHtml(
    data: Pick<BookingEmailData, 'price' | 'currency' | 'depositAmount' | 'paymentMethods'>,
    accent: string,
): string {
    if (!data.paymentMethods) return '';
    const priceStr = formatMoneyLabel(data.price, data.currency);
    const depositStr = formatMoneyLabel(data.depositAmount, data.currency);
    const advanceStr = depositStr ?? priceStr;
    if (!advanceStr) return '';

    if (data.paymentMethods.checkoutUrl) {
        return buildInfoBoxHtml({
            title: depositStr ? 'Abono para confirmar tu hora' : 'Pago anticipado requerido',
            tone: 'amber',
            bodyHtml: `${depositStr ? 'El abono' : 'El anticipo'} es de <strong>${escapeHtml(advanceStr)}</strong>.<br/><br/><a href="${escapeHtml(data.paymentMethods.checkoutUrl)}" style="display:inline-block;padding:10px 16px;border-radius:10px;background:${accent};color:#fff;text-decoration:none;font-weight:700;">Pagar ahora</a>`,
        });
    }
    if (data.paymentMethods.bankTransferData) {
        const bt = data.paymentMethods.bankTransferData;
        return buildInfoBoxHtml({
            title: 'Pago por transferencia',
            tone: 'green',
            bodyHtml: `${depositStr ? 'Abono' : 'Monto'}: <strong>${escapeHtml(advanceStr)}</strong><br/>Banco: ${escapeHtml(bt.bank ?? '')}<br/>Tipo: ${escapeHtml(bt.accountType ?? '')}<br/>N° cuenta: ${escapeHtml(bt.accountNumber ?? '')}<br/>Titular: ${escapeHtml(bt.holderName ?? '')}<br/>RUT: ${escapeHtml(bt.holderRut ?? '')}${bt.alias ? `<br/>Alias: ${escapeHtml(bt.alias)}` : ''}`,
        });
    }
    if (data.paymentMethods.paymentLinkUrl) {
        return buildInfoBoxHtml({
            title: depositStr ? 'Abono para confirmar tu hora' : 'Pago anticipado requerido',
            tone: 'amber',
            bodyHtml: `${depositStr ? 'Abono' : 'Monto'}: <strong>${escapeHtml(advanceStr)}</strong><br/><br/><a href="${escapeHtml(data.paymentMethods.paymentLinkUrl)}" style="display:inline-block;padding:10px 16px;border-radius:10px;background:${accent};color:#fff;text-decoration:none;font-weight:700;">Ir al link de pago</a>`,
        });
    }
    if (data.paymentMethods.instructions) {
        return buildInfoBoxHtml({
            title: 'Instrucciones de pago',
            tone: 'amber',
            bodyHtml: escapeHtml(data.paymentMethods.instructions),
        });
    }
    return '';
}

function toGcalTimestamp(d: Date): string {
    return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

export function buildGoogleCalendarAddUrl(data: {
    title: string;
    startsAt: Date;
    endsAt: Date;
    location?: string | null;
    details?: string | null;
}): string {
    const params = new URLSearchParams({
        action: 'TEMPLATE',
        text: data.title,
        dates: `${toGcalTimestamp(data.startsAt)}/${toGcalTimestamp(data.endsAt)}`,
    });
    if (data.location?.trim()) params.set('location', data.location.trim());
    if (data.details?.trim()) params.set('details', data.details.trim());
    return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function buildBookingEmailPackage(
    data: BookingEmailData & { cancelUrl: string; appUrl: string },
): ActionEmailPackage {
    const brand = getAgendaEmailBrand();
    const state = getBookingEmailState(data);
    const isConfirmed = state === 'confirmed';
    const label = state === 'payment_pending' ? 'Pendiente de pago'
        : state === 'approval_pending' ? 'Pendiente de aprobación'
        : 'Confirmada';
    const text = state === 'payment_pending' ? 'Tu cita está pendiente de pago. Completa el anticipo para continuar.'
        : state === 'approval_pending' ? 'Recibimos tu solicitud y el profesional la revisará pronto.'
        : 'Tu cita está confirmada. Te esperamos.';
    const dateStr = fmtBookingDateTime(data.startsAt, data.timezone);
    const durationStr = data.durationMinutes >= 60
        ? `${Math.floor(data.durationMinutes / 60)}h${data.durationMinutes % 60 ? ` ${data.durationMinutes % 60}min` : ''}`
        : `${data.durationMinutes} min`;
    const isInPerson = data.modality === 'presential' || data.modality === 'presencial';
    const modalityStr = isInPerson ? 'Presencial' : 'Online (videollamada)';
    const priceStr = data.price && parseFloat(data.price) > 0
        ? new Intl.NumberFormat('es-CL', { style: 'currency', currency: data.currency || 'CLP', maximumFractionDigits: 0 }).format(parseFloat(data.price))
        : null;
    const depositStr = data.depositAmount && parseFloat(data.depositAmount) > 0
        ? new Intl.NumberFormat('es-CL', { style: 'currency', currency: data.currency || 'CLP', maximumFractionDigits: 0 }).format(parseFloat(data.depositAmount))
        : null;
    // Lo que se paga ahora: el abono si lo hay; si no, el total.
    const advanceStr = depositStr ?? priceStr;

    const detailRows = [
        { label: 'Fecha y hora', value: dateStr },
        ...(data.serviceName
            ? [{ label: 'Servicio', value: `${data.serviceName} · ${durationStr}` }]
            : [{ label: 'Duración', value: durationStr }]),
        {
            label: 'Modalidad',
            value: `${modalityStr}${data.location ? ` · ${data.location}` : ''}`,
        },
        ...(priceStr ? [{ label: 'Precio', value: priceStr }] : []),
        ...(depositStr && priceStr ? [{ label: 'Abono', value: `${depositStr} (el resto se paga en la cita)` }] : []),
    ];

    let extraHtml = `<div style="margin-bottom:16px;">${buildStatusPillHtml(label, isConfirmed ? 'success' : 'warning')}</div>`;
    extraHtml += buildDetailTableHtml(detailRows);

    if (!isInPerson && data.meetingUrl && isConfirmed) {
        extraHtml += buildInfoBoxHtml({
            title: 'Enlace de videollamada',
            tone: 'blue',
            bodyHtml: `<a href="${escapeHtml(data.meetingUrl)}" style="color:#1d4ed8;word-break:break-all;">${escapeHtml(data.meetingUrl)}</a>`,
        });
    }

    const seriesDates = data.seriesDates ?? null;
    if (seriesDates && seriesDates.length > 1) {
        const freqLabel = data.seriesFrequency === 'weekly' ? 'semanal'
            : data.seriesFrequency === 'biweekly' ? 'quincenal'
            : data.seriesFrequency === 'monthly' ? 'mensual'
            : 'recurrente';
        const list = seriesDates
            .map((d, i) => `<li style="margin:0 0 6px;">${i + 1}. ${escapeHtml(fmtBookingDateTime(d, data.timezone))}</li>`)
            .join('');
        extraHtml += buildInfoBoxHtml({
            title: `Cita ${freqLabel} · ${seriesDates.length} sesiones`,
            tone: 'blue',
            bodyHtml: `<ul style="margin:0;padding-left:18px;">${list}</ul>`,
        });
    }

    if (state === 'payment_pending' && data.paymentMethods && advanceStr) {
        extraHtml += buildPaymentInstructionsBoxHtml(data, brand.accent);
    }

    if (data.policies && data.status !== 'cancelled') {
        extraHtml += buildPoliciesBoxHtml(data.policies, brand.accent, bookingPolicyExtra(data));
    }

    const gcalUrl = buildGoogleCalendarAddUrl({
        title: data.serviceName ? `${data.serviceName} con ${data.professionalName}` : `Cita con ${data.professionalName}`,
        startsAt: data.startsAt,
        endsAt: data.endsAt,
        location: isInPerson ? (data.location ?? null) : (data.meetingUrl ?? 'Online'),
        details: data.cancelUrl ? `Gestionar mi cita: ${data.cancelUrl}` : null,
    });
    extraHtml += `<p style="margin:20px 0 0;font-size:13px;color:#64748b;"><a href="${escapeHtml(gcalUrl)}" style="color:${brand.accent};font-weight:600;">Agregar a Google Calendar</a> &nbsp;·&nbsp; <a href="${escapeHtml(data.cancelUrl)}" style="color:${brand.accent};font-weight:600;">Gestionar mi cita (cambiar hora o cancelar)</a></p>`;

    return buildActionEmailPackage({
        brand,
        preheader: data.rescheduled ? 'Nuevo horario de tu cita' : label,
        eyebrow: 'Agenda',
        headline: data.rescheduled ? `Reprogramaste tu cita con ${data.professionalName}` : `Tu cita con ${data.professionalName}`,
        bodyHtml: `<p style="margin:0 0 16px;">${escapeHtml(text)}</p>`,
        buttonLabel: state === 'payment_pending' ? 'Ver estado del pago' : 'Ver en SimpleAgenda',
        actionUrl: bookingEmailActionUrl(data),
        footnote: `Dudas sobre la cita: contacta a ${data.professionalName}.`,
        extraHtml,
    });
}

export type AppointmentReminderKind = '24h' | '30min' | 'manual';

export function buildAppointmentReminderEmailPackage(data: {
    clientName: string;
    professionalName: string;
    dateLabel: string;
    modality: string;
    meetingUrl?: string | null;
    location?: string | null;
    cancelUrl: string;
    appUrl: string;
    kind?: AppointmentReminderKind;
    policies?: BookingEmailPolicies | null;
    price?: string | null;
    currency?: string;
    depositAmount?: string | null;
    paymentMethods?: BookingEmailData['paymentMethods'];
}): ActionEmailPackage {
    const brand = getAgendaEmailBrand();
    const kind = data.kind ?? '24h';
    const isSoon = kind === '30min';
    const isManual = kind === 'manual';
    const locationLine = data.modality === 'online'
        ? (data.meetingUrl ? `Enlace: ${data.meetingUrl}` : 'Modalidad: Online')
        : (data.location ? `Lugar: ${data.location}` : 'Modalidad: Presencial');

    let extraHtml = buildDetailTableHtml([
        { label: 'Profesional', value: data.professionalName },
        { label: 'Cuándo', value: data.dateLabel },
        { label: 'Detalle', value: locationLine },
    ]);
    if (data.paymentMethods) {
        extraHtml += buildPaymentInstructionsBoxHtml({
            price: data.price ?? null,
            currency: data.currency ?? 'CLP',
            depositAmount: data.depositAmount ?? null,
            paymentMethods: data.paymentMethods,
        }, brand.accent);
    }
    if (data.policies && (kind === '24h' || kind === 'manual')) {
        extraHtml += buildPoliciesBoxHtml(data.policies, brand.accent);
    }
    if (data.cancelUrl) {
        extraHtml += `<p style="margin:16px 0 0;font-size:13px;color:#64748b;"><a href="${escapeHtml(data.cancelUrl)}" style="color:${brand.accent};font-weight:600;">Cambiar hora o cancelar</a></p>`;
    }

    return buildActionEmailPackage({
        brand,
        preheader: isSoon
            ? `Recordatorio: cita en ~30 min con ${data.professionalName}`
            : isManual
                ? `Recordatorio: tu cita con ${data.professionalName} (${data.dateLabel})`
                : `Recordatorio: cita mañana con ${data.professionalName}`,
        eyebrow: 'Recordatorio',
        headline: isSoon
            ? 'Tu cita es en 30 minutos'
            : isManual
                ? 'Recordatorio de tu cita'
                : 'Tu cita es mañana',
        bodyHtml: `<p style="margin:0;">Hola ${escapeHtml(data.clientName)}, te recordamos que tienes una cita programada.</p>`,
        buttonLabel: 'Ver detalle',
        actionUrl: data.cancelUrl || data.appUrl,
        footnote: 'Si ya no puedes asistir, cambia la hora o cancela con anticipación.',
        extraHtml,
    });
}

export function buildAppointmentReminderEmailHtml(data: Parameters<typeof buildAppointmentReminderEmailPackage>[0]): string {
    return buildAppointmentReminderEmailPackage(data).html;
}
