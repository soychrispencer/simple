import { and, asc, desc, eq, gte, isNull, lt, sql } from 'drizzle-orm';
import { restoExpenses, type RestoExpenseCategory, type RestoExpenseSource, type restoPurchases } from '../../../db/schema/resto.js';
import { DomainError } from '../../platform/domain/errors.js';
import { buildEvent, type CommandContext, type DomainEventEnvelope } from '../../platform/domain/events.js';
import { writeOutbox } from '../../platform/domain/outbox.js';
import { localDate } from '../reports/service.js';
import { recordCashMovementCommand } from '../settlement/service.js';
import { nameOf, userNames } from '../shared/users.js';
import { requirePermission, type RestoActor, type RestoLocationRow } from '../tenant/service.js';
import { expenseDeletedV1, expensePaidV1, expenseRecordedV1, expenseReopenedV1, expenseUpdatedV1 } from './events.js';
import type { CreateExpenseInput, ExpensePayment, UpdateExpenseInput } from './schemas.js';

type ExpenseRow = typeof restoExpenses.$inferSelect;
type Output<T> = { value: T; events: DomainEventEnvelope[] };

export type ExpenseDto = {
    id: string; category: RestoExpenseCategory; supplier: string | null; description: string | null; documentNumber: string | null;
    amountMinor: number; taxMinor: number; incurredOn: string; dueOn: string | null; paidOn: string | null; paidFrom: RestoExpenseSource | null;
    overdue: boolean; repeats: boolean; fromPurchase: boolean; by: string | null;
};
export type ExpenseListDto = {
    items: ExpenseDto[];
    pendingMinor: number;
    overdueMinor: number;
    /** Cuánto se le debe a cada proveedor, de mayor a menor. */
    owed: Array<{ supplier: string | null; count: number; totalMinor: number }>;
};

const labelOf = (row: ExpenseRow) => row.supplier ?? row.description ?? 'Gasto';
const facts = (row: ExpenseRow) => ({ label: labelOf(row), category: row.category, amountMinor: row.amountMinor, currency: row.currency });
const toDto = (row: ExpenseRow, names: Map<string, string>, today: string): ExpenseDto => ({
    id: row.id, category: row.category, supplier: row.supplier, description: row.description, documentNumber: row.documentNumber, amountMinor: row.amountMinor, taxMinor: row.taxMinor,
    incurredOn: row.incurredOn, dueOn: row.dueOn, paidOn: row.paidOn, paidFrom: row.paidFrom, overdue: row.paidOn === null && row.dueOn !== null && row.dueOn < today,
    repeats: row.repeats, fromPurchase: row.purchaseId !== null, by: nameOf(names, row.createdByUserId),
});

/** Mismo día del mes siguiente; el 31 cae en el último día que exista. */
export function nextMonth(date: string): string {
    const [year, month, day] = date.split('-').map(Number);
    const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    return new Date(Date.UTC(year, month, Math.min(day, last))).toISOString().slice(0, 10);
}

/** `month` = lo pagado en ese mes; null = todo lo pendiente. */
export async function listExpenses(db: any, actor: RestoActor, location: RestoLocationRow, month: string | null): Promise<ExpenseListDto> {
    requirePermission(actor, 'sales:read');
    const own = eq(restoExpenses.locationId, location.id);
    const pending = and(own, isNull(restoExpenses.paidOn));
    const today = localDate(location.timezone);
    const total = sql<number>`coalesce(sum(${restoExpenses.amountMinor}), 0)::float8`;
    const [rows, owed, [overdue]] = await Promise.all([
        month
            ? db.select().from(restoExpenses).where(and(own, gte(restoExpenses.paidOn, `${month}-01`), lt(restoExpenses.paidOn, nextMonth(`${month}-01`)))).orderBy(desc(restoExpenses.paidOn), desc(restoExpenses.createdAt)).limit(500)
            : db.select().from(restoExpenses).where(pending).orderBy(sql`${restoExpenses.dueOn} asc nulls last`, asc(restoExpenses.incurredOn)).limit(500),
        db.select({ supplier: restoExpenses.supplier, count: sql<number>`count(*)::int`, totalMinor: total }).from(restoExpenses).where(pending).groupBy(restoExpenses.supplier).orderBy(desc(total)),
        db.select({ total }).from(restoExpenses).where(and(pending, lt(restoExpenses.dueOn, today))),
    ]);
    const names = await userNames(db, rows.map((row: ExpenseRow) => row.createdByUserId));
    return {
        items: rows.map((row: ExpenseRow) => toDto(row, names, today)),
        pendingMinor: owed.reduce((sum: number, row: { totalMinor: number }) => sum + row.totalMinor, 0), overdueMinor: overdue.total, owed,
    };
}

async function lockExpense(tx: any, location: RestoLocationRow, id: string): Promise<ExpenseRow> {
    const [row] = await tx.select().from(restoExpenses).where(and(eq(restoExpenses.id, id), eq(restoExpenses.locationId, location.id))).limit(1).for('update');
    if (!row) throw new DomainError('not_found', 'No encontramos ese gasto.');
    return row;
}

function assertPaymentDate(location: RestoLocationRow, payment: ExpensePayment, now: Date): void {
    const today = localDate(location.timezone, now);
    const fail = (message: string) => new DomainError('validation', message, { fieldErrors: { paidOn: message } });
    if (payment.paidOn > today) throw fail('La fecha de pago no puede ser futura.');
    // El efectivo sale del turno abierto ahora: no se puede sacar de una caja de otro día.
    if (payment.from === 'till' && payment.paidOn !== today) throw fail('Lo que sale de la caja se paga con fecha de hoy.');
}

/** Efectivo que sale de la caja abierta, o que vuelve si se deshace el pago. */
async function moveTill(tx: any, actor: RestoActor, context: CommandContext, location: RestoLocationRow, row: ExpenseRow, kind: 'in' | 'out'): Promise<DomainEventEnvelope[]> {
    if (row.paidFrom !== 'till' || row.amountMinor === 0) return [];
    const reason = `${kind === 'out' ? 'Pago' : 'Pago deshecho'}: ${labelOf(row)}`.slice(0, 120);
    return (await recordCashMovementCommand(tx, actor, context, location, { kind, amountMinor: row.amountMinor, reason })).events;
}

/** Un gasto mensual pagado deja creado el del mes siguiente. */
async function scheduleNext(tx: any, row: ExpenseRow): Promise<void> {
    if (!row.repeats || !row.paidOn) return;
    const { id: _id, createdAt: _createdAt, updatedAt: _updatedAt, ...rest } = row;
    await tx.insert(restoExpenses).values({ ...rest, documentNumber: null, incurredOn: nextMonth(row.incurredOn), dueOn: nextMonth(row.dueOn ?? row.incurredOn), paidOn: null, paidFrom: null });
    // La marca pasa a la nueva: deshacer y volver a pagar esta no crea otra más.
    await tx.update(restoExpenses).set({ repeats: false }).where(eq(restoExpenses.id, row.id));
}

async function finish(tx: any, location: RestoLocationRow, id: string, own: DomainEventEnvelope[], other: DomainEventEnvelope[] = []): Promise<Output<ExpenseDto>> {
    await writeOutbox(tx, own);
    const [row] = await tx.select().from(restoExpenses).where(eq(restoExpenses.id, id));
    return { value: toDto(row, await userNames(tx, [row.createdByUserId]), localDate(location.timezone)), events: [...other, ...own] };
}

export async function createExpenseCommand(tx: any, actor: RestoActor, context: CommandContext, location: RestoLocationRow, input: CreateExpenseInput): Promise<Output<ExpenseDto>> {
    requirePermission(actor, 'location:manage');
    const { payment, ...fields } = input;
    if (payment) assertPaymentDate(location, payment, context.now ?? new Date());
    const [row]: ExpenseRow[] = await tx.insert(restoExpenses).values({
        ...fields, accountId: actor.businessId, locationId: location.id, currency: location.currency, paidOn: payment?.paidOn ?? null, paidFrom: payment?.from ?? null, createdByUserId: actor.userId,
    }).returning();
    const cash = await moveTill(tx, actor, context, location, row, 'out');
    await scheduleNext(tx, row);
    return finish(tx, location, row.id, [buildEvent(expenseRecordedV1, context, { aggregateId: row.id, payload: { ...facts(row), paid: payment !== null } })], cash);
}

/** Una compra ingresada en Inventario deja aquí su factura, pagada o por pagar. */
export async function expenseFromPurchase(
    tx: any, actor: RestoActor, context: CommandContext, location: RestoLocationRow, purchase: typeof restoPurchases.$inferSelect,
    input: { totalMinor: number; dueOn: string | null; paidFrom: RestoExpenseSource | null } | null,
): Promise<void> {
    const totalMinor = input?.totalMinor ?? purchase.totalMinor;
    if (totalMinor < purchase.totalMinor) {
        const message = 'El total de la factura no puede ser menor que la suma de sus líneas.';
        throw new DomainError('validation', message, { fieldErrors: { 'payment.totalMinor': message } });
    }
    const paidFrom = input ? input.paidFrom : 'transfer';
    // Lo que sale de la caja sale hoy, aunque la factura sea de antes.
    const paidOn = paidFrom === 'till' ? localDate(location.timezone, context.now) : purchase.purchasedOn;
    const [row]: ExpenseRow[] = await tx.insert(restoExpenses).values({
        accountId: actor.businessId, locationId: location.id, purchaseId: purchase.id, category: 'purchases', supplier: purchase.supplier, documentNumber: purchase.documentNumber,
        currency: location.currency, amountMinor: totalMinor, taxMinor: totalMinor - purchase.totalMinor, incurredOn: purchase.purchasedOn, dueOn: paidFrom ? null : input?.dueOn ?? null,
        paidOn: paidFrom ? paidOn : null, paidFrom, createdByUserId: actor.userId,
    }).returning();
    await moveTill(tx, actor, context, location, row, 'out');
}

export async function updateExpenseCommand(tx: any, actor: RestoActor, context: CommandContext, location: RestoLocationRow, id: string, input: UpdateExpenseInput): Promise<Output<ExpenseDto>> {
    requirePermission(actor, 'location:manage');
    const row = await lockExpense(tx, location, id);
    if (row.purchaseId) throw new DomainError('conflict', 'Este gasto viene de una compra de Inventario y no se edita aquí.');
    if (row.paidOn && input.amountMinor !== row.amountMinor) throw new DomainError('conflict', 'Ya está pagado. Deshaz el pago para cambiar el monto.', { fieldErrors: { amountMinor: 'Deshaz el pago para cambiarlo.' } });
    // Pagado antes de marcarlo como mensual: la próxima se crea ahora.
    const [updated]: ExpenseRow[] = await tx.update(restoExpenses).set({ ...input, updatedAt: new Date() }).where(eq(restoExpenses.id, id)).returning();
    await scheduleNext(tx, updated);
    return finish(tx, location, id, [buildEvent(expenseUpdatedV1, context, { aggregateId: id, payload: { ...facts(updated), previousAmountMinor: row.amountMinor } })]);
}

export async function payExpenseCommand(tx: any, actor: RestoActor, context: CommandContext, location: RestoLocationRow, id: string, input: ExpensePayment): Promise<Output<ExpenseDto>> {
    requirePermission(actor, 'location:manage');
    const row = await lockExpense(tx, location, id);
    if (row.paidOn) throw new DomainError('conflict', 'Este gasto ya está pagado.');
    assertPaymentDate(location, input, context.now ?? new Date());
    const [paid]: ExpenseRow[] = await tx.update(restoExpenses).set({ paidOn: input.paidOn, paidFrom: input.from, updatedAt: new Date() }).where(eq(restoExpenses.id, id)).returning();
    const cash = await moveTill(tx, actor, context, location, paid, 'out');
    await scheduleNext(tx, paid);
    return finish(tx, location, id, [buildEvent(expensePaidV1, context, { aggregateId: id, payload: { ...facts(paid), from: input.from } })], cash);
}

export async function reopenExpenseCommand(tx: any, actor: RestoActor, context: CommandContext, location: RestoLocationRow, id: string): Promise<Output<ExpenseDto>> {
    requirePermission(actor, 'location:manage');
    const row = await lockExpense(tx, location, id);
    if (!row.paidOn) throw new DomainError('conflict', 'Este gasto no está pagado.');
    const cash = await moveTill(tx, actor, context, location, row, 'in');
    await tx.update(restoExpenses).set({ paidOn: null, paidFrom: null, updatedAt: new Date() }).where(eq(restoExpenses.id, id));
    return finish(tx, location, id, [buildEvent(expenseReopenedV1, context, { aggregateId: id, payload: facts(row) })], cash);
}

export async function deleteExpenseCommand(tx: any, actor: RestoActor, context: CommandContext, location: RestoLocationRow, id: string): Promise<Output<{ id: string }>> {
    requirePermission(actor, 'location:manage');
    const row = await lockExpense(tx, location, id);
    if (row.purchaseId) throw new DomainError('conflict', 'Este gasto viene de una compra de Inventario y no se borra aquí.');
    if (row.paidOn) throw new DomainError('conflict', 'Ya está pagado. Deshaz el pago antes de borrarlo.');
    await tx.delete(restoExpenses).where(eq(restoExpenses.id, id));
    const events = [buildEvent(expenseDeletedV1, context, { aggregateId: id, payload: facts(row) })];
    await writeOutbox(tx, events);
    return { value: { id }, events };
}
