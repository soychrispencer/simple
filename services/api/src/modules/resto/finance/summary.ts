import { and, eq, gte, inArray, isNull, lt, sql } from 'drizzle-orm';
import {
    restoCreditEntries, restoExpenses, restoGiftCards, restoOrderItems, restoOrders, restoPaymentOrders, restoPayments, restoRecipeItems, restoStockMovements,
    type RestoExpenseCategory, type RestoPaymentMethod,
} from '../../../db/schema/resto.js';
import { requirePermission, type RestoActor, type RestoLocationRow } from '../tenant/service.js';
import { nextMonth } from './expenses.js';

export type FinanceMonthDto = {
    month: string;
    /** Lo cobrado (incluye lo que quedó a cuenta), sin propinas. */
    salesMinor: number;
    salesTaxMinor: number;
    netSalesMinor: number;
    /** Ingredientes que gastaron las ventas, según las recetas. */
    foodCostMinor: number;
    wasteMinor: number;
    expenses: Array<{ category: RestoExpenseCategory; totalMinor: number }>;
    expensesMinor: number;
    resultMinor: number;
    /** Dinero que de verdad entró y salió. */
    cashIn: Array<{ source: RestoPaymentMethod | 'credit_payments' | 'gift_cards_sold'; totalMinor: number }>;
    cashOut: Array<{ category: RestoExpenseCategory; totalMinor: number }>;
    cashInMinor: number;
    cashOutMinor: number;
};
export type FinanceSummaryDto = {
    currency: string;
    /** El mes pedido y los cinco anteriores, del más antiguo al más nuevo. */
    months: FinanceMonthDto[];
    /** Parte de la venta del mes de productos sin receta: su costo no está en el resultado. 0 a 100. */
    withoutRecipePercent: number;
    tipsMinor: number;
};

/** Lo que se cobra pero no trae dinero nuevo ese día: el dinero entró al vender la tarjeta o entrará con el abono. */
const NOT_CASH: string[] = ['gift_card', 'customer_credit'];

function previousMonths(month: string, count: number): string[] {
    const [year, index] = month.split('-').map(Number);
    return Array.from({ length: count }, (_, back) => new Date(Date.UTC(year, index - 1 - (count - 1 - back), 1)).toISOString().slice(0, 7));
}

/** Estado de resultados y flujo de caja por mes. Es gestión, no contabilidad: no reemplaza al contador. */
export async function getFinanceSummary(db: any, actor: RestoActor, location: RestoLocationRow, month: string): Promise<FinanceSummaryDto> {
    requirePermission(actor, 'sales:read');
    const { timezone } = location;
    const months = previousMonths(month, 6);
    const firstDay = `${months[0]}-01`;
    const lastDay = nextMonth(`${month}-01`);
    const midnight = (date: string) => sql`(${date}::timestamp at time zone ${timezone})`;
    const within = (column: any) => and(gte(column, midnight(firstDay)), lt(column, midnight(lastDay)));
    const monthOf = (column: any) => sql<string>`to_char(${column} at time zone ${sql.raw(`'${timezone.replace(/'/g, '')}'`)}, 'YYYY-MM')`;
    const dayMonth = (column: any) => sql<string>`left(${column}, 7)`;
    const captured = and(eq(restoPayments.locationId, location.id), eq(restoPayments.status, 'captured'), within(restoPayments.capturedAt));
    const sum = (value: any) => sql<number>`coalesce(sum(${value}), 0)::float8`;
    const lineSales = sum(restoOrderItems.lineTotalMinor);

    const [sales, taxes, stock, incurred, paid, abonos, gifts, [recipes]] = await Promise.all([
        db.select({ month: monthOf(restoPayments.capturedAt), method: restoPayments.method, totalMinor: sum(restoPayments.amountMinor), tipsMinor: sum(restoPayments.tipMinor) })
            .from(restoPayments).where(captured).groupBy(sql`1`, restoPayments.method),
        // Una cuenta dividida o pagada en dos meses reparte su impuesto en la misma proporción.
        db.select({ month: monthOf(restoPayments.capturedAt), totalMinor: sum(sql`${restoPaymentOrders.amountMinor}::float8 * ${restoOrders.taxMinor} / nullif(${restoOrders.totalMinor}, 0)`) })
            .from(restoPayments).innerJoin(restoPaymentOrders, eq(restoPaymentOrders.paymentId, restoPayments.id)).innerJoin(restoOrders, eq(restoOrders.id, restoPaymentOrders.orderId))
            .where(captured).groupBy(sql`1`),
        db.select({ month: monthOf(restoStockMovements.createdAt), waste: sql<boolean>`${restoStockMovements.kind} = 'waste'`, totalMinor: sum(sql`-${restoStockMovements.quantity} * coalesce(${restoStockMovements.unitCostMinor}, 0)`) })
            .from(restoStockMovements).where(and(eq(restoStockMovements.locationId, location.id), inArray(restoStockMovements.kind, ['sale', 'sale_reversal', 'waste']), within(restoStockMovements.createdAt)))
            .groupBy(sql`1`, sql`2`),
        // Las compras de ingredientes llegan al resultado como costo al venderse, no aquí.
        db.select({ month: dayMonth(restoExpenses.incurredOn), category: restoExpenses.category, totalMinor: sum(sql`${restoExpenses.amountMinor} - ${restoExpenses.taxMinor}`) })
            .from(restoExpenses).where(and(eq(restoExpenses.locationId, location.id), isNull(restoExpenses.purchaseId), gte(restoExpenses.incurredOn, firstDay), lt(restoExpenses.incurredOn, lastDay)))
            .groupBy(sql`1`, restoExpenses.category),
        db.select({ month: dayMonth(restoExpenses.paidOn), category: restoExpenses.category, totalMinor: sum(restoExpenses.amountMinor) })
            .from(restoExpenses).where(and(eq(restoExpenses.locationId, location.id), gte(restoExpenses.paidOn, firstDay), lt(restoExpenses.paidOn, lastDay)))
            .groupBy(sql`1`, restoExpenses.category),
        db.select({ month: monthOf(restoCreditEntries.createdAt), totalMinor: sum(restoCreditEntries.amountMinor) }).from(restoCreditEntries)
            .where(and(eq(restoCreditEntries.locationId, location.id), eq(restoCreditEntries.kind, 'payment'), isNull(restoCreditEntries.voidedAt), within(restoCreditEntries.createdAt))).groupBy(sql`1`),
        db.select({ month: monthOf(restoGiftCards.createdAt), totalMinor: sum(restoGiftCards.initialMinor) }).from(restoGiftCards)
            .where(and(eq(restoGiftCards.locationId, location.id), within(restoGiftCards.createdAt))).groupBy(sql`1`),
        db.select({ totalMinor: lineSales, missingMinor: sql<number>`coalesce(sum(${restoOrderItems.lineTotalMinor}) filter (where not exists (select 1 from ${restoRecipeItems} where ${restoRecipeItems.productId} = ${restoOrderItems.productId})), 0)::float8` })
            .from(restoOrderItems).innerJoin(restoOrders, eq(restoOrders.id, restoOrderItems.orderId))
            .where(and(eq(restoOrders.locationId, location.id), gte(restoOrders.paidAt, midnight(`${month}-01`)), lt(restoOrders.paidAt, midnight(lastDay)))),
    ]);

    type Row = { month: string; totalMinor: number };
    const total = (rows: Row[]) => Math.round(rows.reduce((acc, row) => acc + row.totalMinor, 0));
    const largest = <T extends { totalMinor: number }>(rows: T[]) => rows.filter((row) => row.totalMinor > 0).sort((a, b) => b.totalMinor - a.totalMinor);
    const byCategory = (rows: Array<Row & { category: RestoExpenseCategory }>, key: string) => largest(rows.filter((row) => row.month === key).map(({ category, totalMinor }) => ({ category, totalMinor })));
    return {
        currency: location.currency,
        months: months.map((key) => {
            const own = <T extends Row>(rows: T[]) => rows.filter((row) => row.month === key);
            const salesMinor = total(own(sales));
            const salesTaxMinor = total(own(taxes));
            const foodCostMinor = total(own(stock as Array<Row & { waste: boolean }>).filter((row) => !row.waste));
            const wasteMinor = total(own(stock as Array<Row & { waste: boolean }>).filter((row) => row.waste));
            const expenses = byCategory(incurred, key);
            const expensesMinor = expenses.reduce((acc, row) => acc + row.totalMinor, 0);
            const cashIn = largest([
                ...own(sales as Array<Row & { method: RestoPaymentMethod }>).filter((row) => !NOT_CASH.includes(row.method)).map((row) => ({ source: row.method, totalMinor: row.totalMinor })),
                { source: 'credit_payments' as const, totalMinor: total(own(abonos)) },
                { source: 'gift_cards_sold' as const, totalMinor: total(own(gifts)) },
            ]);
            const cashOut = byCategory(paid, key);
            const netSalesMinor = salesMinor - salesTaxMinor;
            return {
                month: key, salesMinor, salesTaxMinor, netSalesMinor, foodCostMinor, wasteMinor, expenses, expensesMinor, resultMinor: netSalesMinor - foodCostMinor - wasteMinor - expensesMinor,
                cashIn, cashOut, cashInMinor: cashIn.reduce((acc, row) => acc + row.totalMinor, 0), cashOutMinor: cashOut.reduce((acc, row) => acc + row.totalMinor, 0),
            };
        }),
        withoutRecipePercent: recipes.totalMinor > 0 ? Math.round((recipes.missingMinor / recipes.totalMinor) * 100) : 0,
        tipsMinor: sales.filter((row: Row) => row.month === month).reduce((acc: number, row: { tipsMinor: number }) => acc + row.tipsMinor, 0),
    };
}
