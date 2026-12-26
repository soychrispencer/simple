import { agendaNoShowPolicySentence, bookingTermsFromRecord } from '@simple/utils';
import { getEmailBrandProfileForVertical } from './email-brand.js';
import {
    buildActionEmailPackage,
    buildDetailTableHtml,
    buildInfoBoxHtml,
    capitalize,
    emailLinkHtml,
    emailListHtml,
    emailParagraphs,
    escapeHtml,
    type ActionEmailPackage,
    type EmailHighlight,
    type EmailLink,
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

function buildPoliciesBoxHtml(policies: BookingEmailPolicies, extra: string[] = []): string {
    const link = policies.policiesUrl ? emailLinkHtml('Ver políticas completas', policies.policiesUrl) : '';
    return buildInfoBoxHtml({
        title: 'Antes de tu cita',
        bodyHtml: emailListHtml(bookingPolicyLines(policies, extra).map(escapeHtml)) + link,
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

type AdvancePayment = {
    /** Datos para pagar sin salir del correo (transferencia o instrucciones). */
    boxHtml: string;
    /** Enlace para pagar: pasa a ser el botón del correo. */
    action: EmailLink | null;
};

function describeAdvancePayment(data: Pick<BookingEmailData, 'price' | 'currency' | 'depositAmount' | 'paymentMethods'>): AdvancePayment {
    const none: AdvancePayment = { boxHtml: '', action: null };
    const methods = data.paymentMethods;
    const depositStr = formatMoneyLabel(data.depositAmount, data.currency);
    const amount = depositStr ?? formatMoneyLabel(data.price, data.currency);
    if (!methods || !amount) return none;

    const payUrl = methods.checkoutUrl || (methods.bankTransferData ? null : methods.paymentLinkUrl);
    if (payUrl) return { boxHtml: '', action: { label: `${depositStr ? 'Pagar abono de' : 'Pagar'} ${amount}`, url: payUrl } };

    if (methods.bankTransferData) {
        const bank = methods.bankTransferData;
        const rows = [
            [depositStr ? 'Abono' : 'Monto', amount],
            ['Banco', bank.bank],
            ['Tipo de cuenta', bank.accountType],
            ['N° de cuenta', bank.accountNumber],
            ['Titular', bank.holderName],
            ['RUT', bank.holderRut],
            ['Alias', bank.alias],
        ].flatMap(([label, value]) => (label && value ? [{ label, value }] : []));
        return { boxHtml: buildDetailTableHtml(rows, { title: 'Pago por transferencia' }), action: null };
    }
    if (methods.instructions) {
        return { boxHtml: buildInfoBoxHtml({ title: `Cómo pagar ${amount}`, bodyHtml: escapeHtml(methods.instructions) }), action: null };
    }
    return none;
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
    const state = getBookingEmailState(data);
    const label = state === 'payment_pending' ? 'Pendiente de pago'
        : state === 'approval_pending' ? 'Pendiente de aprobación'
        : 'Cita confirmada';
    const text = state === 'payment_pending' ? 'Tu cita está pendiente de pago. Completa el anticipo para continuar.'
        : state === 'approval_pending' ? 'Recibimos tu solicitud y el profesional la revisará pronto.'
        : 'Tu cita está confirmada. Te esperamos.';
    const durationStr = data.durationMinutes >= 60
        ? `${Math.floor(data.durationMinutes / 60)} h${data.durationMinutes % 60 ? ` ${data.durationMinutes % 60} min` : ''}`
        : `${data.durationMinutes} min`;
    const isInPerson = data.modality === 'presential' || data.modality === 'presencial';
    const priceStr = formatMoneyLabel(data.price, data.currency);
    const depositStr = formatMoneyLabel(data.depositAmount, data.currency);

    let detailsHtml = buildDetailTableHtml([
        { label: 'Profesional', value: data.professionalName },
        ...(data.serviceName ? [{ label: 'Servicio', value: data.serviceName }] : []),
        { label: 'Modalidad', value: isInPerson ? 'Presencial' : 'Online (videollamada)' },
        ...(data.location ? [{ label: 'Lugar', value: data.location }] : []),
        ...(priceStr ? [{ label: 'Precio', value: priceStr }] : []),
        ...(depositStr && priceStr ? [{ label: 'Abono', value: `${depositStr} (el resto se paga en la cita)` }] : []),
    ]);

    if (!isInPerson && data.meetingUrl && state === 'confirmed') {
        detailsHtml += buildInfoBoxHtml({
            title: 'Enlace de la videollamada',
            bodyHtml: emailLinkHtml(data.meetingUrl, data.meetingUrl),
        });
    }

    const seriesDates = data.seriesDates ?? null;
    if (seriesDates && seriesDates.length > 1) {
        const freqLabel = data.seriesFrequency === 'weekly' ? 'semanal'
            : data.seriesFrequency === 'biweekly' ? 'quincenal'
            : data.seriesFrequency === 'monthly' ? 'mensual'
            : 'recurrente';
        detailsHtml += buildInfoBoxHtml({
            title: `Cita ${freqLabel} · ${seriesDates.length} sesiones`,
            bodyHtml: emailListHtml(seriesDates.map((date) => escapeHtml(fmtBookingDateTime(date, data.timezone)))),
        });
    }

    const payment = state === 'payment_pending' ? describeAdvancePayment(data) : { boxHtml: '', action: null };
    detailsHtml += payment.boxHtml;
    if (data.policies && data.status !== 'cancelled') {
        detailsHtml += buildPoliciesBoxHtml(data.policies, bookingPolicyExtra(data));
    }

    const gcalUrl = buildGoogleCalendarAddUrl({
        title: data.serviceName ? `${data.serviceName} con ${data.professionalName}` : `Cita con ${data.professionalName}`,
        startsAt: data.startsAt,
        endsAt: data.endsAt,
        location: isInPerson ? (data.location ?? null) : (data.meetingUrl ?? 'Online'),
        details: data.cancelUrl ? `Gestionar mi cita: ${data.cancelUrl}` : null,
    });
    const manage: EmailLink = { label: 'Cambiar hora o cancelar', url: data.cancelUrl || data.appUrl };
    const status: EmailLink = { label: 'Ver estado del pago', url: bookingEmailActionUrl(data) };
    const main = state === 'payment_pending' ? (payment.action ?? status) : { label: 'Ver mi cita', url: manage.url };

    return buildActionEmailPackage({
        brand: getEmailBrandProfileForVertical('agenda'),
        preheader: data.rescheduled ? 'Nuevo horario de tu cita' : label,
        eyebrow: label,
        headline: data.rescheduled ? `Reprogramaste tu cita con ${data.professionalName}` : `Tu cita con ${data.professionalName}`,
        bodyHtml: emailParagraphs(text),
        highlight: bookingHighlight(data.startsAt, data.timezone, durationStr),
        detailsHtml,
        buttonLabel: main.label,
        actionUrl: main.url,
        links: [
            { label: 'Agregar a Google Calendar', url: gcalUrl },
            ...(payment.action ? [status] : []),
            manage,
        ],
        footnote: `Si tienes dudas sobre la cita, contacta a ${data.professionalName}.`,
    });
}

/** «Martes 1 de diciembre, 11:00 h» en grande y la duración debajo. */
function bookingHighlight(startsAt: Date, timezone: string, duration: string): EmailHighlight {
    const day = startsAt.toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long', timeZone: timezone }).replace(',', '');
    const time = startsAt.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: timezone });
    return { label: 'Fecha y hora', value: `${capitalize(day)}, ${time} h`, detail: duration };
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
    const kind = data.kind ?? '24h';
    const isSoon = kind === '30min';
    const isManual = kind === 'manual';
    const isOnline = data.modality === 'online';

    const payment = describeAdvancePayment({
        price: data.price ?? null,
        currency: data.currency ?? 'CLP',
        depositAmount: data.depositAmount ?? null,
        paymentMethods: data.paymentMethods,
    });
    let detailsHtml = buildDetailTableHtml([
        { label: 'Profesional', value: data.professionalName },
        { label: 'Modalidad', value: isOnline ? 'Online (videollamada)' : 'Presencial' },
        ...(!isOnline && data.location ? [{ label: 'Lugar', value: data.location }] : []),
    ]);
    if (isOnline && data.meetingUrl) {
        detailsHtml += buildInfoBoxHtml({ title: 'Enlace de la videollamada', bodyHtml: emailLinkHtml(data.meetingUrl, data.meetingUrl) });
    }
    detailsHtml += payment.boxHtml;
    if (data.policies && !isSoon) detailsHtml += buildPoliciesBoxHtml(data.policies);

    const manage: EmailLink = { label: 'Cambiar hora o cancelar', url: data.cancelUrl || data.appUrl };
    const join: EmailLink | null = isSoon && isOnline && data.meetingUrl ? { label: 'Entrar a la videollamada', url: data.meetingUrl } : null;
    const main = join ?? payment.action ?? { label: 'Ver mi cita', url: manage.url };

    return buildActionEmailPackage({
        brand: getEmailBrandProfileForVertical('agenda'),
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
        bodyHtml: emailParagraphs(`Hola ${data.clientName}, te recordamos que tienes una cita programada.`),
        highlight: { label: 'Fecha y hora', value: capitalize(data.dateLabel) },
        detailsHtml,
        buttonLabel: main.label,
        actionUrl: main.url,
        links: [...(join && payment.action ? [payment.action] : []), manage],
        footnote: 'Si ya no puedes asistir, cambia la hora o cancela con anticipación.',
    });
}
