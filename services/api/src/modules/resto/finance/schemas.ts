import { z } from 'zod';
import { RESTO_EXPENSE_CATEGORIES, RESTO_EXPENSE_SOURCES } from '../../../db/schema/resto.js';
import { dateSchema } from '../reports/service.js';

const amount = z.number().int('Usa un monto entero.').min(1, 'Escribe un monto mayor que cero.').max(2_000_000_000, 'El monto es demasiado alto.');
const text = (max: number) => z.string().trim().max(max, `Usa hasta ${max} caracteres.`).nullable().default(null).transform((value) => value || null);

const paid = z.object({ paidOn: dateSchema, from: z.enum(RESTO_EXPENSE_SOURCES) });
export type ExpensePayment = z.infer<typeof paid>;

const expenseFields = z.object({
    /** Las compras de inventario se ingresan en Inventario, que además suma las existencias. */
    category: z.enum(RESTO_EXPENSE_CATEGORIES).exclude(['purchases']),
    supplier: text(120),
    description: text(160),
    documentNumber: text(40),
    amountMinor: amount,
    taxMinor: z.number().int().min(0).default(0),
    incurredOn: dateSchema,
    dueOn: dateSchema.nullable().default(null),
    repeats: z.boolean().default(false),
});
type Fields = z.infer<typeof expenseFields>;
const coherent = (value: Fields, issue: z.RefinementCtx) => {
    if (value.taxMinor > value.amountMinor) issue.addIssue({ code: 'custom', path: ['taxMinor'], message: 'El impuesto no puede superar el total.' });
    if (!value.supplier && !value.description) issue.addIssue({ code: 'custom', path: ['description'], message: 'Escribe a quién le pagas o qué es.' });
};
export const createExpenseSchema = expenseFields.extend({ payment: paid.nullable().default(null) }).superRefine(coherent);
export type CreateExpenseInput = z.infer<typeof createExpenseSchema>;
export const updateExpenseSchema = expenseFields.superRefine(coherent);
export type UpdateExpenseInput = z.infer<typeof updateExpenseSchema>;
export const payExpenseSchema = paid;

export const monthSchema = z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/, 'Elige un mes.');

export const creditLimitSchema = z.object({ limitMinor: amount.nullable() });
export const creditPaymentSchema = z.object({ amountMinor: amount, method: z.enum(['cash', 'card', 'transfer']) });
export type CreditPaymentInput = z.infer<typeof creditPaymentSchema>;
