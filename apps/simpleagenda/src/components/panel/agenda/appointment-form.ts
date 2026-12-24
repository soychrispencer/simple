import type { Dispatch, SetStateAction } from 'react';
import type { AgendaLocation, AgendaProfile, AgendaService } from '@/lib/agenda-api';
import { defaultAppointmentModality, defaultManualPaymentMethod, defaultPresentialLocation, isoDateInput, type ManualPaymentMethod } from './agenda-helpers';

export type AppointmentForm = {
    clientId: string;
    clientName: string;
    clientEmail: string;
    clientPhone: string;
    serviceId: string;
    startsAt: string;
    durationMinutes: number;
    modality: string;
    location: string;
    price: string;
    bookingPaymentMethod: ManualPaymentMethod;
    whatsappReminderOptIn: boolean;
    internalNotes: string;
    recurrenceFrequency: 'none' | 'weekly' | 'biweekly' | 'monthly';
    recurrenceCount: number;
    clientPackId: string;
};

export type SetAppointmentForm = Dispatch<SetStateAction<AppointmentForm>>;

export function newAppointmentForm(options: {
    start?: Date;
    service?: AgendaService;
    locations: AgendaLocation[];
    profile: AgendaProfile | null;
}): AppointmentForm {
    const { start = new Date(), service, locations, profile } = options;
    const modality = defaultAppointmentModality(service);
    return {
        clientId: '',
        clientName: '',
        clientEmail: '',
        clientPhone: '',
        serviceId: service?.id ?? '',
        startsAt: isoDateInput(start),
        durationMinutes: service?.durationMinutes ?? 50,
        modality,
        location: modality === 'presential' ? defaultPresentialLocation(locations) : '',
        price: service?.price ?? '',
        bookingPaymentMethod: defaultManualPaymentMethod(profile),
        whatsappReminderOptIn: Boolean(profile?.whatsappRemindersEnabled !== false && (profile?.whatsappQuota?.remaining ?? 0) > 0),
        internalNotes: '',
        recurrenceFrequency: 'none',
        recurrenceCount: 1,
        clientPackId: '',
    };
}

/** Cambia el servicio y propone su duración, precio y modalidad. */
export function withService(form: AppointmentForm, serviceId: string, services: AgendaService[], locations: AgendaLocation[]): AppointmentForm {
    const service = services.find((item) => item.id === serviceId);
    const modality = service ? defaultAppointmentModality(service) : form.modality;
    return {
        ...form,
        serviceId,
        durationMinutes: service?.durationMinutes ?? form.durationMinutes,
        price: service?.price ?? '',
        modality,
        location: modality === 'presential' ? (form.location || defaultPresentialLocation(locations)) : '',
    };
}
