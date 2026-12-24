import { and, desc, eq, sql } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { ticketAttendees, ticketEvents, tickets, ticketWalletMovements } from '../../db/schema/tickets.js';
import { resolveScannedTicketTx } from './checkin.js';
import { formatPersonName } from './issuance.js';
import { resolveEventSettings } from './pricing.js';
import { formatClp, TicketDomainError } from './utils.js';
import type { TicketCashlessSummary, TicketWalletView } from '@simple/types';

type TicketRow = typeof tickets.$inferSelect;

async function readWalletTx(tx: any, ticket: TicketRow): Promise<TicketWalletView> {
    const [[attendee], [sum], movements] = await Promise.all([
        tx.select().from(ticketAttendees).where(eq(ticketAttendees.id, ticket.attendeeId)),
        tx.select({ balance: sql<number>`COALESCE(SUM(${ticketWalletMovements.amount}), 0)::int` }).from(ticketWalletMovements).where(eq(ticketWalletMovements.ticketId, ticket.id)),
        tx.select().from(ticketWalletMovements).where(eq(ticketWalletMovements.ticketId, ticket.id)).orderBy(desc(ticketWalletMovements.createdAt)).limit(30),
    ]);
    return {
        ok: true,
        ticketId: ticket.id,
        code: ticket.publicCode,
        attendeeName: attendee ? formatPersonName(attendee.firstName, attendee.lastName) : 'Asistente',
        balance: sum.balance,
        movements: movements.map((m: typeof ticketWalletMovements.$inferSelect) => ({
            id: m.id, kind: m.kind as TicketWalletView['movements'][number]['kind'], amount: m.amount, description: m.description, createdAt: m.createdAt.toISOString(),
        })),
    };
}

/** Consulta o mueve el saldo de una entrada. El QR de acceso hace de medio de pago dentro del evento. */
export async function moveWallet(input: {
    accountId: string;
    operatorUserId: string;
    eventId: string;
    qrPayload: string;
    source: 'camera' | 'manual';
    movement?: { kind: 'load' | 'charge' | 'refund'; amount?: number; method?: 'cash' | 'card' | null; description?: string; idempotencyKey: string };
}): Promise<TicketWalletView> {
    return db.transaction(async (tx) => {
        const [event] = await tx.select().from(ticketEvents).where(and(eq(ticketEvents.id, input.eventId), eq(ticketEvents.accountId, input.accountId)));
        if (!event) throw new TicketDomainError('Evento no encontrado.', 'EVENT_NOT_FOUND', 404);
        if (!resolveEventSettings(event.settings).cashlessEnabled) {
            throw new TicketDomainError('Activa los pagos sin efectivo en la configuración del evento.', 'CASHLESS_DISABLED', 409);
        }
        // Deja bloqueada la entrada: dos barras no pueden gastar el mismo saldo a la vez.
        const ticket = await resolveScannedTicketTx(tx, { accountId: input.accountId, qrPayload: input.qrPayload, source: input.source });
        if (!ticket || ticket.eventId !== event.id) throw new TicketDomainError('La entrada no es válida para este evento.', 'TICKET_INVALID', 404);
        const { movement } = input;
        if (!movement) return readWalletTx(tx, ticket);
        const [repeated] = await tx.select({ id: ticketWalletMovements.id }).from(ticketWalletMovements)
            .where(and(eq(ticketWalletMovements.eventId, event.id), eq(ticketWalletMovements.idempotencyKey, movement.idempotencyKey)));
        if (repeated) return readWalletTx(tx, ticket);
        if (movement.kind !== 'refund' && !['valid', 'used'].includes(ticket.status)) {
            throw new TicketDomainError('La entrada fue anulada: solo puedes devolver su saldo.', 'TICKET_INVALID', 409);
        }
        const { balance } = await readWalletTx(tx, ticket);
        const amount = movement.kind === 'refund' ? (movement.amount ?? balance) : (movement.amount ?? 0);
        if (amount <= 0) throw new TicketDomainError(movement.kind === 'refund' ? 'No hay saldo por devolver.' : 'Indica un monto mayor a cero.', 'INVALID_AMOUNT', 400);
        if (movement.kind !== 'load' && amount > balance) {
            throw new TicketDomainError(`Saldo insuficiente: tiene ${formatClp(balance)}.`, 'INSUFFICIENT_BALANCE', 409);
        }
        await tx.insert(ticketWalletMovements).values({
            accountId: input.accountId, eventId: event.id, ticketId: ticket.id, kind: movement.kind,
            amount: movement.kind === 'load' ? amount : -amount,
            method: movement.method ?? null,
            description: movement.description?.trim() || { load: 'Carga de saldo', charge: 'Consumo', refund: 'Devolución de saldo' }[movement.kind],
            operatorUserId: input.operatorUserId, idempotencyKey: movement.idempotencyKey,
        });
        return readWalletTx(tx, ticket);
    });
}

export async function getCashlessSummary(accountId: string, eventId: string): Promise<TicketCashlessSummary> {
    const where = and(eq(ticketWalletMovements.accountId, accountId), eq(ticketWalletMovements.eventId, eventId));
    const [[totals], byProduct] = await Promise.all([
        db.select({
            loaded: sql<number>`COALESCE(SUM(${ticketWalletMovements.amount}) FILTER (WHERE ${ticketWalletMovements.kind} = 'load'), 0)::int`,
            charged: sql<number>`COALESCE(-SUM(${ticketWalletMovements.amount}) FILTER (WHERE ${ticketWalletMovements.kind} = 'charge'), 0)::int`,
            refunded: sql<number>`COALESCE(-SUM(${ticketWalletMovements.amount}) FILTER (WHERE ${ticketWalletMovements.kind} = 'refund'), 0)::int`,
            activeWallets: sql<number>`COUNT(DISTINCT ${ticketWalletMovements.ticketId})::int`,
        }).from(ticketWalletMovements).where(where),
        db.select({
            description: ticketWalletMovements.description,
            count: sql<number>`COUNT(*)::int`,
            total: sql<number>`(-SUM(${ticketWalletMovements.amount}))::int`,
        }).from(ticketWalletMovements).where(and(where, eq(ticketWalletMovements.kind, 'charge')))
            .groupBy(ticketWalletMovements.description).orderBy(sql`3 DESC`).limit(20),
    ]);
    const t = totals!;
    return { ok: true, ...t, outstanding: t.loaded - t.charged - t.refunded, byProduct };
}
