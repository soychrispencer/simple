import { and, asc, desc, eq, inArray, isNotNull, ne, or, sql } from 'drizzle-orm';
import { restoCreditEntries, restoCustomers, restoOrders, restoPaymentOrders } from '../../../db/schema/resto.js';
import { DomainError } from '../../platform/domain/errors.js';
import { buildEvent, type CommandContext, type DomainEventEnvelope } from '../../platform/domain/events.js';
import { writeOutbox } from '../../platform/domain/outbox.js';
import { recordCashMovementCommand } from '../settlement/service.js';
import { nameOf, userNames } from '../shared/users.js';
import { requirePermission, type RestoActor, type RestoLocationRow } from '../tenant/service.js';
import { creditLimitChangedV1, creditPaidV1, creditPaymentVoidedV1 } from './events.js';
import type { CreditPaymentInput } from './schemas.js';

type CustomerRow = typeof restoCustomers.$inferSelect;
type EntryRow = typeof restoCreditEntries.$inferSelect;
type Output<T> = { value: T; events: DomainEventEnvelope[] };

/** `limitMinor` null = cuenta cerrada: ya no se le puede cargar, pero puede seguir debiendo. */
export type CreditAccountDto = { customerId: string; name: string; phone: string; limitMinor: number | null; balanceMinor: number; availableMinor: number; currency: string };
export type CreditEntryDto = {
    id: string; kind: EntryRow['kind']; amountMinor: number; method: EntryRow['method']; orders: number[]; voided: boolean; by: string | null; createdAt: string;
};

const toDto = (row: CustomerRow, currency: string): CreditAccountDto => ({
    customerId: row.id, name: row.name, phone: row.phone, limitMinor: row.creditLimitMinor, balanceMinor: row.creditBalanceMinor,
    availableMinor: Math.max(0, (row.creditLimitMinor ?? 0) - row.creditBalanceMinor), currency: row.creditCurrency ?? currency,
});

async function lockCustomer(tx: any, accountId: string, id: string): Promise<CustomerRow> {
    const [row] = await tx.select().from(restoCustomers).where(and(eq(restoCustomers.id, id), eq(restoCustomers.accountId, accountId))).limit(1).for('update');
    if (!row) throw new DomainError('not_found', 'No encontramos a ese cliente.');
    return row;
}

/** Quien cobra necesita saber a quién se le puede cargar. */
export async function listCreditAccounts(db: any, actor: RestoActor, location: RestoLocationRow): Promise<{ owedMinor: number; items: CreditAccountDto[] }> {
    requirePermission(actor, 'payments:capture');
    const rows: CustomerRow[] = await db.select().from(restoCustomers)
        .where(and(eq(restoCustomers.accountId, actor.businessId), eq(restoCustomers.creditCurrency, location.currency), or(isNotNull(restoCustomers.creditLimitMinor), ne(restoCustomers.creditBalanceMinor, 0))))
        .orderBy(desc(restoCustomers.creditBalanceMinor), asc(restoCustomers.name)).limit(500);
    return { owedMinor: rows.reduce((sum, row) => sum + row.creditBalanceMinor, 0), items: rows.map((row) => toDto(row, location.currency)) };
}

export async function getCreditAccount(db: any, actor: RestoActor, location: RestoLocationRow, id: string): Promise<CreditAccountDto & { entries: CreditEntryDto[] }> {
    requirePermission(actor, 'customers:manage');
    const [customer]: CustomerRow[] = await db.select().from(restoCustomers).where(and(eq(restoCustomers.id, id), eq(restoCustomers.accountId, actor.businessId))).limit(1);
    if (!customer) throw new DomainError('not_found', 'No encontramos a ese cliente.');
    const rows: EntryRow[] = await db.select().from(restoCreditEntries).where(eq(restoCreditEntries.customerId, id)).orderBy(desc(restoCreditEntries.createdAt)).limit(200);
    const names = await userNames(db, rows.map((entry) => entry.createdByUserId));
    const paymentIds = rows.map((entry) => entry.paymentId).filter((value): value is string => value !== null);
    const orders: Array<{ paymentId: string; number: number }> = paymentIds.length ? await db.select({ paymentId: restoPaymentOrders.paymentId, number: restoOrders.number }).from(restoPaymentOrders)
        .innerJoin(restoOrders, eq(restoOrders.id, restoPaymentOrders.orderId)).where(inArray(restoPaymentOrders.paymentId, paymentIds)).orderBy(asc(restoOrders.number)) : [];
    return {
        ...toDto(customer, location.currency),
        entries: rows.map((entry) => ({ id: entry.id, kind: entry.kind, amountMinor: entry.amountMinor, method: entry.method, orders: orders.filter((order) => order.paymentId === entry.paymentId).map((order) => order.number), voided: entry.voidedAt !== null, by: nameOf(names, entry.createdByUserId), createdAt: entry.createdAt.toISOString() })),
    };
}

/** Abre la cuenta, cambia su tope o la cierra (null). */
export async function setCreditLimitCommand(tx: any, actor: RestoActor, context: CommandContext, location: RestoLocationRow, id: string, limitMinor: number | null): Promise<Output<CreditAccountDto>> {
    requirePermission(actor, 'customers:manage');
    const row = await lockCustomer(tx, actor.businessId, id);
    if (row.creditBalanceMinor !== 0 && row.creditCurrency !== location.currency) throw new DomainError('conflict', `Este cliente ya tiene una cuenta en ${row.creditCurrency}.`);
    if (row.creditLimitMinor === limitMinor && row.creditCurrency === location.currency) return { value: toDto(row, location.currency), events: [] };
    const [updated]: CustomerRow[] = await tx.update(restoCustomers).set({ creditLimitMinor: limitMinor, creditCurrency: location.currency, updatedAt: new Date() }).where(eq(restoCustomers.id, id)).returning();
    const events = [buildEvent(creditLimitChangedV1, context, { aggregateId: id, payload: { from: row.creditLimitMinor, to: limitMinor, currency: location.currency } })];
    await writeOutbox(tx, events);
    return { value: toDto(updated, location.currency), events };
}

const moveBalance = async (tx: any, id: string, deltaMinor: number): Promise<CustomerRow> => (await tx.update(restoCustomers)
    .set({ creditBalanceMinor: sql`${restoCustomers.creditBalanceMinor} + ${deltaMinor}` }).where(eq(restoCustomers.id, id)).returning())[0];

/** El cliente paga lo que debe, todo o una parte. */
export async function recordCreditPaymentCommand(tx: any, actor: RestoActor, context: CommandContext, location: RestoLocationRow, id: string, input: CreditPaymentInput): Promise<Output<CreditAccountDto>> {
    requirePermission(actor, 'payments:capture');
    // La caja se bloquea antes que el cliente, igual que al cobrar.
    const cash = input.method === 'cash' ? (await recordCashMovementCommand(tx, actor, context, location, { kind: 'in', amountMinor: input.amountMinor, reason: 'Abono a cuenta de cliente' })).events : [];
    const row = await lockCustomer(tx, actor.businessId, id);
    if (input.amountMinor > row.creditBalanceMinor || row.creditCurrency !== location.currency) {
        const message = row.creditBalanceMinor > 0 ? 'Supera lo que debe.' : 'Este cliente no debe nada.';
        throw new DomainError('validation', message, { fieldErrors: { amountMinor: message } });
    }
    const [entry]: EntryRow[] = await tx.insert(restoCreditEntries).values({
        accountId: actor.businessId, locationId: location.id, customerId: id, kind: 'payment', amountMinor: input.amountMinor, currency: location.currency, method: input.method, createdByUserId: actor.userId, createdAt: context.now ?? new Date(),
    }).returning();
    const updated = await moveBalance(tx, id, -input.amountMinor);
    const events = [buildEvent(creditPaidV1, context, { aggregateId: id, payload: { entryId: entry.id, ...input, balanceMinor: updated.creditBalanceMinor, currency: location.currency } })];
    await writeOutbox(tx, events);
    return { value: toDto(updated, location.currency), events: [...cash, ...events] };
}

/** Anula un abono mal registrado; si fue en efectivo, sale de la caja abierta. */
export async function voidCreditPaymentCommand(tx: any, actor: RestoActor, context: CommandContext, location: RestoLocationRow, entryId: string): Promise<Output<CreditAccountDto>> {
    requirePermission(actor, 'customers:manage');
    const [entry]: EntryRow[] = await tx.select().from(restoCreditEntries)
        .where(and(eq(restoCreditEntries.id, entryId), eq(restoCreditEntries.locationId, location.id), eq(restoCreditEntries.kind, 'payment'))).limit(1).for('update');
    if (!entry || !entry.customerId) throw new DomainError('not_found', 'No encontramos ese abono.');
    if (entry.voidedAt) throw new DomainError('conflict', 'Este abono ya está anulado.');
    const cash = entry.method === 'cash' ? (await recordCashMovementCommand(tx, actor, context, location, { kind: 'out', amountMinor: entry.amountMinor, reason: 'Abono de cliente anulado' })).events : [];
    await lockCustomer(tx, actor.businessId, entry.customerId);
    await tx.update(restoCreditEntries).set({ voidedAt: context.now ?? new Date() }).where(eq(restoCreditEntries.id, entryId));
    const updated = await moveBalance(tx, entry.customerId, entry.amountMinor);
    const events = [buildEvent(creditPaymentVoidedV1, context, { aggregateId: entry.customerId, payload: { entryId, amountMinor: entry.amountMinor, balanceMinor: updated.creditBalanceMinor, currency: entry.currency } })];
    await writeOutbox(tx, events);
    return { value: toDto(updated, location.currency), events: [...cash, ...events] };
}

// ── Cobro "a cuenta" ─────────────────────────────────────────────────────────

export async function lockCreditFor(tx: any, location: RestoLocationRow, customerId: string | null, amountMinor: number, tipMinor: number): Promise<CustomerRow> {
    const invalid = (message: string, details: Record<string, unknown> = {}) => new DomainError('validation', message, { ...details, fieldErrors: { customerId: message } });
    if (!customerId) throw invalid('Elige a qué cliente se le carga.');
    if (tipMinor > 0) throw new DomainError('validation', 'La propina no se deja a cuenta.', { fieldErrors: { tipMinor: 'Cóbrala con otro medio.' } });
    const row = await lockCustomer(tx, location.accountId, customerId);
    if (row.creditLimitMinor === null || row.creditCurrency !== location.currency) throw invalid('Este cliente no tiene cuenta corriente.');
    const availableMinor = Math.max(0, row.creditLimitMinor - row.creditBalanceMinor);
    if (amountMinor > availableMinor) throw invalid('Supera el tope de su cuenta. Cobra una parte con otro medio o sube su tope.', { reason: 'balance', balanceMinor: availableMinor });
    return row;
}

export async function chargeToAccount(tx: any, location: RestoLocationRow, customer: CustomerRow, paymentId: string, amountMinor: number, userId: string, now: Date): Promise<void> {
    await tx.insert(restoCreditEntries).values({ accountId: location.accountId, locationId: location.id, customerId: customer.id, paymentId, kind: 'charge', amountMinor, currency: location.currency, createdByUserId: userId, createdAt: now });
    await moveBalance(tx, customer.id, amountMinor);
}

/** Se anuló el cobro: la deuda se borra. Si ya la había pagado, queda con saldo a favor. */
export async function returnToAccount(tx: any, paymentId: string, userId: string | null, now: Date): Promise<void> {
    const [charge]: EntryRow[] = await tx.select().from(restoCreditEntries).where(and(eq(restoCreditEntries.paymentId, paymentId), eq(restoCreditEntries.kind, 'charge'))).limit(1);
    if (!charge) return;
    const { id: _id, createdAt: _createdAt, ...rest } = charge;
    await tx.insert(restoCreditEntries).values({ ...rest, kind: 'refund', createdByUserId: userId, createdAt: now });
    if (charge.customerId) await moveBalance(tx, charge.customerId, -charge.amountMinor);
}
