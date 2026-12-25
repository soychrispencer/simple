import { z } from 'zod';
import { RESTO_EXPENSE_CATEGORIES, RESTO_EXPENSE_SOURCES } from '../../../db/schema/resto.js';
import { defineEvent } from '../../platform/domain/events.js';

/** Finanzas. Ver docs/SIMPLERESTO_DOMAIN.md §4. */
const amount = z.number().int().min(0);
const currency = z.string().length(3);
const expense = { label: z.string(), category: z.enum(RESTO_EXPENSE_CATEGORIES), amountMinor: amount, currency };

export const expenseRecordedV1 = defineEvent('expense.recorded', 1, 'expense', z.object({ ...expense, paid: z.boolean() }));
export const expenseUpdatedV1 = defineEvent('expense.updated', 1, 'expense', z.object({ ...expense, previousAmountMinor: amount }));
export const expensePaidV1 = defineEvent('expense.paid', 1, 'expense', z.object({ ...expense, from: z.enum(RESTO_EXPENSE_SOURCES) }));
export const expenseReopenedV1 = defineEvent('expense.reopened', 1, 'expense', z.object(expense));
export const expenseDeletedV1 = defineEvent('expense.deleted', 1, 'expense', z.object(expense));

/** `limitMinor` null = se le cerró la cuenta corriente. */
export const creditLimitChangedV1 = defineEvent('credit.limit_changed', 1, 'customer', z.object({ from: amount.nullable(), to: amount.nullable(), currency }));
export const creditPaidV1 = defineEvent('credit.paid', 1, 'customer', z.object({ entryId: z.string(), amountMinor: amount, method: z.enum(['cash', 'card', 'transfer']), balanceMinor: z.number().int(), currency }));
export const creditPaymentVoidedV1 = defineEvent('credit.payment_voided', 1, 'customer', z.object({ entryId: z.string(), amountMinor: amount, balanceMinor: z.number().int(), currency }));
