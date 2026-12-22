import { describe, expect, it } from 'vitest';
import { bookingEmailActionUrl, bookingEmailPolicies, bookingPolicyLines, buildAppointmentReminderEmailPackage, buildBookingEmailPackage, getBookingEmailState, type BookingEmailData } from './booking-email.js';

const booking: BookingEmailData & { appUrl: string; cancelUrl: string } = {
    appointmentId: '8a5ec04c-ad3d-4b20-9e80-6f06c5c7ae02',
    clientName: 'Cliente de prueba',
    professionalName: 'Agenda de prueba',
    slug: 'agenda-de-prueba',
    serviceName: 'Consulta inicial',
    startsAt: new Date('2026-12-01T14:00:00Z'),
    endsAt: new Date('2026-12-01T14:30:00Z'),
    durationMinutes: 30,
    modality: 'presential',
    price: '10000',
    currency: 'CLP',
    timezone: 'America/Santiago',
    status: 'confirmed',
    appUrl: 'https://simpleagenda.app',
    cancelUrl: 'https://simpleagenda.app/cancelar',
};

describe('comprobantes de citas', () => {
    it('conserva como pendiente el anticipo de una cita con aprobación automática', () => {
        const pending = { ...booking, paymentStatus: 'pending' };
        expect(getBookingEmailState(pending)).toBe('payment_pending');
        expect(buildBookingEmailPackage(pending).html).toContain('Pendiente de pago');
        const url = new URL(bookingEmailActionUrl(pending));
        expect(url.pathname).toBe('/agenda-de-prueba');
        expect(url.searchParams.get('appt')).toBe(booking.appointmentId);
    });

    it('un pago recibido conserva la aprobación manual pendiente', () => {
        const paid = { ...booking, status: 'pending', paymentStatus: 'paid' };
        expect(getBookingEmailState(paid)).toBe('approval_pending');
        expect(buildBookingEmailPackage(paid).html).toContain('Pendiente de aprobación');
        expect(bookingEmailActionUrl(paid)).toBe(booking.appUrl);
    });

    it('informa el nuevo horario al mover la cita', () => {
        const moved = { ...booking, paymentStatus: 'paid', rescheduled: true };
        const { html } = buildBookingEmailPackage(moved);
        expect(html).toContain('Reprogramaste tu cita con Agenda de prueba');
        expect(html).toContain('Presencial');
    });
});

describe('condiciones en el correo de la reserva', () => {
    const profile = { slug: 'agenda-de-prueba', cancellationHours: 24, depositNoShowPolicy: 'keep:50', bookingTermsText: 'Llega 5 minutos antes.' };

    it('incluye plazo, regla de inasistencia, abono y enlace a las políticas', () => {
        const policies = bookingEmailPolicies(profile, 'https://otro-dominio.cl', { paymentStatus: 'partial', bookingPaymentMethod: 'transfer' });
        expect(policies.policiesUrl).toBe('https://simpleagenda.app/agenda-de-prueba/politicas');
        const html = buildBookingEmailPackage({ ...booking, depositAmount: '3000', paymentStatus: 'partial', policies }).html;
        expect(html).toContain('Antes de tu cita');
        expect(html).toContain('hasta 24 h antes');
        expect(html).toContain('se te devuelve el 50% de lo pagado');
        expect(html).toContain('El abono es de $3.000; el resto ($7.000) se paga en la cita.');
        expect(html).toContain('/agenda-de-prueba/politicas');
    });

    it('sin pago anticipado no menciona la regla de inasistencia ni enlaza políticas vacías', () => {
        const policies = bookingEmailPolicies({ ...profile, bookingTermsText: null }, 'https://simpleagenda.app', { paymentStatus: 'not_required' });
        expect(policies.noShowSentence).toBeNull();
        expect(policies.policiesUrl).toBeNull();
        expect(bookingPolicyLines(policies)).toEqual(['Puedes cambiar la hora o cancelar hasta 24 h antes, desde el enlace de este correo.']);
    });

    it('el recordatorio manual usa un encabezado genérico e incluye políticas', () => {
        const policies = bookingEmailPolicies(profile, 'https://simpleagenda.app', { paymentStatus: 'not_required' });
        const { html } = buildAppointmentReminderEmailPackage({
            clientName: 'Cliente de prueba',
            professionalName: 'Agenda de prueba',
            dateLabel: 'jueves 24 de diciembre a las 10:00',
            modality: 'online',
            meetingUrl: 'https://meet.google.com/abc-defg-hij',
            cancelUrl: 'https://simpleagenda.app/mi-cita?appt=123&slug=agenda-de-prueba',
            appUrl: 'https://simpleagenda.app',
            kind: 'manual',
            policies,
        });
        expect(html).toContain('Recordatorio de tu cita');
        expect(html).not.toContain('Tu cita es mañana');
        expect(html).toContain('jueves 24 de diciembre a las 10:00');
        expect(html).toContain('Antes de tu cita');
    });

    it('el recordatorio manual incluye los datos de transferencia cuando el pago está pendiente', () => {
        const { html } = buildAppointmentReminderEmailPackage({
            clientName: 'Cliente de prueba',
            professionalName: 'Vibeca',
            dateLabel: 'jueves 24 de diciembre a las 10:00',
            modality: 'presential',
            location: 'Consulta Centro',
            cancelUrl: 'https://simpleagenda.app/mi-cita?appt=123&slug=vibeca',
            appUrl: 'https://simpleagenda.app',
            kind: 'manual',
            price: '35000',
            currency: 'CLP',
            paymentMethods: {
                requiresAdvancePayment: true,
                mpConnected: false,
                paymentLinkUrl: null,
                bankTransferData: {
                    bank: 'Banco de Chile',
                    accountType: 'Cuenta Corriente',
                    accountNumber: '12345678',
                    holderName: 'Vibeca SpA',
                    holderRut: '77.123.456-7',
                },
            },
        });
        expect(html).toContain('Pago por transferencia');
        expect(html).toContain('Banco de Chile');
        expect(html).toContain('12345678');
        expect(html).toContain('$35.000');
    });

    it('el correo de confirmación incluye enlace para agregar a Google Calendar', () => {
        const { html } = buildBookingEmailPackage({ ...booking, paymentStatus: 'not_required' });
        expect(html).toContain('calendar.google.com/calendar/render');
        expect(html).toContain('Agregar a Google Calendar');
    });
});
