import { and, asc, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { agendaAppointments, agendaAuditEvents, agendaClients, agendaPayments, agendaServices } from '../../db/schema.js';

export const RECEIVABLES_WINDOW_DAYS = 60;

type ReceivableAppointment = {
    status: string;
    paymentStatus: string;
    bookingPaymentMethod: string | null;
    price: string | number | null;
    depositAmount: string | number | null;
    startsAt: Date;
    endsAt: Date | null;
};

export type AppointmentReceivable = {
    kind: 'confirm' | 'online' | 'balance';
    /** Ya se atendió: es plata que te deben. Si no, es de una cita que viene. */
    isDue: boolean;
    /** Lo que falta es el abono, no el total. */
    isDeposit: boolean;
    amountDue: number;
};

/** Qué falta cobrar de una cita. `null` si no hay nada por cobrar. */
export function appointmentReceivable(
    appointment: ReceivableAppointment,
    { paidSoFar, transferNotified, now }: { paidSoFar: number; transferNotified: boolean; now: Date },
): AppointmentReceivable | null {
    if (!['pending', 'confirmed', 'completed'].includes(appointment.status)) return null;
    const isDue = appointment.status === 'completed' || (appointment.endsAt ?? appointment.startsAt) <= now;
    const total = Math.max(0, Number(appointment.price ?? 0) - paidSoFar);

    if (appointment.paymentStatus === 'pending') {
        const deposit = appointment.depositAmount === null ? null : Number(appointment.depositAmount);
        // Antes de atender se espera el abono; después se debe todo, salvo que haya un abono avisado por revisar.
        const isDeposit = deposit !== null && (!isDue || transferNotified);
        const amountDue = isDeposit ? Math.max(0, deposit - paidSoFar) : total;
        if (amountDue <= 0) return null;
        // Un pago en línea que nunca llegó se cobra a mano una vez atendida la cita.
        const kind = appointment.bookingPaymentMethod === 'mp' && !isDue ? 'online' : 'confirm';
        return { kind, isDue, isDeposit, amountDue };
    }
    if (!['partial', 'not_required'].includes(appointment.paymentStatus)) return null;
    if (!isDue || appointment.status === 'pending' || total <= 0) return null;
    return { kind: 'balance', isDue, isDeposit: false, amountDue: total };
}

const fullName = (first: string | null, last: string | null) => [first, last].filter(Boolean).join(' ').trim();

/** Todo lo que falta cobrar. Es la única cuenta: la usan Inicio, Agenda, Clientes y Finanzas. */
export async function loadAgendaReceivables(professionalId: string, now = new Date()) {
    const since = new Date(now.getTime() - RECEIVABLES_WINDOW_DAYS * 86_400_000);
    const contact = {
        clientFirstName: agendaClients.firstName,
        clientLastName: agendaClients.lastName,
        clientPhone: agendaClients.phone,
        clientWhatsapp: agendaClients.whatsapp,
        clientEmail: agendaClients.email,
    };
    const rows = await db.select({ appointment: agendaAppointments, serviceName: agendaServices.name, ...contact })
        .from(agendaAppointments)
        .leftJoin(agendaServices, eq(agendaAppointments.serviceId, agendaServices.id))
        .leftJoin(agendaClients, eq(agendaAppointments.clientId, agendaClients.id))
        .where(and(
            eq(agendaAppointments.professionalId, professionalId),
            gte(agendaAppointments.startsAt, since),
            inArray(agendaAppointments.paymentStatus, ['pending', 'partial', 'not_required']),
            inArray(agendaAppointments.status, ['pending', 'confirmed', 'completed']),
            sql`coalesce(${agendaAppointments.price}, 0) > 0`,
        ))
        .orderBy(asc(agendaAppointments.startsAt))
        .limit(400);
    const ids = rows.map((row) => row.appointment.id);
    const [paidRows, notifiedRows, manual] = await Promise.all([
        ids.length === 0 ? [] : db.select({
            appointmentId: agendaPayments.appointmentId,
            total: sql<string>`coalesce(sum(${agendaPayments.amount}), 0)`,
        }).from(agendaPayments)
            .where(and(
                eq(agendaPayments.professionalId, professionalId),
                eq(agendaPayments.status, 'paid'),
                inArray(agendaPayments.appointmentId, ids),
            ))
            .groupBy(agendaPayments.appointmentId),
        ids.length === 0 ? [] : db.select({ entityId: agendaAuditEvents.entityId, createdAt: agendaAuditEvents.createdAt })
            .from(agendaAuditEvents)
            .where(and(
                eq(agendaAuditEvents.professionalId, professionalId),
                eq(agendaAuditEvents.entityType, 'appointment'),
                eq(agendaAuditEvents.action, 'transfer_notified'),
                inArray(agendaAuditEvents.entityId, ids),
            ))
            .orderBy(desc(agendaAuditEvents.createdAt)),
        db.select({ payment: agendaPayments, ...contact }).from(agendaPayments)
            .leftJoin(agendaClients, eq(agendaPayments.clientId, agendaClients.id))
            .where(and(eq(agendaPayments.professionalId, professionalId), eq(agendaPayments.status, 'pending')))
            .orderBy(asc(agendaPayments.createdAt))
            .limit(200),
    ]);
    const paidByAppointment = new Map(paidRows.map((row) => [row.appointmentId, Number(row.total)]));
    const notifiedAt = new Map<string | null, Date>();
    for (const event of notifiedRows) if (!notifiedAt.has(event.entityId)) notifiedAt.set(event.entityId, event.createdAt);

    const fromAppointments = rows.flatMap(({ appointment: appt, ...row }) => {
        const paidSoFar = paidByAppointment.get(appt.id) ?? 0;
        const transferNotifiedAt = notifiedAt.get(appt.id) ?? null;
        const receivable = appointmentReceivable(appt, { paidSoFar, transferNotified: transferNotifiedAt !== null, now });
        if (!receivable) return [];
        return [{
            ...receivable,
            appointmentId: appt.id as string | null,
            paymentId: null as string | null,
            clientId: appt.clientId ?? null,
            clientName: fullName(row.clientFirstName, row.clientLastName) || appt.clientName || null,
            clientPhone: row.clientWhatsapp || row.clientPhone || appt.clientPhone || null,
            clientEmail: (appt.clientEmail ?? row.clientEmail ?? '').trim() || null,
            transferNotifiedAt,
            serviceName: row.serviceName ?? null,
            startsAt: appt.startsAt as Date | null,
            status: appt.status as string | null,
            bookingPaymentMethod: appt.bookingPaymentMethod ?? null,
            price: Number(appt.price),
            depositAmount: appt.depositAmount === null ? null : Number(appt.depositAmount),
            paidSoFar,
            currency: appt.currency,
            createdAt: appt.createdAt,
        }];
    });
    // Cobros anotados a mano, sin una cita que ya esté en la lista.
    const listed = new Set(fromAppointments.map((item) => item.appointmentId));
    const fromPayments = manual.filter(({ payment }) => !payment.appointmentId || !listed.has(payment.appointmentId)).map(({ payment, ...row }) => ({
        kind: 'manual' as const,
        isDue: true,
        isDeposit: false,
        amountDue: Number(payment.amount),
        appointmentId: payment.appointmentId ?? null,
        paymentId: payment.id as string | null,
        clientId: payment.clientId ?? null,
        clientName: fullName(row.clientFirstName, row.clientLastName) || null,
        clientPhone: row.clientWhatsapp || row.clientPhone || null,
        clientEmail: (row.clientEmail ?? '').trim() || null,
        transferNotifiedAt: null,
        serviceName: payment.notes ?? null,
        startsAt: null,
        status: null,
        bookingPaymentMethod: payment.method ?? null,
        price: Number(payment.amount),
        depositAmount: null,
        paidSoFar: 0,
        currency: payment.currency,
        createdAt: payment.createdAt,
    }));
    return [...fromAppointments, ...fromPayments];
}
