import { randomInt } from 'node:crypto';
import { and, desc, eq, sql } from 'drizzle-orm';
import { restoCashMovements, restoGiftCardMovements, restoGiftCards, restoLocations } from '../../../db/schema/resto.js';
import { DomainError } from '../../platform/domain/errors.js';
import { buildEvent, type CommandContext, type DomainEventEnvelope } from '../../platform/domain/events.js';
import { writeOutbox } from '../../platform/domain/outbox.js';
import { findOpenShift } from '../settlement/service.js';
import { nameOf, userNames } from '../shared/users.js';
import { requirePermission, type RestoActor, type RestoLocationRow } from '../tenant/service.js';
import { giftCardIssuedV1, giftCardVoidedV1 } from './events.js';
import type { IssueGiftCardInput } from './schemas.js';

type GiftCardRow = typeof restoGiftCards.$inferSelect;

/** Sin 0/O ni 1/I/L: se dicta por teléfono. 12 caracteres de 31 son ~59 bits. */
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const newCode = () => Array.from({ length: 12 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
export const normalizeGiftCode = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, '');
const pretty = (code: string) => code.replace(/(.{4})(?=.)/g, '$1-');

export type GiftCardDto = {
    id: string; code: string; initialMinor: number; balanceMinor: number; currency: string; saleMethod: GiftCardRow['saleMethod'];
    recipientName: string | null; message: string | null; status: GiftCardRow['status']; createdBy: string | null; createdAt: string;
};

const toDto = (row: GiftCardRow, names: Map<string, string>): GiftCardDto => ({
    id: row.id, code: pretty(row.code), initialMinor: row.initialMinor, balanceMinor: row.balanceMinor, currency: row.currency, saleMethod: row.saleMethod,
    recipientName: row.recipientName, message: row.message, status: row.status, createdBy: nameOf(names, row.createdByUserId), createdAt: row.createdAt.toISOString(),
});

export async function listGiftCards(db: any, actor: RestoActor): Promise<{ outstandingMinor: number; items: GiftCardDto[] }> {
    requirePermission(actor, 'customers:manage');
    const rows: GiftCardRow[] = await db.select().from(restoGiftCards).where(eq(restoGiftCards.accountId, actor.businessId)).orderBy(desc(restoGiftCards.createdAt)).limit(300);
    const [{ total }] = await db.select({ total: sql<number>`coalesce(sum(${restoGiftCards.balanceMinor}), 0)::float8` }).from(restoGiftCards)
        .where(and(eq(restoGiftCards.accountId, actor.businessId), eq(restoGiftCards.status, 'active')));
    const names = await userNames(db, rows.map((row) => row.createdByUserId));
    return { outstandingMinor: total, items: rows.map((row) => toDto(row, names)) };
}

async function findByCode(dbOrTx: any, accountId: string, code: string, forUpdate = false): Promise<GiftCardRow> {
    let query = dbOrTx.select().from(restoGiftCards).where(and(eq(restoGiftCards.accountId, accountId), eq(restoGiftCards.code, normalizeGiftCode(code)))).limit(1);
    if (forUpdate) query = query.for('update');
    const [row] = await query;
    if (!row || row.status !== 'active') {
        const message = 'No encontramos esa tarjeta de regalo.';
        throw new DomainError('validation', message, { fieldErrors: { giftCardCode: message } });
    }
    return row;
}

export async function lookupGiftCard(db: any, actor: RestoActor, code: string): Promise<GiftCardDto> {
    requirePermission(actor, 'payments:capture');
    return toDto(await findByCode(db, actor.businessId, code), new Map());
}

/** Vende una tarjeta. Exige caja abierta; el efectivo entra como movimiento porque todavía no es una venta. */
export async function issueGiftCardCommand(tx: any, actor: RestoActor, context: CommandContext, location: RestoLocationRow, input: IssueGiftCardInput): Promise<{ value: GiftCardDto; events: DomainEventEnvelope[] }> {
    requirePermission(actor, 'payments:capture');
    const shift = await findOpenShift(tx, location.id, 'share');
    if (!shift) throw new DomainError('precondition_failed', 'Abre la caja para vender una tarjeta de regalo.', { reason: 'shift_closed' });
    const now = context.now ?? new Date();
    const [card]: GiftCardRow[] = await tx.insert(restoGiftCards).values({
        accountId: actor.businessId, locationId: location.id, code: newCode(), initialMinor: input.amountMinor, balanceMinor: input.amountMinor, currency: location.currency,
        saleMethod: input.saleMethod, recipientName: input.recipientName, message: input.message, createdByUserId: actor.userId, createdAt: now,
    }).returning();
    await tx.insert(restoGiftCardMovements).values({ giftCardId: card.id, kind: 'issue', amountMinor: card.initialMinor, createdAt: now });
    if (input.saleMethod === 'cash') {
        await tx.insert(restoCashMovements).values({
            accountId: actor.businessId, locationId: location.id, shiftId: shift.id, kind: 'in', amountMinor: input.amountMinor,
            reason: `Tarjeta de regalo ${pretty(card.code).slice(-4)}`, createdByUserId: actor.userId, createdAt: now,
        });
    }
    const event = buildEvent(giftCardIssuedV1, { ...context, locationId: location.id }, { aggregateId: card.id, payload: { amountMinor: card.initialMinor, currency: card.currency, saleMethod: input.saleMethod } });
    await writeOutbox(tx, [event]);
    return { value: toDto(card, await userNames(tx, [actor.userId])), events: [event] };
}

/** Anula lo que quede. Devolver el dinero, si corresponde, se hace fuera y se registra en Caja. */
export async function voidGiftCardCommand(tx: any, actor: RestoActor, context: CommandContext, location: RestoLocationRow, id: string): Promise<{ value: GiftCardDto; events: DomainEventEnvelope[] }> {
    requirePermission(actor, 'customers:manage');
    const [card]: GiftCardRow[] = await tx.select().from(restoGiftCards).where(and(eq(restoGiftCards.id, id), eq(restoGiftCards.accountId, actor.businessId))).limit(1).for('update');
    if (!card) throw new DomainError('not_found', 'No encontramos esa tarjeta.');
    const names = await userNames(tx, [card.createdByUserId]);
    if (card.status === 'void') return { value: toDto(card, names), events: [] };
    await tx.insert(restoGiftCardMovements).values({ giftCardId: id, kind: 'void', amountMinor: card.balanceMinor });
    const [updated]: GiftCardRow[] = await tx.update(restoGiftCards).set({ status: 'void', balanceMinor: 0 }).where(eq(restoGiftCards.id, id)).returning();
    const event = buildEvent(giftCardVoidedV1, { ...context, locationId: location.id }, { aggregateId: id, payload: { balanceMinor: card.balanceMinor } });
    await writeOutbox(tx, [event]);
    return { value: toDto(updated, names), events: [event] };
}

// ── Pago con tarjeta de regalo ───────────────────────────────────────────────

export async function lockGiftCardFor(tx: any, location: RestoLocationRow, code: string | null, amountMinor: number, tipMinor: number): Promise<GiftCardRow> {
    const invalid = (message: string, details: Record<string, unknown> = {}) => new DomainError('validation', message, { ...details, fieldErrors: { giftCardCode: message } });
    if (!code) throw invalid('Escribe el código de la tarjeta.');
    if (tipMinor > 0) throw new DomainError('validation', 'La propina no se paga con tarjeta de regalo.', { fieldErrors: { tipMinor: 'Cóbrala con otro medio.' } });
    const card = await findByCode(tx, location.accountId, code, true);
    if (card.currency !== location.currency) throw invalid('Esa tarjeta es de otra moneda.');
    if (card.balanceMinor < amountMinor) throw invalid('El saldo de la tarjeta no alcanza. Cobra esa parte y el resto con otro medio.', { reason: 'balance', balanceMinor: card.balanceMinor });
    return card;
}

export async function redeemGiftCard(tx: any, card: GiftCardRow, paymentId: string, amountMinor: number, now: Date): Promise<void> {
    await tx.update(restoGiftCards).set({ balanceMinor: card.balanceMinor - amountMinor }).where(eq(restoGiftCards.id, card.id));
    await tx.insert(restoGiftCardMovements).values({ giftCardId: card.id, paymentId, kind: 'redeem', amountMinor, createdAt: now });
}

export async function returnToGiftCard(tx: any, paymentId: string, now: Date): Promise<void> {
    const [used] = await tx.select().from(restoGiftCardMovements).where(and(eq(restoGiftCardMovements.paymentId, paymentId), eq(restoGiftCardMovements.kind, 'redeem'))).limit(1);
    if (!used) return;
    await tx.update(restoGiftCards).set({ balanceMinor: sql`${restoGiftCards.balanceMinor} + ${used.amountMinor}`, status: 'active' }).where(eq(restoGiftCards.id, used.giftCardId));
    await tx.insert(restoGiftCardMovements).values({ giftCardId: used.giftCardId, paymentId, kind: 'refund', amountMinor: used.amountMinor, createdAt: now });
}

export type PublicGiftCardDto = { code: string; initialMinor: number; balanceMinor: number; currency: string; recipientName: string | null; message: string | null; location: { name: string; slug: string } };

export async function getPublicGiftCard(db: any, code: string): Promise<PublicGiftCardDto> {
    const [row]: Array<{ card: GiftCardRow; location: RestoLocationRow }> = await db.select({ card: restoGiftCards, location: restoLocations }).from(restoGiftCards)
        .innerJoin(restoLocations, eq(restoLocations.id, restoGiftCards.locationId)).where(and(eq(restoGiftCards.code, normalizeGiftCode(code)), eq(restoGiftCards.status, 'active'))).limit(1);
    if (!row) throw new DomainError('not_found', 'No encontramos esta tarjeta de regalo.');
    const { card, location } = row;
    return { code: pretty(card.code), initialMinor: card.initialMinor, balanceMinor: card.balanceMinor, currency: card.currency, recipientName: card.recipientName, message: card.message, location: { name: location.name, slug: location.slug } };
}
