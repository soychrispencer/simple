import { and, eq, inArray, or } from 'drizzle-orm';
import { db } from '../../db/index.js';
import {
    agendaAppointments,
    agendaAutoMessageSends,
    agendaClientAttachments,
    agendaClientPacks,
    agendaClients,
    agendaClientTagAssignments,
    agendaClientTags,
    agendaConsentSignatures,
    agendaGroupAttendees,
    agendaNotificationEvents,
    agendaNpsResponses,
    agendaPayments,
    agendaReferrals,
    agendaServices,
    agendaSessionNotes,
    agendaWaitlistEntries,
} from '../../db/schema.js';

/** Nombre que queda en las citas y pagos de un cliente cuyos datos se borraron. */
export const ERASED_CLIENT_NAME = 'Cliente eliminado';

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Todo lo que SimpleAgenda guarda de un cliente, para entregárselo si lo pide
 * (derecho de acceso). Los archivos van sin su dirección de descarga.
 */
export async function collectClientData(professionalId: string, clientId: string) {
    const [client] = await db.select().from(agendaClients).where(and(
        eq(agendaClients.id, clientId),
        eq(agendaClients.professionalId, professionalId),
    )).limit(1);
    if (!client) return null;

    const byClient = <T extends { clientId: any; professionalId: any }>(table: T) =>
        db.select().from(table as any).where(and(
            eq((table as any).clientId, clientId),
            eq((table as any).professionalId, professionalId),
        ));

    const [
        appointments, sessionNotes, payments, attachments, consents, npsResponses,
        clientPacks, waitlist, groupSessions, tagRows, referrals, autoMessages,
    ] = await Promise.all([
        byClient(agendaAppointments),
        byClient(agendaSessionNotes),
        byClient(agendaPayments),
        byClient(agendaClientAttachments),
        byClient(agendaConsentSignatures),
        byClient(agendaNpsResponses),
        byClient(agendaClientPacks),
        byClient(agendaWaitlistEntries),
        byClient(agendaGroupAttendees),
        db.select({ name: agendaClientTags.name })
            .from(agendaClientTagAssignments)
            .innerJoin(agendaClientTags, eq(agendaClientTags.id, agendaClientTagAssignments.tagId))
            .where(eq(agendaClientTagAssignments.clientId, clientId)),
        db.select().from(agendaReferrals).where(and(
            eq(agendaReferrals.professionalId, professionalId),
            or(eq(agendaReferrals.referrerClientId, clientId), eq(agendaReferrals.refereeClientId, clientId)),
        )),
        byClient(agendaAutoMessageSends),
    ]);

    return {
        client: { ...client, tags: tagRows.map((row) => row.name) },
        appointments,
        sessionNotes,
        payments,
        attachments: (attachments as any[]).map(({ url: _url, ...rest }) => rest),
        consents: (consents as any[]).map(({ token: _token, ...rest }) => rest),
        npsResponses: (npsResponses as any[]).map(({ token: _token, ...rest }) => rest),
        clientPacks,
        waitlist,
        groupSessions,
        referrals,
        autoMessages,
    };
}

export type ClientEraseSummary = {
    appointments: number;
    payments: number;
    sessionNotes: number;
    attachments: number;
    consents: number;
};

/**
 * Borra los datos personales de un cliente. Las citas y los pagos quedan para
 * las cuentas del profesional, pero sin nombre, contacto ni notas; la ficha,
 * los archivos, los consentimientos y las encuestas se eliminan.
 */
export async function eraseClientData(tx: Tx, professionalId: string, clientId: string): Promise<ClientEraseSummary | null> {
    const [client] = await tx.select({ id: agendaClients.id }).from(agendaClients).where(and(
        eq(agendaClients.id, clientId),
        eq(agendaClients.professionalId, professionalId),
    )).limit(1).for('update');
    if (!client) return null;

    const own = <T>(table: T) => and(
        eq((table as any).clientId, clientId),
        eq((table as any).professionalId, professionalId),
    );
    const now = new Date();

    const appointmentIds = (await tx.select({ id: agendaAppointments.id }).from(agendaAppointments).where(own(agendaAppointments)))
        .map((row) => row.id);

    const sessionNotes = await tx.delete(agendaSessionNotes).where(
        appointmentIds.length > 0
            ? or(own(agendaSessionNotes), and(eq(agendaSessionNotes.professionalId, professionalId), inArray(agendaSessionNotes.appointmentId, appointmentIds)))
            : own(agendaSessionNotes),
    ).returning({ id: agendaSessionNotes.id });
    const attachments = await tx.delete(agendaClientAttachments).where(own(agendaClientAttachments)).returning({ id: agendaClientAttachments.id });
    const consents = await tx.delete(agendaConsentSignatures).where(own(agendaConsentSignatures)).returning({ id: agendaConsentSignatures.id });
    await tx.delete(agendaNpsResponses).where(own(agendaNpsResponses));
    await tx.delete(agendaNotificationEvents).where(own(agendaNotificationEvents));
    await tx.delete(agendaWaitlistEntries).where(own(agendaWaitlistEntries));
    await tx.delete(agendaClientTagAssignments).where(eq(agendaClientTagAssignments.clientId, clientId));
    await tx.delete(agendaAutoMessageSends).where(own(agendaAutoMessageSends));
    await tx.delete(agendaClientPacks).where(own(agendaClientPacks));
    await tx.delete(agendaReferrals).where(and(eq(agendaReferrals.professionalId, professionalId), eq(agendaReferrals.referrerClientId, clientId)));
    await tx.update(agendaReferrals)
        .set({ refereeClientId: null, refereeName: ERASED_CLIENT_NAME, refereePhone: null })
        .where(and(eq(agendaReferrals.professionalId, professionalId), eq(agendaReferrals.refereeClientId, clientId)));
    await tx.update(agendaGroupAttendees)
        .set({ clientId: null, clientName: ERASED_CLIENT_NAME, clientEmail: null, clientPhone: null, notes: null, updatedAt: now })
        .where(own(agendaGroupAttendees));
    await tx.update(agendaClients)
        .set({ referredByClientId: null, updatedAt: now })
        .where(and(eq(agendaClients.professionalId, professionalId), eq(agendaClients.referredByClientId, clientId)));

    const appointments = await tx.update(agendaAppointments).set({
        clientId: null,
        clientName: ERASED_CLIENT_NAME,
        clientEmail: null,
        clientPhone: null,
        clientNotes: null,
        internalNotes: null,
        cancellationReason: null,
        preconsultResponses: null,
        updatedAt: now,
    }).where(own(agendaAppointments)).returning({ id: agendaAppointments.id });
    const payments = await tx.update(agendaPayments)
        .set({ clientId: null, notes: null, updatedAt: now })
        .where(own(agendaPayments))
        .returning({ id: agendaPayments.id });

    await tx.delete(agendaClients).where(eq(agendaClients.id, clientId));

    return {
        appointments: appointments.length,
        payments: payments.length,
        sessionNotes: sessionNotes.length,
        attachments: attachments.length,
        consents: consents.length,
    };
}

/** Datos de un pago para emitir la boleta de honorarios en el SII. */
export async function boletaDataForPayment(professionalId: string, paymentId: string) {
    const [payment] = await db.select().from(agendaPayments).where(and(
        eq(agendaPayments.id, paymentId),
        eq(agendaPayments.professionalId, professionalId),
    )).limit(1);
    if (!payment) return null;
    const [client] = payment.clientId
        ? await db.select().from(agendaClients).where(eq(agendaClients.id, payment.clientId)).limit(1)
        : [];
    const [appointment] = payment.appointmentId
        ? await db.select().from(agendaAppointments).where(eq(agendaAppointments.id, payment.appointmentId)).limit(1)
        : [];
    const [service] = appointment?.serviceId
        ? await db.select({ name: agendaServices.name }).from(agendaServices).where(eq(agendaServices.id, appointment.serviceId)).limit(1)
        : [];
    return { payment, client: client ?? null, appointment: appointment ?? null, serviceName: service?.name ?? null };
}
