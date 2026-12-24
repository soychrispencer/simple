import { and, eq, inArray, notInArray, sql } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { ticketEvents, ticketOrderItems, ticketOrders, ticketSeats, ticketTypes } from '../../db/schema/tickets.js';
import { isInviteLocked, resolveCodeOnlyUnlock } from './event-config.js';
import { requireOrderAccess } from './order-access.js';
import { isPaidOrderStatus } from './pricing.js';
import { assertQueueTurn } from './queue.js';
import { reserveSeatsForOrderTx } from './seatmaps-and-waitlist.js';
import { TicketDomainError } from './utils.js';
import type { CreateTicketCheckoutInput, TicketAnswerMap, TicketEventSettings } from '@simple/types';

type EventRow = typeof ticketEvents.$inferSelect;

function assertAnswers(settings: TicketEventSettings, scope: 'order' | 'attendee', answers: TicketAnswerMap | undefined, who = ''): void {
    for (const q of settings.questions.filter((item) => item.scope === scope)) {
        const value = answers?.[q.id];
        const empty = value === undefined || value === false || (typeof value === 'string' && !value.trim());
        if (q.required && empty) throw new TicketDomainError(`Falta responder "${q.label}"${who}.`, 'ANSWER_REQUIRED', 400);
        if (!empty && q.type === 'select' && !q.options.includes(String(value))) {
            throw new TicketDomainError(`Elige una opción válida en "${q.label}".`, 'INVALID_ANSWER', 400);
        }
    }
}

/** Reglas del evento que se revisan antes de reservar. */
export async function validateCheckout(event: EventRow, settings: TicketEventSettings, payload: CreateTicketCheckoutInput): Promise<{
    parentOrderId: string | null;
    isResale: boolean;
    seatIds: string[];
}> {
    if (payload.parentOrder) {
        const parent = await requireOrderAccess({ publicId: payload.parentOrder.publicId, accessToken: payload.parentOrder.token });
        if (parent.eventId !== event.id || !isPaidOrderStatus(parent.status)) {
            throw new TicketDomainError('La orden original no admite adicionales.', 'PARENT_ORDER_INVALID', 409);
        }
        if (['cancelled', 'completed'].includes(event.status) || event.endsAt <= new Date()) {
            throw new TicketDomainError('El evento ya terminó.', 'EVENT_CLOSED', 409);
        }
        if (!payload.addons?.length) throw new TicketDomainError('Elige al menos un adicional.', 'EMPTY_CART', 400);
        return { parentOrderId: parent.id, isResale: false, seatIds: [] };
    }

    if (isInviteLocked(event, payload.inviteCode)) {
        throw new TicketDomainError('Este evento es solo con invitación. Ingresa tu código.', 'INVITE_REQUIRED', 403);
    }
    await assertQueueTurn(event.id, settings, payload.queueToken);
    if (payload.resaleListingId) {
        if (!settings.allowResale) throw new TicketDomainError('Este evento no tiene reventa oficial.', 'RESALE_DISABLED', 409);
        return { parentOrderId: null, isResale: true, seatIds: [] };
    }
    if (payload.items.length === 0) throw new TicketDomainError('Elige al menos una entrada.', 'EMPTY_CART', 400);

    const types = await db.select().from(ticketTypes)
        .where(and(eq(ticketTypes.eventId, event.id), inArray(ticketTypes.id, payload.items.map((i) => i.ticketTypeId))));
    if (types.some((t) => t.visibility === 'hidden')) {
        throw new TicketDomainError('Esta entrada no está a la venta en línea.', 'TICKET_TYPE_UNAVAILABLE', 409);
    }
    const coded = types.filter((t) => t.visibility === 'code_only');
    if (coded.length > 0) {
        const unlock = (await resolveCodeOnlyUnlock(event, payload.couponCode)) ?? (await resolveCodeOnlyUnlock(event, payload.inviteCode));
        const locked = coded.find((t) => !unlock?.(t.id));
        if (locked) throw new TicketDomainError(`"${locked.name}" necesita un código de acceso.`, 'CODE_REQUIRED', 403);
    }

    assertAnswers(settings, 'order', payload.answers);
    const attendees = payload.attendees ?? [];
    for (const type of types) {
        const expected = payload.items.filter((i) => i.ticketTypeId === type.id).reduce((sum, i) => sum + i.quantity, 0) * type.admitsPerUnit;
        const given = attendees.filter((a) => a.ticketTypeId === type.id);
        if (given.length > expected) throw new TicketDomainError('Hay más asistentes que entradas.', 'ATTENDEE_COUNT_MISMATCH', 400);
        const needsAll = settings.requireAttendeeNames || settings.questions.some((q) => q.scope === 'attendee' && q.required);
        if (needsAll && given.length !== expected) {
            throw new TicketDomainError(`Completa los datos de cada asistente de "${type.name}".`, 'ATTENDEES_REQUIRED', 400);
        }
        given.forEach((a) => assertAnswers(settings, 'attendee', a.answers, ` de ${a.firstName}`));
    }
    if (attendees.some((a) => !types.some((t) => t.id === a.ticketTypeId))) {
        throw new TicketDomainError('Un asistente no corresponde a las entradas elegidas.', 'ATTENDEE_COUNT_MISMATCH', 400);
    }
    return { parentOrderId: null, isResale: false, seatIds: [...new Set(payload.seatIds ?? [])] };
}

/** Límite de entradas por correo, contando también las compras que aún están por pagarse. */
export async function assertBuyerLimitTx(tx: any, eventId: string, settings: TicketEventSettings, email: string, orderId: string, items: Array<{ quantity: number }>): Promise<void> {
    if (!settings.maxPerBuyer) return;
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`st-buyer:${eventId}:${email}`}))`);
    const [row] = await tx.select({ total: sql<number>`COALESCE(SUM(${ticketOrderItems.quantity}), 0)::int` }).from(ticketOrderItems)
        .innerJoin(ticketOrders, eq(ticketOrders.id, ticketOrderItems.orderId))
        .where(and(
            eq(ticketOrders.eventId, eventId), sql`lower(${ticketOrders.buyerEmail}) = ${email}`, sql`${ticketOrders.id} <> ${orderId}`,
            eq(ticketOrders.channel, 'online'), notInArray(ticketOrders.status, ['expired', 'failed', 'cancelled', 'refunded']),
        ));
    const already = row?.total ?? 0;
    const wanted = items.reduce((sum, i) => sum + i.quantity, 0);
    if (already + wanted > settings.maxPerBuyer) {
        const left = Math.max(0, settings.maxPerBuyer - already);
        throw new TicketDomainError(
            left > 0 ? `El máximo es ${settings.maxPerBuyer} entradas por persona: puedes comprar ${left} más.` : `Ya alcanzaste el máximo de ${settings.maxPerBuyer} entradas por persona.`,
            'BUYER_LIMIT', 409,
        );
    }
}

export async function reserveSelectedSeatsTx(tx: any, input: {
    eventId: string;
    orderId: string;
    seatIds: string[];
    reservedItems: Array<{ ticketType: { id: string; name: string; admitsPerUnit?: number }; quantity: number }>;
    settings?: Pick<TicketEventSettings, 'preventOrphanSeats'>;
    expiresAt: Date;
}): Promise<void> {
    const mapTypes: Array<{ typeId: string | null }> = await tx.selectDistinct({ typeId: ticketSeats.ticketTypeId }).from(ticketSeats).where(eq(ticketSeats.eventId, input.eventId));
    if (mapTypes.length === 0) return;
    const numbered = new Set(mapTypes.map((m) => m.typeId));
    const people = new Map(input.reservedItems.map((i) => [i.ticketType.id, i.quantity * (i.ticketType.admitsPerUnit ?? 1)]));
    const total = [...people.values()].reduce((sum, n) => sum + n, 0);
    // Zonas numeradas exigen butaca; si el mapa no está ligado a tipos, la exige para toda la compra.
    const onlyGeneric = numbered.size === 1 && numbered.has(null);
    const required = onlyGeneric ? total : [...people].filter(([id]) => numbered.has(id)).reduce((sum, [, n]) => sum + n, 0);
    const max = numbered.has(null) ? total : required;
    if (input.seatIds.length < required || input.seatIds.length > max) {
        throw new TicketDomainError(
            required > 0 ? `Elige ${required} butaca(s) en el mapa: llevas ${input.seatIds.length}.` : 'Estas entradas no usan butaca numerada.',
            'SEAT_COUNT_MISMATCH', 400,
        );
    }
    if (input.seatIds.length === 0) return;
    await reserveSeatsForOrderTx(tx, {
        eventId: input.eventId, orderId: input.orderId, seatIds: input.seatIds, expectedTotalQty: input.seatIds.length,
        qtyByType: people, preventOrphans: input.settings?.preventOrphanSeats, expiresAt: input.expiresAt,
    });
}

export async function listOrderTypeIds(tx: any, orderId: string): Promise<string[]> {
    const rows: Array<{ id: string }> = await tx.select({ id: ticketOrderItems.ticketTypeId }).from(ticketOrderItems).where(eq(ticketOrderItems.orderId, orderId));
    return rows.map((r) => r.id);
}
