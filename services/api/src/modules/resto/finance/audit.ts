import { and, desc, eq, inArray, isNull, lt, or } from 'drizzle-orm';
import { z } from 'zod';
import { platformOutbox } from '../../../db/schema/platform-domain.js';
import { restoCashMovements, restoCustomers, restoIngredients, restoOrders, restoPaymentOrders, restoProducts } from '../../../db/schema/resto.js';
import { nameOf, userNames } from '../shared/users.js';
import { requirePermission, RESTO_VERTICAL, type RestoActor, type RestoLocationRow } from '../tenant/service.js';

/** Lo que un dueño querría poder revisar después. El día a día (pedidos, cobros) ya está en sus pantallas. */
const GROUPS = {
    orders: ['order.cancelled', 'order.discounted', 'payment.refunded'],
    cash: ['shift.closed', 'cash_movement.recorded', 'gift_card.voided', 'expense.recorded', 'expense.updated', 'expense.paid', 'expense.reopened', 'expense.deleted', 'credit.limit_changed', 'credit.paid', 'credit.payment_voided'],
    menu: ['offer.changed', 'price_rule.changed', 'product.archived', 'ingredient.wasted', 'ingredient.counted', 'stock_transfer.sent', 'stock_transfer.received', 'stock_transfer.cancelled'],
    settings: ['location.settings_updated', 'location.capability_changed', 'customer.points_adjusted', 'customer.deleted', 'campaign.created', 'campaign.cancelled'],
} as const;
const PAGE = 50;

export const auditQuerySchema = z.object({
    group: z.enum(['all', ...Object.keys(GROUPS)] as ['all', keyof typeof GROUPS]).default('all'),
    before: z.coerce.number().int().positive().optional(),
});

export type AuditEntryDto = {
    seq: number; type: string; at: string;
    /** null = el sistema o un cliente. */
    by: string | null;
    /** De qué se trata: "#123", el producto, el ingrediente o el motivo. */
    subject: string | null;
    details: Record<string, unknown>;
    /** Quién lo autorizó con su clave, si la persona de `by` no podía hacerlo sola. */
    approvedBy: string | null;
};

/** Los eventos ya guardados son la auditoría: no se editan ni se borran. */
export async function listAudit(db: any, actor: RestoActor, location: RestoLocationRow, query: z.output<typeof auditQuerySchema>): Promise<{ items: AuditEntryDto[]; next: number | null }> {
    requirePermission(actor, 'sensitive:read');
    const types: string[] = query.group === 'all' ? Object.values(GROUPS).flat() : [...GROUPS[query.group]];
    const rows: Array<typeof platformOutbox.$inferSelect> = await db.select().from(platformOutbox).where(and(
        eq(platformOutbox.vertical, RESTO_VERTICAL), inArray(platformOutbox.type, types),
        // Carta y clientes son del negocio entero: no llevan local.
        or(eq(platformOutbox.locationId, location.id), and(isNull(platformOutbox.locationId), eq(platformOutbox.businessId, actor.businessId))),
        query.before ? lt(platformOutbox.seq, query.before) : undefined,
    )).orderBy(desc(platformOutbox.seq)).limit(PAGE + 1);
    const page = rows.slice(0, PAGE);
    const payload = (row: (typeof rows)[number]) => row.payload as Record<string, any>;
    const idsOf = (kind: string) => [...new Set(page.filter((row) => row.aggregateType === kind).map((row) => row.aggregateId))];
    const lookup = async (table: any, column: any, ids: string[]): Promise<Array<[string, string]>> =>
        ids.length ? (await db.select({ id: table.id, value: column }).from(table).where(inArray(table.id, ids))).map((row: any) => [row.id, row.value]) : [];
    const payments = idsOf('payment');
    const movements = page.map((row) => payload(row).movementId).filter((id): id is string => typeof id === 'string');
    const paid: Array<{ id: string; number: number }> = payments.length ? await db.select({ id: restoPaymentOrders.paymentId, number: restoOrders.number }).from(restoPaymentOrders)
        .innerJoin(restoOrders, eq(restoOrders.id, restoPaymentOrders.orderId)).where(inArray(restoPaymentOrders.paymentId, payments)) : [];
    const [orders, products, ingredients, customers, reasons, names] = await Promise.all([
        lookup(restoOrders, restoOrders.number, idsOf('order')), lookup(restoProducts, restoProducts.name, idsOf('product')), lookup(restoIngredients, restoIngredients.name, idsOf('ingredient')),
        lookup(restoCustomers, restoCustomers.name, idsOf('customer')), lookup(restoCashMovements, restoCashMovements.reason, movements), userNames(db, page.flatMap((row) => [row.actorId, payload(row).approvedBy ?? null])),
    ]);
    const subjects = new Map<string, string>([...orders.map(([id, number]): [string, string] => [id, `#${number}`]), ...products, ...ingredients, ...customers, ...reasons]);
    const subject = (row: (typeof rows)[number]): string | null => {
        const data = payload(row);
        if (row.aggregateType === 'payment') return paid.filter((item) => item.id === row.aggregateId).map((item) => `#${item.number}`).join(', ') || null;
        return data.label ?? data.name ?? subjects.get(data.movementId ?? row.aggregateId) ?? null;
    };
    return {
        items: page.map((row) => ({ seq: row.seq, type: row.type, at: row.occurredAt.toISOString(), by: row.actorType === 'user' ? nameOf(names, row.actorId) : null, subject: subject(row), details: payload(row), approvedBy: nameOf(names, payload(row).approvedBy ?? null) })),
        next: rows.length > PAGE ? page[PAGE - 1].seq : null,
    };
}
