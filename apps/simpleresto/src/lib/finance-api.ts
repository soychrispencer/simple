import { request, type RestoPaymentMethod, type RestoResult } from './resto-api';

/** Finanzas (Fase 20): gastos, cuentas de clientes, resultado del mes y auditoría. */
export const EXPENSE_CATEGORY = {
    purchases: 'Compras de ingredientes', payroll: 'Sueldos', rent: 'Arriendo', utilities: 'Luz, agua y servicios', supplies: 'Insumos y envases', marketing: 'Publicidad',
    maintenance: 'Mantención y equipos', fees: 'Comisiones y reparto', taxes: 'Impuestos y permisos', other: 'Otros gastos',
} as const;
export type ExpenseCategory = keyof typeof EXPENSE_CATEGORY;
export const EXPENSE_SOURCE = { transfer: 'Transferencia', till: 'Efectivo de la caja', card: 'Tarjeta', cash: 'Efectivo fuera de la caja' } as const;
export type ExpenseSource = keyof typeof EXPENSE_SOURCE;

export type RestoExpense = {
    id: string; category: ExpenseCategory; supplier: string | null; description: string | null; documentNumber: string | null; amountMinor: number; taxMinor: number;
    incurredOn: string; dueOn: string | null; paidOn: string | null; paidFrom: ExpenseSource | null; overdue: boolean; repeats: boolean; fromPurchase: boolean; by: string | null;
};
export type RestoExpenseList = { items: RestoExpense[]; pendingMinor: number; overdueMinor: number; owed: Array<{ supplier: string | null; count: number; totalMinor: number }> };
export type ExpensePayment = { paidOn: string; from: ExpenseSource };
export type ExpenseInput = Pick<RestoExpense, 'supplier' | 'description' | 'documentNumber' | 'amountMinor' | 'taxMinor' | 'incurredOn' | 'dueOn' | 'repeats'> & { category: ExpenseCategory };

export type FinanceMonth = {
    month: string; salesMinor: number; salesTaxMinor: number; netSalesMinor: number; foodCostMinor: number; wasteMinor: number;
    expenses: Array<{ category: ExpenseCategory; totalMinor: number }>; expensesMinor: number; resultMinor: number;
    cashIn: Array<{ source: RestoPaymentMethod | 'credit_payments' | 'gift_cards_sold'; totalMinor: number }>;
    cashOut: Array<{ category: ExpenseCategory; totalMinor: number }>; cashInMinor: number; cashOutMinor: number;
};
export type FinanceSummary = { currency: string; months: FinanceMonth[]; withoutRecipePercent: number; tipsMinor: number };

export type CreditAccount = { customerId: string; name: string; phone: string; limitMinor: number | null; balanceMinor: number; availableMinor: number; currency: string };
export type CreditMethod = 'cash' | 'card' | 'transfer';
export type CreditEntry = { id: string; kind: 'charge' | 'refund' | 'payment'; amountMinor: number; method: CreditMethod | null; orders: number[]; voided: boolean; by: string | null; createdAt: string };

export type AuditGroup = 'all' | 'orders' | 'cash' | 'menu' | 'settings';
export type AuditEntry = { seq: number; type: string; at: string; by: string | null; subject: string | null; details: Record<string, unknown>; /** Quién lo autorizó con su clave. */ approvedBy?: string | null };

const base = (locationId: string) => `/locations/${encodeURIComponent(locationId)}`;
export const financeApi = {
    summary: (locationId: string, month: string) => request<FinanceSummary>('GET', `${base(locationId)}/finance/summary?month=${month}`),
    /** Sin mes: lo pendiente. Con mes: lo pagado en él. */
    expenses: (locationId: string, month: string | null) => request<RestoExpenseList>('GET', `${base(locationId)}/finance/expenses${month ? `?month=${month}` : ''}`),
    createExpense: (locationId: string, input: ExpenseInput & { payment: ExpensePayment | null }, key: string) => request<RestoExpense>('POST', `${base(locationId)}/finance/expenses`, { body: input, idempotencyKey: key }),
    updateExpense: (locationId: string, id: string, input: ExpenseInput) => request<RestoExpense>('PUT', `${base(locationId)}/finance/expenses/${id}`, { body: input }),
    payExpense: (locationId: string, id: string, input: ExpensePayment, key: string) => request<RestoExpense>('POST', `${base(locationId)}/finance/expenses/${id}/pay`, { body: input, idempotencyKey: key }),
    reopenExpense: (locationId: string, id: string, key: string) => request<RestoExpense>('POST', `${base(locationId)}/finance/expenses/${id}/reopen`, { body: {}, idempotencyKey: key }),
    deleteExpense: (locationId: string, id: string): Promise<RestoResult<{ id: string }>> => request('DELETE', `${base(locationId)}/finance/expenses/${id}`),
    audit: (locationId: string, group: AuditGroup, before: number | null) => request<{ items: AuditEntry[]; next: number | null }>('GET', `${base(locationId)}/finance/audit?group=${group}${before ? `&before=${before}` : ''}`),

    creditAccounts: (locationId: string) => request<{ owedMinor: number; items: CreditAccount[] }>('GET', `${base(locationId)}/credit`),
    creditAccount: (locationId: string, customerId: string) => request<CreditAccount & { entries: CreditEntry[] }>('GET', `${base(locationId)}/credit/${customerId}`),
    setCreditLimit: (locationId: string, customerId: string, limitMinor: number | null) => request<CreditAccount>('PUT', `${base(locationId)}/credit/${customerId}`, { body: { limitMinor } }),
    payCredit: (locationId: string, customerId: string, input: { amountMinor: number; method: CreditMethod }, key: string) => request<CreditAccount>('POST', `${base(locationId)}/credit/${customerId}/payments`, { body: input, idempotencyKey: key }),
    voidCreditPayment: (locationId: string, entryId: string, key: string) => request<CreditAccount>('POST', `${base(locationId)}/credit/payments/${entryId}/void`, { body: {}, idempotencyKey: key }),
};
