import { and, asc, desc, eq, gt, gte, inArray, isNull, ne, or, sql } from 'drizzle-orm';
import {
    restoCashMovements,
    restoOrders,
    restoPaymentItems,
    restoPaymentOrders,
    restoPayments,
    restoShifts,
    type RestoPaymentMethod,
    type RestoPaymentStatus,
} from '../../../db/schema/resto.js';
import { DomainError } from '../../platform/domain/errors.js';
import { buildEvent, type CommandContext, type DomainEventEnvelope } from '../../platform/domain/events.js';
import { writeOutbox } from '../../platform/domain/outbox.js';
import { closeSettledCounterOrders, loadOrderingLocation, loadOrderItems } from '../ordering/service.js';
import { isRestoFeatureEnabled, parseLocationSettings } from '../shared/flags.js';
import { fiscalSupported, getFiscalAccount } from '../fiscal/account.js';
import { fiscalDocumentsFor, type FiscalDocumentDto } from '../fiscal/documents.js';
import { nameOf, userNames } from '../shared/users.js';
import { requirePermission, type RestoActor, type RestoLocationRow } from '../tenant/service.js';
import {
    cashMovementRecordedV1,
    paymentCapturedV1,
    paymentRefundedV1,
    shiftClosedV1,
    shiftOpenedV1,
} from './events.js';
import { lockGiftCardFor, redeemGiftCard, returnToGiftCard } from '../customers/gift-cards.js';
import { chargeToAccount, lockCreditFor, returnToAccount } from '../finance/credit.js';
import { cancelPendingLinks, guestReservations, orderIdsOf, paidQuantities, refreshPaid, type PaymentRow } from './ledger.js';
import { getRestoMercadoPagoAccount } from './mercadopago-account.js';
import type { CapturePaymentInput, CashMovementInput, ChargeInput, CloseShiftInput, OpenShiftInput, RefundPaymentInput } from './schemas.js';
import { dueOf, planPayment, type PaymentPlan } from './split.js';

type ShiftRow = typeof restoShifts.$inferSelect;
type OrderRow = typeof restoOrders.$inferSelect;
type CommandOutput<T> = { value: T; events: DomainEventEnvelope[] };

// ── DTOs ─────────────────────────────────────────────────────────────────────

export type MethodTotals = Record<RestoPaymentMethod, number>;

export type ShiftDto = {
    id: string;
    status: 'open' | 'closed';
    currency: string;
    openingFloatMinor: number;
    openedAt: string;
    openedBy: string | null;
    closedAt: string | null;
    closedBy: string | null;
    closingNote: string | null;
    /** Cobrado en el turno menos lo anulado en él. */
    salesMinor: number;
    byMethod: MethodTotals;
    paymentCount: number;
    /** Propinas del turno, aparte de la venta. */
    tipsMinor: number;
    /** Lo que está en la caja en billetes: ya cuenta en `expectedCashMinor`. */
    cashTipsMinor: number;
    tipsByPerson: Array<{ name: string | null; totalMinor: number }>;
    cashInMinor: number;
    cashOutMinor: number;
    /** Fondo + efectivo cobrado y sus propinas − efectivo devuelto + entradas − retiros. */
    expectedCashMinor: number;
    countedCashMinor: number | null;
    differenceMinor: number | null;
};

export type PaymentDto = {
    id: string;
    method: RestoPaymentMethod;
    status: RestoPaymentStatus;
    /** Venta cobrada, sin la propina. */
    amountMinor: number;
    tipMinor: number;
    tipFor: string | null;
    currency: string;
    receivedMinor: number | null;
    changeMinor: number | null;
    tableName: string | null;
    orders: Array<{ id: string; number: number }>;
    createdBy: string | null;
    createdAt: string;
    capturedAt: string | null;
    refundedAt: string | null;
    refundReason: string | null;
    needsReview: boolean;
    checkoutUrl: string | null;
    /** Terminal Point a la que se envió; null si es enlace o cobro en caja. */
    terminalId: string | null;
    expiresAt: string | null;
    /** Boleta y, si se devolvió, su nota de crédito. */
    fiscal: FiscalDocumentDto[];
};

export type CashMovementDto = {
    id: string;
    kind: 'in' | 'out';
    amountMinor: number;
    reason: string;
    createdBy: string | null;
    createdAt: string;
};

export type TillDto = {
    shift: ShiftDto | null;
    payments: PaymentDto[];
    movements: CashMovementDto[];
    mercadoPagoConnected: boolean;
    /** null = sin boleta electrónica conectada. */
    fiscal: { testMode: boolean } | null;
};

async function toPaymentDtos(dbOrTx: any, rows: PaymentRow[]): Promise<PaymentDto[]> {
    if (rows.length === 0) return [];
    const links: Array<{ paymentId: string; id: string; number: number }> = await dbOrTx.select({
        paymentId: restoPaymentOrders.paymentId,
        id: restoOrders.id,
        number: restoOrders.number,
    })
        .from(restoPaymentOrders)
        .innerJoin(restoOrders, eq(restoOrders.id, restoPaymentOrders.orderId))
        .where(inArray(restoPaymentOrders.paymentId, rows.map((row) => row.id)))
        .orderBy(asc(restoOrders.number));
    const names = await userNames(dbOrTx, rows.flatMap((row) => [row.createdByUserId, row.tipUserId]));
    const fiscal = await fiscalDocumentsFor(dbOrTx, rows.map((row) => row.id));
    return rows.map((row) => ({
        id: row.id,
        method: row.method as RestoPaymentMethod,
        status: row.status as RestoPaymentStatus,
        amountMinor: row.amountMinor,
        tipMinor: row.tipMinor,
        tipFor: row.tipMinor > 0 ? nameOf(names, row.tipUserId) : null,
        currency: row.currency,
        receivedMinor: row.receivedMinor,
        changeMinor: row.receivedMinor === null ? null : row.receivedMinor - row.amountMinor - row.tipMinor,
        tableName: row.tableName,
        orders: links.filter((link) => link.paymentId === row.id).map(({ id, number }) => ({ id, number })),
        createdBy: nameOf(names, row.createdByUserId),
        createdAt: row.createdAt.toISOString(),
        capturedAt: row.capturedAt?.toISOString() ?? null,
        refundedAt: row.refundedAt?.toISOString() ?? null,
        refundReason: row.refundReason,
        needsReview: row.needsReview && row.status === 'captured',
        terminalId: row.terminalId,
        checkoutUrl: row.status === 'pending' ? row.checkoutUrl : null,
        expiresAt: row.expiresAt?.toISOString() ?? null,
        fiscal: fiscal.get(row.id) ?? [],
    }));
}

export async function paymentView(dbOrTx: any, paymentId: string): Promise<PaymentDto> {
    const rows: PaymentRow[] = await dbOrTx.select().from(restoPayments).where(eq(restoPayments.id, paymentId)).limit(1);
    if (rows.length === 0) throw new DomainError('not_found', 'No encontramos ese cobro.');
    return (await toPaymentDtos(dbOrTx, rows))[0];
}

const emptyTotals = (): MethodTotals => ({ cash: 0, card_manual: 0, mercadopago: 0, other: 0, gift_card: 0, platform: 0, customer_credit: 0 });

async function toShiftDtos(dbOrTx: any, rows: ShiftRow[]): Promise<ShiftDto[]> {
    if (rows.length === 0) return [];
    const ids = rows.map((row) => row.id);
    // Un cobro anulado suma en el turno en que se cobró y resta en el que se anuló.
    const captured: Array<{ shiftId: string; method: RestoPaymentMethod; total: number; count: number }> = await dbOrTx.select({
        shiftId: restoPayments.shiftId,
        method: restoPayments.method,
        total: sql<number>`sum(${restoPayments.amountMinor})::float8`,
        // Lo cobrado y anulado en el mismo turno no cuenta como cobro.
        count: sql<number>`(count(*) filter (where ${restoPayments.refundShiftId} is distinct from ${restoPayments.shiftId}))::int`,
    }).from(restoPayments)
        .where(and(inArray(restoPayments.shiftId, ids), inArray(restoPayments.status, ['captured', 'refunded'])))
        .groupBy(restoPayments.shiftId, restoPayments.method);
    const refunded: Array<{ shiftId: string; method: RestoPaymentMethod; total: number }> = await dbOrTx.select({
        shiftId: restoPayments.refundShiftId,
        method: restoPayments.method,
        total: sql<number>`sum(${restoPayments.amountMinor})::float8`,
    }).from(restoPayments)
        .where(and(inArray(restoPayments.refundShiftId, ids), eq(restoPayments.status, 'refunded')))
        .groupBy(restoPayments.refundShiftId, restoPayments.method);
    const movements: Array<{ shiftId: string; kind: 'in' | 'out'; total: number }> = await dbOrTx.select({
        shiftId: restoCashMovements.shiftId,
        kind: restoCashMovements.kind,
        total: sql<number>`sum(${restoCashMovements.amountMinor})::float8`,
    }).from(restoCashMovements)
        .where(inArray(restoCashMovements.shiftId, ids))
        .groupBy(restoCashMovements.shiftId, restoCashMovements.kind);
    const tipTotals = (shiftColumn: typeof restoPayments.shiftId | typeof restoPayments.refundShiftId, statuses: RestoPaymentStatus[]): Promise<Array<{ shiftId: string; method: RestoPaymentMethod; userId: string | null; total: number }>> => dbOrTx.select({
        shiftId: shiftColumn,
        method: restoPayments.method,
        userId: restoPayments.tipUserId,
        total: sql<number>`sum(${restoPayments.tipMinor})::float8`,
    }).from(restoPayments)
        .where(and(inArray(shiftColumn, ids), inArray(restoPayments.status, statuses), gt(restoPayments.tipMinor, 0)))
        .groupBy(shiftColumn, restoPayments.method, restoPayments.tipUserId);
    const tips = [
        ...await tipTotals(restoPayments.shiftId, ['captured', 'refunded']),
        ...(await tipTotals(restoPayments.refundShiftId, ['refunded'])).map((entry) => ({ ...entry, total: -entry.total })),
    ];
    const names = await userNames(dbOrTx, [...rows.flatMap((row) => [row.openedByUserId, row.closedByUserId]), ...tips.map((entry) => entry.userId)]);

    return rows.map((row) => {
        const byMethod = emptyTotals();
        let paymentCount = 0;
        for (const entry of captured) {
            if (entry.shiftId !== row.id) continue;
            byMethod[entry.method] += entry.total;
            paymentCount += entry.count;
        }
        for (const entry of refunded) if (entry.shiftId === row.id) byMethod[entry.method] -= entry.total;
        const movementTotal = (kind: 'in' | 'out') => movements.find((entry) => entry.shiftId === row.id && entry.kind === kind)?.total ?? 0;
        const cashInMinor = movementTotal('in');
        const cashOutMinor = movementTotal('out');
        const own = tips.filter((entry) => entry.shiftId === row.id);
        const cashTipsMinor = own.reduce((sum, entry) => sum + (entry.method === 'cash' ? entry.total : 0), 0);
        const byPerson = new Map<string | null, number>();
        for (const entry of own) byPerson.set(entry.userId, (byPerson.get(entry.userId) ?? 0) + entry.total);
        const expectedCashMinor = row.expectedCashMinor ?? row.openingFloatMinor + byMethod.cash + cashTipsMinor + cashInMinor - cashOutMinor;
        return {
            id: row.id,
            status: row.status as 'open' | 'closed',
            currency: row.currency,
            openingFloatMinor: row.openingFloatMinor,
            openedAt: row.openedAt.toISOString(),
            openedBy: nameOf(names, row.openedByUserId),
            closedAt: row.closedAt?.toISOString() ?? null,
            closedBy: nameOf(names, row.closedByUserId),
            closingNote: row.closingNote,
            salesMinor: Object.values(byMethod).reduce((sum, value) => sum + value, 0),
            byMethod,
            paymentCount,
            tipsMinor: own.reduce((sum, entry) => sum + entry.total, 0),
            cashTipsMinor,
            tipsByPerson: [...byPerson].filter(([, totalMinor]) => totalMinor !== 0)
                .map(([userId, totalMinor]) => ({ name: nameOf(names, userId), totalMinor }))
                .sort((a, b) => b.totalMinor - a.totalMinor),
            cashInMinor,
            cashOutMinor,
            expectedCashMinor,
            countedCashMinor: row.countedCashMinor,
            differenceMinor: row.countedCashMinor === null ? null : row.countedCashMinor - expectedCashMinor,
        };
    });
}

// ── Local y turno ────────────────────────────────────────────────────────────

export async function loadSettlementLocation(dbOrTx: any, actor: RestoActor, locationId: string): Promise<RestoLocationRow> {
    const location = await loadOrderingLocation(dbOrTx, actor, locationId);
    if (!isRestoFeatureEnabled(parseLocationSettings(location.settings), 'settlement')) {
        throw new DomainError('feature_disabled', 'La caja aún no está disponible para este local.');
    }
    return location;
}

/** Turno abierto. `lock: 'share'` impide que se cierre mientras se registra un cobro. */
export async function findOpenShift(dbOrTx: any, locationId: string, lock?: 'share' | 'update'): Promise<ShiftRow | null> {
    let query = dbOrTx.select().from(restoShifts)
        .where(and(eq(restoShifts.locationId, locationId), eq(restoShifts.status, 'open')))
        .limit(1);
    if (lock) query = query.for(lock);
    const [row] = await query;
    return row ?? null;
}

async function requireOpenShift(tx: any, locationId: string, lock: 'share' | 'update'): Promise<ShiftRow> {
    const shift = await findOpenShift(tx, locationId, lock);
    if (!shift) throw new DomainError('precondition_failed', 'Abre la caja para continuar.', { reason: 'shift_closed' });
    return shift;
}

// ── Lecturas ─────────────────────────────────────────────────────────────────

export async function getTill(db: any, actor: RestoActor, location: RestoLocationRow): Promise<TillDto> {
    requirePermission(actor, 'payments:capture');
    const shift = await findOpenShift(db, location.id);
    const recent = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const rows: PaymentRow[] = await db.select().from(restoPayments)
        .where(and(
            eq(restoPayments.locationId, location.id),
            ne(restoPayments.status, 'failed'),
            ne(restoPayments.status, 'cancelled'),
            or(
                ...(shift ? [eq(restoPayments.shiftId, shift.id), eq(restoPayments.refundShiftId, shift.id)] : []),
                // Enlaces en curso, pagos que llegaron con la caja cerrada y lo que hay que revisar.
                and(eq(restoPayments.status, 'pending'), gte(restoPayments.expiresAt, new Date())),
                and(isNull(restoPayments.shiftId), eq(restoPayments.status, 'captured'), gte(restoPayments.capturedAt, recent)),
                and(eq(restoPayments.needsReview, true), eq(restoPayments.status, 'captured')),
            ),
        ))
        .orderBy(desc(sql`coalesce(${restoPayments.capturedAt}, ${restoPayments.createdAt})`))
        .limit(300);
    const movements: Array<typeof restoCashMovements.$inferSelect> = shift
        ? await db.select().from(restoCashMovements).where(eq(restoCashMovements.shiftId, shift.id)).orderBy(desc(restoCashMovements.createdAt))
        : [];
    const names = await userNames(db, movements.map((row) => row.createdByUserId));
    const fiscalAccount = fiscalSupported(location) ? await getFiscalAccount(db, location.accountId) : null;
    return {
        shift: shift ? (await toShiftDtos(db, [shift]))[0] : null,
        payments: await toPaymentDtos(db, rows),
        movements: movements.map((row) => ({
            id: row.id,
            kind: row.kind,
            amountMinor: row.amountMinor,
            reason: row.reason,
            createdBy: nameOf(names, row.createdByUserId),
            createdAt: row.createdAt.toISOString(),
        })),
        fiscal: fiscalAccount ? { testMode: fiscalAccount.testMode } : null,
        mercadoPagoConnected: Boolean(await getRestoMercadoPagoAccount(db, location.accountId)),
    };
}

export async function listClosedShifts(db: any, actor: RestoActor, location: RestoLocationRow): Promise<ShiftDto[]> {
    requirePermission(actor, 'sales:read');
    const rows: ShiftRow[] = await db.select().from(restoShifts)
        .where(and(eq(restoShifts.locationId, location.id), eq(restoShifts.status, 'closed')))
        .orderBy(desc(restoShifts.closedAt))
        .limit(30);
    return toShiftDtos(db, rows);
}

// ── Commands: turno ──────────────────────────────────────────────────────────

export async function openShiftCommand(
    tx: any,
    actor: RestoActor,
    context: CommandContext,
    location: RestoLocationRow,
    input: OpenShiftInput,
): Promise<CommandOutput<ShiftDto>> {
    requirePermission(actor, 'shift:manage');
    // El índice único decide si dos personas abren a la vez.
    const [row]: ShiftRow[] = await tx.insert(restoShifts).values({
        accountId: actor.businessId,
        locationId: location.id,
        currency: location.currency,
        openingFloatMinor: input.openingFloatMinor,
        openedByUserId: actor.userId,
        openedAt: context.now ?? new Date(),
    }).onConflictDoNothing().returning();
    if (!row) throw new DomainError('conflict', 'La caja ya está abierta.');
    const event = buildEvent(shiftOpenedV1, { ...context, locationId: location.id }, {
        aggregateId: row.id,
        payload: { openingFloatMinor: row.openingFloatMinor, currency: row.currency },
    });
    await writeOutbox(tx, [event]);
    return { value: (await toShiftDtos(tx, [row]))[0], events: [event] };
}

export async function closeShiftCommand(
    tx: any,
    actor: RestoActor,
    context: CommandContext,
    location: RestoLocationRow,
    shiftId: string,
    input: CloseShiftInput,
): Promise<CommandOutput<ShiftDto>> {
    requirePermission(actor, 'shift:manage');
    const [row]: ShiftRow[] = await tx.select().from(restoShifts)
        .where(and(eq(restoShifts.id, shiftId), eq(restoShifts.locationId, location.id)))
        .limit(1)
        .for('update');
    if (!row) throw new DomainError('not_found', 'No encontramos esa caja.');
    if (row.status === 'closed') throw new DomainError('conflict', 'Esta caja ya se cerró.');
    const { expectedCashMinor } = (await toShiftDtos(tx, [row]))[0];
    const [closed]: ShiftRow[] = await tx.update(restoShifts).set({
        status: 'closed',
        expectedCashMinor,
        countedCashMinor: input.countedCashMinor,
        closingNote: input.note,
        closedByUserId: actor.userId,
        closedAt: context.now ?? new Date(),
    }).where(eq(restoShifts.id, row.id)).returning();
    const event = buildEvent(shiftClosedV1, { ...context, locationId: location.id }, {
        aggregateId: row.id,
        payload: {
            expectedCashMinor,
            countedCashMinor: input.countedCashMinor,
            differenceMinor: input.countedCashMinor - expectedCashMinor,
            currency: row.currency,
        },
    });
    await writeOutbox(tx, [event]);
    return { value: (await toShiftDtos(tx, [closed]))[0], events: [event] };
}

export async function recordCashMovementCommand(
    tx: any,
    actor: RestoActor,
    context: CommandContext,
    location: RestoLocationRow,
    input: CashMovementInput,
): Promise<CommandOutput<ShiftDto>> {
    requirePermission(actor, 'shift:manage');
    // `update`: dos retiros simultáneos no pueden sacar más de lo que hay.
    const shift = await requireOpenShift(tx, location.id, 'update');
    if (input.kind === 'out') {
        const { expectedCashMinor } = (await toShiftDtos(tx, [shift]))[0];
        if (input.amountMinor > expectedCashMinor) {
            throw new DomainError('validation', 'No hay tanto efectivo en la caja.', { fieldErrors: { amountMinor: 'Supera el efectivo que debería haber.' } });
        }
    }
    const [movement] = await tx.insert(restoCashMovements).values({
        accountId: actor.businessId,
        locationId: location.id,
        shiftId: shift.id,
        kind: input.kind,
        amountMinor: input.amountMinor,
        reason: input.reason,
        createdByUserId: actor.userId,
        createdAt: context.now ?? new Date(),
    }).returning();
    const event = buildEvent(cashMovementRecordedV1, { ...context, locationId: location.id }, {
        aggregateId: shift.id,
        payload: { movementId: movement.id, kind: input.kind, amountMinor: input.amountMinor, currency: shift.currency },
    });
    await writeOutbox(tx, [event]);
    return { value: (await toShiftDtos(tx, [shift]))[0], events: [event] };
}

// ── Commands: cobros ─────────────────────────────────────────────────────────

export type LockedCharge = PaymentPlan & {
    orders: OrderRow[];
    tableName: string | null;
    tipMinor: number;
    /** Quien atendió; si no fue una sola persona, quien cobra. */
    tipUserId: string | null;
};

/** Bloquea los pedidos, verifica que se puedan cobrar juntos y calcula cuánto. */
export async function lockChargeableOrders(
    tx: any,
    location: RestoLocationRow,
    input: ChargeInput,
    userId: string | null,
    /** Paga un cliente desde su teléfono: no se le ofrece lo que otro ya está pagando. */
    guestKey: string | null = null,
): Promise<LockedCharge> {
    const { orderIds } = input;
    const orders: OrderRow[] = await tx.select().from(restoOrders)
        .where(and(inArray(restoOrders.id, orderIds), eq(restoOrders.locationId, location.id)))
        .orderBy(asc(restoOrders.id))
        .for('update');
    if (orders.length !== orderIds.length) throw new DomainError('not_found', 'No encontramos alguno de los pedidos.');
    const cancelled = orders.find((order) => order.status === 'cancelled');
    if (cancelled) throw new DomainError('conflict', `El pedido #${cancelled.number} está anulado.`);
    const paid = orders.find((order) => order.paidAt);
    if (paid) throw new DomainError('conflict', `El pedido #${paid.number} ya está pagado.`, { reason: 'already_paid' });
    if (orders.some((order) => order.currency !== orders[0].currency)) {
        throw new DomainError('conflict', 'Los pedidos tienen monedas distintas. Cóbralos por separado.');
    }
    const byItems = input.split?.kind === 'items';
    const items = byItems ? await loadOrderItems(tx, orderIds) : new Map();
    const paidItems = byItems ? await paidQuantities(tx, orderIds) : new Map<string, number>();
    const reserved = guestKey ? await guestReservations(tx, orderIds, guestKey, new Date()) : null;
    if (reserved && orders.every((order) => dueOf(order) <= (reserved.amounts.get(order.id) ?? 0))) {
        throw new DomainError('conflict', 'Otra persona de la mesa está pagando el resto de la cuenta. Espera unos minutos.', { reason: 'reserved' });
    }
    const plan = planPayment(orders.map((order) => ({
        ...order,
        paidMinor: order.paidMinor + (reserved?.amounts.get(order.id) ?? 0),
        items: (items.get(order.id) ?? []).map((item: any) => ({ ...item, paidQuantity: (paidItems.get(item.id) ?? 0) + (reserved?.items.get(item.id) ?? 0) })),
    })), input.split);
    if (input.expectedAmountMinor !== null && input.expectedAmountMinor !== plan.amountMinor) {
        throw new DomainError('conflict', 'La cuenta cambió mientras cobrabas. Revisa el nuevo monto.', { reason: 'amount_changed', amountMinor: plan.amountMinor });
    }
    if (input.tipMinor > plan.amountMinor) {
        const message = 'La propina no puede superar lo que se cobra.';
        throw new DomainError('validation', message, { fieldErrors: { tipMinor: message } });
    }
    const tables = new Set(orders.map((order) => order.tableName));
    const attendedBy = new Set(orders.map((order) => order.createdByUserId).filter(Boolean));
    return {
        ...plan,
        orders,
        tableName: tables.size === 1 ? orders[0].tableName : null,
        tipMinor: input.tipMinor,
        tipUserId: input.tipMinor === 0 ? null : attendedBy.size === 1 ? [...attendedBy][0] : userId,
    };
}

/** Deja escrito qué pedidos, y qué productos si se dividió así, cubre el cobro. */
export async function insertPaymentLines(tx: any, paymentId: string, plan: PaymentPlan): Promise<void> {
    await tx.insert(restoPaymentOrders).values(plan.allocations.map((item) => ({ paymentId, ...item })));
    if (plan.items.length > 0) await tx.insert(restoPaymentItems).values(plan.items.map((item) => ({ paymentId, ...item })));
}

/** Efectivo, tarjeta en máquina propia u otro medio: alguien del equipo confirma que recibió el pago. */
export async function capturePaymentCommand(
    tx: any,
    actor: RestoActor,
    context: CommandContext,
    location: RestoLocationRow,
    input: CapturePaymentInput,
): Promise<CommandOutput<PaymentDto>> {
    requirePermission(actor, 'payments:capture');
    const charge = await lockChargeableOrders(tx, location, input, actor.userId);
    const { orders, amountMinor, tipMinor, tableName } = charge;
    const received = input.method === 'cash' ? input.receivedMinor : null;
    if (received !== null && received < amountMinor + tipMinor) {
        throw new DomainError('validation', 'El efectivo recibido no alcanza para el total.', { fieldErrors: { receivedMinor: 'Falta efectivo para cubrir el total.' } });
    }
    const orderIds = charge.allocations.map((item) => item.orderId);
    // Si había un enlace de Mercado Pago por esta cuenta, ya no debe poder pagarse.
    const cancelledLinks = await cancelPendingLinks(tx, { ...context, locationId: location.id }, input.orderIds);
    const shift = await requireOpenShift(tx, location.id, 'share');
    const now = context.now ?? new Date();
    const giftCard = input.method === 'gift_card' ? await lockGiftCardFor(tx, location, input.giftCardCode, amountMinor, tipMinor) : null;
    const debtor = input.method === 'customer_credit' ? await lockCreditFor(tx, location, input.customerId, amountMinor, tipMinor) : null;
    const [payment]: PaymentRow[] = await tx.insert(restoPayments).values({
        accountId: actor.businessId,
        locationId: location.id,
        shiftId: shift.id,
        tableName,
        method: input.method,
        status: 'captured',
        amountMinor,
        tipMinor,
        tipUserId: charge.tipUserId,
        currency: orders[0].currency,
        receivedMinor: received,
        createdByUserId: actor.userId,
        capturedAt: now,
        createdAt: now,
        updatedAt: now,
    }).returning();
    if (giftCard) await redeemGiftCard(tx, giftCard, payment.id, amountMinor, now);
    if (debtor) await chargeToAccount(tx, location, debtor, payment.id, amountMinor, actor.userId, now);
    await insertPaymentLines(tx, payment.id, charge);
    await refreshPaid(tx, orderIds, now);
    const events: DomainEventEnvelope[] = [...cancelledLinks, buildEvent(paymentCapturedV1, { ...context, locationId: location.id }, {
        aggregateId: payment.id,
        payload: { orderIds, method: input.method, amountMinor, tipMinor, currency: payment.currency, shiftId: shift.id, needsReview: false },
    }), ...await closeSettledCounterOrders(tx, context, location, orderIds)];
    await writeOutbox(tx, events);
    return { value: await paymentView(tx, payment.id), events };
}

/**
 * Anula un cobro registrado a mano. Los de Mercado Pago se devuelven en Mercado
 * Pago, que mueve el dinero y nos avisa; aquí no se finge una devolución.
 */
export async function refundPaymentCommand(
    tx: any,
    actor: RestoActor,
    context: CommandContext,
    location: RestoLocationRow,
    paymentId: string,
    input: RefundPaymentInput,
): Promise<CommandOutput<PaymentDto>> {
    requirePermission(actor, 'orders:cancel');
    const orderIds = await orderIdsOf(tx, paymentId);
    await lockOrders(tx, location.id, orderIds);
    const [payment]: PaymentRow[] = await tx.select().from(restoPayments)
        .where(and(eq(restoPayments.id, paymentId), eq(restoPayments.locationId, location.id)))
        .limit(1)
        .for('update');
    if (!payment) throw new DomainError('not_found', 'No encontramos ese cobro.');
    if (payment.status === 'refunded') return { value: await paymentView(tx, payment.id), events: [] };
    if (payment.status !== 'captured') throw new DomainError('conflict', 'Este cobro no se ha pagado.');
    if (payment.method === 'mercadopago') {
        throw new DomainError('conflict', 'Devuelve este pago desde tu cuenta de Mercado Pago. Al hacerlo, se actualiza aquí solo.');
    }
    if (payment.method === 'platform') throw new DomainError('conflict', 'Lo cobró la app de delivery. Anula el pedido y la app le devuelve el dinero al cliente.');
    const shift = await requireOpenShift(tx, location.id, 'share');
    const event = await markRefunded(tx, context, payment, orderIds, { shiftId: shift.id, userId: actor.userId, reason: input.reason, approvedBy: actor.approvedBy });
    await writeOutbox(tx, [event]);
    return { value: await paymentView(tx, payment.id), events: [event] };
}

export async function lockOrders(tx: any, locationId: string, orderIds: string[]): Promise<OrderRow[]> {
    if (orderIds.length === 0) return [];
    return tx.select().from(restoOrders)
        .where(and(inArray(restoOrders.id, orderIds), eq(restoOrders.locationId, locationId)))
        .orderBy(asc(restoOrders.id))
        .for('update');
}

/** Con los pedidos y el cobro ya bloqueados. */
export async function markRefunded(
    tx: any,
    context: CommandContext,
    payment: PaymentRow,
    orderIds: string[],
    input: { shiftId: string | null; userId: string | null; reason: string | null; approvedBy?: string },
): Promise<DomainEventEnvelope> {
    const now = context.now ?? new Date();
    await tx.update(restoPayments).set({
        status: 'refunded',
        refundShiftId: input.shiftId,
        refundedByUserId: input.userId,
        refundedAt: now,
        refundReason: input.reason,
        updatedAt: now,
    }).where(eq(restoPayments.id, payment.id));
    if (payment.method === 'gift_card') await returnToGiftCard(tx, payment.id, now);
    if (payment.method === 'customer_credit') await returnToAccount(tx, payment.id, input.userId, now);
    await refreshPaid(tx, orderIds, now);
    return buildEvent(paymentRefundedV1, { ...context, locationId: payment.locationId }, {
        aggregateId: payment.id,
        payload: {
            orderIds,
            method: payment.method as RestoPaymentMethod,
            amountMinor: payment.amountMinor,
            tipMinor: payment.tipMinor,
            currency: payment.currency,
            reason: input.reason,
            approvedBy: input.approvedBy,
        },
    });
}
