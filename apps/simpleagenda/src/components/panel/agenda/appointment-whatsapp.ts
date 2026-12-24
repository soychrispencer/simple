import type { AgendaAppointment, AgendaProfile } from '@/lib/agenda-api';
import {
    buildAppointmentCancellationWaMessage,
    buildAppointmentConfirmationWaMessage,
    buildAppointmentReminderWaMessage,
    buildWhatsAppClickUrl,
    formatAppointmentWhenLabel,
    resolveClientWhatsAppPhone,
} from '@/lib/whatsapp-click';
import { buildPendingPaymentWaInstructions, DEFAULT_TIMEZONE, isOpenAppointment } from './agenda-helpers';

export type AppointmentWhatsApp = ReturnType<typeof appointmentWhatsApp>;

/** WhatsApp manual: enlaces con el mensaje listo para el recordatorio, la confirmación y la cancelación. */
export function appointmentWhatsApp(appt: AgendaAppointment, profile: AgendaProfile | null, clientWord: string) {
    const phone = resolveClientWhatsAppPhone(appt.client?.whatsapp, appt.clientPhone ?? appt.client?.phone);
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://simpleagenda.app';
    const base = {
        clientFirstName: appt.client?.firstName ?? appt.clientName?.split(/\s+/)[0] ?? 'hola',
        professionalName: profile?.displayName ?? 'tu profesional',
        whenLabel: formatAppointmentWhenLabel(appt.startsAt, profile?.timezone ?? DEFAULT_TIMEZONE),
    };
    const message = {
        ...base,
        modality: appt.modality,
        meetingUrl: appt.meetingUrl,
        location: appt.location,
        cancelUrl: profile?.slug
            ? `${origin}/mi-cita?appt=${encodeURIComponent(appt.id)}&slug=${encodeURIComponent(profile.slug)}`
            : null,
    };
    const items: Array<{ label: string; message: string }> = [];
    if (phone && isOpenAppointment(appt)) {
        items.push({ label: 'Confirmar por WhatsApp', message: buildAppointmentConfirmationWaMessage(message) });
    }
    if (phone && appt.status !== 'cancelled') {
        items.push({
            label: 'Avisar cancelación por WhatsApp',
            message: buildAppointmentCancellationWaMessage({
                ...base,
                reason: appt.cancellationReason,
                rebookUrl: profile?.slug ? `${origin}/${profile.slug}` : null,
            }),
        });
    }
    let status = 'Sin recordatorio enviado por WhatsApp';
    if (appt.clientConfirmedVia === 'whatsapp') status = 'Confirmada por WhatsApp';
    else if (appt.whatsappReminderSentAt) status = 'Recordatorio enviado por WhatsApp';
    else if (!phone) status = `Sin WhatsApp: agrégalo en la ficha del ${clientWord}`;

    return {
        phone,
        status,
        items,
        reminderUrl: buildWhatsAppClickUrl(phone, buildAppointmentReminderWaMessage({
            ...message,
            paymentInstructions: buildPendingPaymentWaInstructions(appt, profile),
        })),
    };
}
