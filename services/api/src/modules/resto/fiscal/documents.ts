import { and, asc, desc, eq, inArray, lte, sql } from 'drizzle-orm';
import {
    restoFiscalDocuments,
    restoLocations,
    restoOrderItems,
    restoOrders,
    restoPaymentItems,
    restoPaymentOrders,
    restoPayments,
    type RestoFiscalStatus,
    type RestoPaymentMethod,
} from '../../../db/schema/resto.js';
import { OpenFacturaError, type OpenFacturaGateway } from '../../openfactura/client.js';
import { DomainError } from '../../platform/domain/errors.js';
import { buildEvent, type CommandContext, type DomainEventEnvelope } from '../../platform/domain/events.js';
import { writeOutbox, type OutboxHandler } from '../../platform/domain/outbox.js';
import { newPublicToken } from '../ordering/service.js';
import { localDate } from '../reports/service.js';
import { parseLocationSettings } from '../shared/flags.js';
import { requirePermission, RESTO_VERTICAL, type RestoActor, type RestoLocationRow } from '../tenant/service.js';
import { fiscalSupported, getFiscalAccount, type FiscalAccount } from './account.js';
import { buildCreditNoteDte, buildReceiptDte, CREDIT_NOTE, EXEMPT_RECEIPT, RECEIPT, receiptLines, splitTax } from './dte.js';
import { fiscalDocumentFailedV1, fiscalDocumentIssuedV1 } from './events.js';

export type FiscalDocumentRow = typeof restoFiscalDocuments.$inferSelect;
type PaymentRow = typeof restoPayments.$inferSelect;

export type FiscalDocumentDto = {
    id: string;
    kind: 'receipt' | 'credit_note';
    status: RestoFiscalStatus;
    folio: number | null;
    testMode: boolean;
    /** Existe solo si tiene folio: identifica la página pública con el PDF. */
    publicToken: string | null;
    totalMinor: number;
    lastError: string | null;
    /** Se envió y nunca hubo respuesta: hay que mirar en OpenFactura antes de repetir. */
    needsCheck: boolean;
};

const MINUTE = 60_000;
/** La clave de repetición segura dura 24 h en el proveedor; una hora de margen. */
const SAFE_RETRY_MS = 23 * 60 * MINUTE;
const RETRY_MINUTES = [1, 2, 5, 15, 30, 60];
const LEASE_MS = 2 * MINUTE;

export function toFiscalDto(row: FiscalDocumentRow): FiscalDocumentDto {
    return {
        id: row.id,
        kind: row.kind,
        status: row.status,
        folio: row.folio,
        testMode: row.testMode,
        publicToken: row.folio ? row.publicToken : null,
        totalMinor: row.totalMinor,
        lastError: row.status === 'failed' || row.status === 'rejected' ? row.lastError : null,
        needsCheck: row.status === 'failed' && row.uncertain,
    };
}

export async function fiscalDocumentsFor(dbOrTx: any, paymentIds: string[]): Promise<Map<string, FiscalDocumentDto[]>> {
    const byPayment = new Map<string, FiscalDocumentDto[]>();
    if (paymentIds.length === 0) return byPayment;
    const rows: FiscalDocumentRow[] = await dbOrTx.select().from(restoFiscalDocuments)
        .where(inArray(restoFiscalDocuments.paymentId, paymentIds)).orderBy(asc(restoFiscalDocuments.createdAt));
    for (const row of rows) byPayment.set(row.paymentId, [...byPayment.get(row.paymentId) ?? [], toFiscalDto(row)]);
    return byPayment;
}

/** Deja la boleta en cola. El envío lo hace el proceso de emisión, fuera de la transacción del cobro. */
async function queueReceipt(tx: any, account: FiscalAccount, location: RestoLocationRow, payment: PaymentRow, now: Date): Promise<FiscalDocumentRow | null> {
    const linked: Array<{ order: typeof restoOrders.$inferSelect; amountMinor: number }> = await tx.select({ order: restoOrders, amountMinor: restoPaymentOrders.amountMinor })
        .from(restoPaymentOrders).innerJoin(restoOrders, eq(restoOrders.id, restoPaymentOrders.orderId))
        .where(eq(restoPaymentOrders.paymentId, payment.id)).orderBy(asc(restoOrders.number));
    const items: Array<typeof restoOrderItems.$inferSelect> = linked.length === 0 ? [] : await tx.select().from(restoOrderItems)
        .where(inArray(restoOrderItems.orderId, linked.map(({ order }) => order.id))).orderBy(asc(restoOrderItems.position));
    const covered: Array<{ itemId: string; quantity: number }> = await tx.select({ itemId: restoPaymentItems.orderItemId, quantity: restoPaymentItems.quantity })
        .from(restoPaymentItems).where(eq(restoPaymentItems.paymentId, payment.id));
    const split = covered.flatMap(({ itemId, quantity }) => {
        const item = items.find((candidate) => candidate.id === itemId);
        return item ? [{ name: item.name, quantity, unitPriceMinor: item.unitPriceMinor }] : [];
    });
    const lines = receiptLines(linked.map(({ order, amountMinor }) => ({
        ...order,
        paidByThisMinor: amountMinor,
        items: items.filter((item) => item.orderId === order.id),
    })), split, payment.amountMinor);
    const rate = parseLocationSettings(location.settings).taxRateBasisPoints;
    const [row]: FiscalDocumentRow[] = await tx.insert(restoFiscalDocuments).values({
        accountId: payment.accountId,
        locationId: payment.locationId,
        paymentId: payment.id,
        kind: 'receipt',
        dteType: rate === 0 ? EXEMPT_RECEIPT : RECEIPT,
        testMode: account.testMode,
        publicToken: newPublicToken(),
        issuedOn: localDate(location.timezone, now),
        // La propina voluntaria no es parte de la venta y no lleva IVA: queda fuera de la boleta.
        ...splitTax(payment.amountMinor, rate),
        lines,
        nextAttemptAt: now,
    }).onConflictDoNothing().returning();
    return row ?? null;
}

async function loadPayment(tx: any, paymentId: string): Promise<{ payment: PaymentRow; location: RestoLocationRow } | null> {
    const [row] = await tx.select({ payment: restoPayments, location: restoLocations }).from(restoPayments)
        .innerJoin(restoLocations, eq(restoLocations.id, restoPayments.locationId)).where(eq(restoPayments.id, paymentId)).limit(1);
    return row ?? null;
}

async function onRefunded(tx: any, paymentId: string, now: Date): Promise<void> {
    const [receipt]: FiscalDocumentRow[] = await tx.select().from(restoFiscalDocuments)
        .where(and(eq(restoFiscalDocuments.paymentId, paymentId), eq(restoFiscalDocuments.kind, 'receipt'))).limit(1).for('update');
    if (!receipt || receipt.status === 'cancelled' || receipt.status === 'rejected') return;
    if (!receipt.folio && !receipt.uncertain) {
        // Nunca salió de aquí: no hay nada que anular ante el SII.
        await tx.update(restoFiscalDocuments).set({ status: 'cancelled', nextAttemptAt: null, updatedAt: now }).where(eq(restoFiscalDocuments.id, receipt.id));
        return;
    }
    const loaded = await loadPayment(tx, paymentId);
    if (!loaded) return;
    await tx.insert(restoFiscalDocuments).values({
        accountId: receipt.accountId,
        locationId: receipt.locationId,
        paymentId,
        kind: 'credit_note',
        dteType: CREDIT_NOTE,
        referenceId: receipt.id,
        testMode: receipt.testMode,
        publicToken: newPublicToken(),
        issuedOn: localDate(loaded.location.timezone, now),
        netMinor: receipt.netMinor,
        taxMinor: receipt.taxMinor,
        exemptMinor: receipt.exemptMinor,
        totalMinor: receipt.totalMinor,
        lines: { items: [], discountMinor: 0 },
        nextAttemptAt: now,
    }).onConflictDoNothing();
}

/** Cobro → boleta; devolución → nota de crédito. Va por el outbox: un problema tributario nunca frena la caja. */
export const restoFiscalHandler: OutboxHandler = {
    name: 'resto.fiscal',
    accepts: (event) => event.vertical === 'resto' && (event.type === 'payment.captured' || event.type === 'payment.refunded'),
    async handle(event, tx) {
        const now = new Date();
        if (event.type === 'payment.refunded') return onRefunded(tx, event.aggregateId, now);
        const account = await getFiscalAccount(tx, event.businessId);
        if (!account) return;
        const payload = event.payload as { method: RestoPaymentMethod; needsReview: boolean; amountMinor: number };
        // Un pago por revisar puede terminar devuelto: la boleta la decide una persona.
        if (payload.needsReview || payload.amountMinor <= 0 || !account.autoMethods.includes(payload.method)) return;
        const loaded = await loadPayment(tx, event.aggregateId);
        // Lo cobrado antes de conectar no se emite solo.
        if (!loaded || !fiscalSupported(loaded.location) || event.occurredAt < account.connectedAt) return;
        await queueReceipt(tx, account, loaded.location, loaded.payment, now);
    },
};

/** Boleta pedida a mano: tarjeta, un cobro anterior a la conexión o uno que estaba por revisar. */
export async function requestReceiptCommand(tx: any, actor: RestoActor, location: RestoLocationRow, paymentId: string): Promise<void> {
    requirePermission(actor, 'payments:capture');
    const account = await getFiscalAccount(tx, location.accountId);
    if (!account || !fiscalSupported(location)) throw new DomainError('precondition_failed', 'Conecta la boleta electrónica en Ajustes.', { reason: 'fiscal_not_connected' });
    const [payment]: PaymentRow[] = await tx.select().from(restoPayments)
        .where(and(eq(restoPayments.id, paymentId), eq(restoPayments.locationId, location.id))).limit(1).for('update');
    if (!payment) throw new DomainError('not_found', 'No encontramos ese cobro.');
    if (payment.status !== 'captured') throw new DomainError('conflict', 'Solo se emite boleta de un cobro vigente.');
    if (payment.amountMinor <= 0) throw new DomainError('conflict', 'Este cobro no tiene monto para emitir una boleta.');
    if (!await queueReceipt(tx, account, location, payment, new Date())) throw new DomainError('conflict', 'Este cobro ya tiene su boleta.');
}

export async function retryDocumentCommand(tx: any, actor: RestoActor, location: RestoLocationRow, documentId: string, confirmedNotIssued: boolean): Promise<string> {
    requirePermission(actor, 'payments:capture');
    const [row]: FiscalDocumentRow[] = await tx.select().from(restoFiscalDocuments)
        .where(and(eq(restoFiscalDocuments.id, documentId), eq(restoFiscalDocuments.locationId, location.id))).limit(1).for('update');
    if (!row) throw new DomainError('not_found', 'No encontramos ese documento.');
    if (row.status !== 'failed') throw new DomainError('conflict', 'Este documento no necesita reintentarse.');
    if (row.uncertain && !confirmedNotIssued) {
        throw new DomainError('conflict', 'Revisa primero en OpenFactura si este documento ya se emitió.', { reason: 'may_be_issued' });
    }
    const now = new Date();
    await tx.update(restoFiscalDocuments).set({
        status: 'pending', attempts: 0, firstAttemptAt: null, uncertain: false, lastError: null,
        issuedOn: localDate(location.timezone, now), nextAttemptAt: now, updatedAt: now,
    }).where(eq(restoFiscalDocuments.id, row.id));
    return row.paymentId;
}

/** Documentos que alguien tiene que resolver. */
export async function listFiscalIssues(db: any, location: RestoLocationRow): Promise<Array<FiscalDocumentDto & { paymentId: string; createdAt: string }>> {
    const rows: FiscalDocumentRow[] = await db.select().from(restoFiscalDocuments)
        .where(and(eq(restoFiscalDocuments.locationId, location.id), inArray(restoFiscalDocuments.status, ['failed', 'rejected'])))
        .orderBy(desc(restoFiscalDocuments.createdAt)).limit(50);
    return rows.map((row) => ({ ...toFiscalDto(row), paymentId: row.paymentId, createdAt: row.createdAt.toISOString() }));
}

// ── Emisión ──────────────────────────────────────────────────────────────────

type Patch = Partial<typeof restoFiscalDocuments.$inferInsert>;

async function settle(db: any, row: FiscalDocumentRow, patch: Patch, event?: DomainEventEnvelope): Promise<void> {
    await db.transaction(async (tx: any) => {
        // Solo si nadie más lo movió mientras se hablaba con el proveedor.
        const updated = await tx.update(restoFiscalDocuments).set({ ...patch, updatedAt: new Date() })
            .where(and(eq(restoFiscalDocuments.id, row.id), eq(restoFiscalDocuments.status, row.status))).returning({ id: restoFiscalDocuments.id });
        if (updated.length > 0 && event) await writeOutbox(tx, [event]);
    });
}

const systemContext = (row: FiscalDocumentRow): CommandContext => ({
    actor: { type: 'system' }, vertical: RESTO_VERTICAL, businessId: row.accountId, locationId: row.locationId, correlationId: row.id, causationId: null,
});

const failure = (row: FiscalDocumentRow, reason: string) => buildEvent(fiscalDocumentFailedV1, systemContext(row), {
    aggregateId: row.id, payload: { paymentId: row.paymentId, kind: row.kind, reason: reason.slice(0, 300) },
});

const fail = (db: any, row: FiscalDocumentRow, reason: string, uncertain = false) =>
    settle(db, row, { status: 'failed', lastError: reason.slice(0, 300), uncertain, nextAttemptAt: null }, failure(row, reason));

/** Lo que se le dice al dueño; el detalle técnico va en la segunda parte. */
function explain(error: OpenFacturaError): string {
    if (error.status === 401 || error.status === 403) return 'OpenFactura rechazó la llave. Vuelve a conectar la cuenta en Ajustes.';
    if (error.code === 'OF-07') return 'No quedan folios disponibles. Revisa tu cuenta en OpenFactura.';
    if (error.code === 'OF-04') return 'Hay un problema con la firma electrónica de tu empresa. Revísala en OpenFactura.';
    return `OpenFactura no pudo emitirla: ${error.message}`;
}

async function issueDocument(db: any, gateway: OpenFacturaGateway, account: FiscalAccount, row: FiscalDocumentRow, now: Date): Promise<void> {
    let dte: Record<string, unknown>;
    if (row.kind === 'credit_note') {
        const [original]: FiscalDocumentRow[] = await db.select().from(restoFiscalDocuments).where(eq(restoFiscalDocuments.id, row.referenceId as string)).limit(1);
        if (!original.folio) {
            const never = original.status === 'cancelled' || original.status === 'rejected' || (original.status === 'failed' && !original.uncertain);
            // Si la boleta nunca existió, no hay nada que anular; si aún no se sabe, se espera.
            return settle(db, row, never
                ? { status: 'cancelled', nextAttemptAt: null, uncertain: false }
                : { attempts: 0, firstAttemptAt: null, uncertain: false, nextAttemptAt: new Date(now.getTime() + 5 * MINUTE) });
        }
        if (original.status === 'rejected') return settle(db, row, { status: 'cancelled', nextAttemptAt: null, uncertain: false });
        dte = buildCreditNoteDte(row, account.issuer, { dteType: original.dteType, folio: original.folio, issuedOn: original.issuedOn });
    } else {
        dte = buildReceiptDte(row, account.issuer);
    }
    try {
        const { token, folio } = await gateway.issue(account, dte, row.id);
        await settle(db, row, {
            status: 'issued', folio, providerToken: token, uncertain: false, lastError: null, attempts: 0,
            issuedAt: now, nextAttemptAt: new Date(now.getTime() + 3 * MINUTE),
        }, buildEvent(fiscalDocumentIssuedV1, systemContext(row), {
            aggregateId: row.id,
            payload: { paymentId: row.paymentId, kind: row.kind, dteType: row.dteType, folio, totalMinor: row.totalMinor, testMode: row.testMode },
        }));
    } catch (error) {
        if (error instanceof OpenFacturaError && error.definitive) return fail(db, row, explain(error));
        const message = error instanceof Error ? error.message : String(error);
        const minutes = RETRY_MINUTES[Math.min(row.attempts - 1, RETRY_MINUTES.length - 1)];
        await settle(db, row, { lastError: message.slice(0, 300), nextAttemptAt: new Date(now.getTime() + minutes * MINUTE) });
    }
}

/** El SII responde después de emitir. Se consulta cada vez con más calma y se deja a los tres días. */
async function checkSii(db: any, gateway: OpenFacturaGateway, account: FiscalAccount, row: FiscalDocumentRow, now: Date): Promise<void> {
    const age = now.getTime() - (row.issuedAt ?? now).getTime();
    const later = age > 72 * 60 * MINUTE ? null : new Date(now.getTime() + Math.max(5 * MINUTE, Math.min(age, 6 * 60 * MINUTE)));
    let status;
    try {
        status = await gateway.getSiiStatus(account, row.providerToken as string);
    } catch (error) {
        console.warn('[resto] no se pudo consultar un documento en OpenFactura', row.id, error);
        return settle(db, row, { nextAttemptAt: later });
    }
    if (status === 'accepted') return settle(db, row, { status, nextAttemptAt: null });
    if (status === 'pending') return settle(db, row, { nextAttemptAt: later });
    const reason = 'El SII rechazó el documento. Revísalo en OpenFactura.';
    return settle(db, row, { status: 'rejected', lastError: reason, nextAttemptAt: null }, failure(row, reason));
}

/** Procesa el siguiente documento pendiente. `false` si no hay ninguno. */
export async function processNextDocument(db: any, gateway: OpenFacturaGateway, now: Date = new Date()): Promise<boolean> {
    const claimed: FiscalDocumentRow | null = await db.transaction(async (tx: any) => {
        const [row]: FiscalDocumentRow[] = await tx.select().from(restoFiscalDocuments)
            .where(and(lte(restoFiscalDocuments.nextAttemptAt, now), inArray(restoFiscalDocuments.status, ['pending', 'issued'])))
            .orderBy(asc(restoFiscalDocuments.nextAttemptAt)).limit(1).for('update', { skipLocked: true });
        if (!row) return null;
        const [updated]: FiscalDocumentRow[] = await tx.update(restoFiscalDocuments).set({
            // Si el proceso se cae a mitad, otro lo retoma con la misma clave.
            nextAttemptAt: new Date(now.getTime() + LEASE_MS),
            ...(row.status === 'pending' ? { attempts: sql`${restoFiscalDocuments.attempts} + 1`, firstAttemptAt: row.firstAttemptAt ?? now, uncertain: true } : {}),
        }).where(eq(restoFiscalDocuments.id, row.id)).returning();
        // `uncertain` de antes de reservar: dice si un intento anterior quedó sin respuesta.
        return { ...updated, uncertain: row.uncertain };
    });
    if (!claimed) return false;

    const account = await getFiscalAccount(db, claimed.accountId);
    if (claimed.status === 'issued') {
        if (account && account.testMode === claimed.testMode) await checkSii(db, gateway, account, claimed, now);
        else await settle(db, claimed, { nextAttemptAt: null });
    } else if (!account || account.testMode !== claimed.testMode) {
        await fail(db, claimed, 'La cuenta de OpenFactura cambió antes de emitirla.', claimed.uncertain);
    } else if (claimed.uncertain && now.getTime() - (claimed.firstAttemptAt as Date).getTime() > SAFE_RETRY_MS) {
        await fail(db, claimed, 'OpenFactura no confirmó si se emitió. Búscala en tu cuenta antes de reintentar.', true);
    } else {
        await issueDocument(db, gateway, account, claimed, now);
    }
    return true;
}

export function startFiscalWorker(db: any, gateway: OpenFacturaGateway, options: { intervalMs?: number; onProcessed?: () => void } = {}): { stop: () => void } {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const schedule = (delay: number) => {
        if (stopped) return;
        timer = setTimeout(async () => {
            let worked = false;
            try {
                worked = await processNextDocument(db, gateway);
                if (worked) options.onProcessed?.();
            } catch (error) {
                console.error('[resto] emisión de documentos', error);
            }
            // El proveedor acepta 100 consultas por minuto: a lo más una por segundo.
            schedule(worked ? 1000 : options.intervalMs ?? 4000);
        }, delay);
        timer.unref?.();
    };
    schedule(2000);
    return {
        stop: () => {
            stopped = true;
            clearTimeout(timer);
        },
    };
}

