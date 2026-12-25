import type { Context, Hono } from 'hono';
import { z } from 'zod';
import type { CommandContext, DomainEventEnvelope } from '../../platform/domain/events.js';
import { loadCustomersLocation } from '../customers/service.js';
import { localDate } from '../reports/service.js';
import { loadSettlementLocation } from '../settlement/service.js';
import { commandContext, parseBody, parseUuid, readJson, requireIdempotencyKey, type RestoRouteKit } from '../shared/http.js';
import type { RestoActor, RestoLocationRow } from '../tenant/service.js';
import { auditQuerySchema, listAudit } from './audit.js';
import { getCreditAccount, listCreditAccounts, recordCreditPaymentCommand, setCreditLimitCommand, voidCreditPaymentCommand } from './credit.js';
import { createExpenseCommand, deleteExpenseCommand, listExpenses, payExpenseCommand, reopenExpenseCommand, updateExpenseCommand } from './expenses.js';
import { createExpenseSchema, creditLimitSchema, creditPaymentSchema, monthSchema, payExpenseSchema, updateExpenseSchema } from './schemas.js';
import { getFinanceSummary } from './summary.js';

type Load = (db: any, actor: RestoActor, locationId: string) => Promise<RestoLocationRow>;
const nothing = z.object({});

export function registerFinanceRoutes(app: Hono, { db, readActor, runCommand }: RestoRouteKit): void {
    const base = '/locations/:locationId';
    const locationParam = (c: Context) => parseUuid(c.req.param('locationId'), 'Local');
    /** La cuenta corriente necesita además los clientes activos. */
    const creditLocation: Load = async (dbOrTx, actor, id) => { await loadCustomersLocation(dbOrTx, actor, id); return loadSettlementLocation(dbOrTx, actor, id); };
    async function read(c: Context, load: Load = loadSettlementLocation) {
        const actor = await readActor(c);
        c.header('Cache-Control', 'no-store');
        return { actor, location: await load(db, actor, locationParam(c)) };
    }
    function command<S extends z.ZodTypeAny>(
        method: 'POST' | 'PUT' | 'DELETE', path: string, name: string, schema: S, load: Load,
        run: (tx: any, actor: RestoActor, context: CommandContext, location: RestoLocationRow, input: z.output<S>, id: string) => Promise<{ value: unknown; events: DomainEventEnvelope[] }>, status?: number,
    ) {
        app.on(method, `${base}${path}`, async (c) => {
            if (method === 'POST') requireIdempotencyKey(c);
            const locationId = locationParam(c);
            const id = path.includes(':id') ? parseUuid(c.req.param('id'), 'Registro') : '';
            const input = parseBody(schema, (schema as unknown) === nothing ? {} : await readJson(c));
            return runCommand(c, { scope: `${name}:${id || locationId}`, request: input, status }, async (tx, actor) => run(tx, actor, commandContext(c, actor, locationId), await load(tx, actor, locationId), input, id));
        });
    }

    app.get(`${base}/finance/summary`, async (c) => {
        const { actor, location } = await read(c);
        return c.json({ ok: true, data: await getFinanceSummary(db, actor, location, parseBody(monthSchema, c.req.query('month') ?? localDate(location.timezone).slice(0, 7))) });
    });
    app.get(`${base}/finance/audit`, async (c) => {
        const { actor, location } = await read(c);
        return c.json({ ok: true, data: await listAudit(db, actor, location, parseBody(auditQuerySchema, c.req.query())) });
    });

    app.get(`${base}/finance/expenses`, async (c) => {
        const { actor, location } = await read(c);
        const month = c.req.query('month');
        return c.json({ ok: true, data: await listExpenses(db, actor, location, month ? parseBody(monthSchema, month) : null) });
    });
    command('POST', '/finance/expenses', 'CreateExpense', createExpenseSchema, loadSettlementLocation, (tx, actor, context, location, input) => createExpenseCommand(tx, actor, context, location, input), 201);
    command('PUT', '/finance/expenses/:id', 'UpdateExpense', updateExpenseSchema, loadSettlementLocation, (tx, actor, context, location, input, id) => updateExpenseCommand(tx, actor, context, location, id, input));
    command('DELETE', '/finance/expenses/:id', 'DeleteExpense', nothing, loadSettlementLocation, (tx, actor, context, location, _input, id) => deleteExpenseCommand(tx, actor, context, location, id));
    command('POST', '/finance/expenses/:id/pay', 'PayExpense', payExpenseSchema, loadSettlementLocation, (tx, actor, context, location, input, id) => payExpenseCommand(tx, actor, context, location, id, input));
    command('POST', '/finance/expenses/:id/reopen', 'ReopenExpense', nothing, loadSettlementLocation, (tx, actor, context, location, _input, id) => reopenExpenseCommand(tx, actor, context, location, id));

    app.get(`${base}/credit`, async (c) => {
        const { actor, location } = await read(c, creditLocation);
        return c.json({ ok: true, data: await listCreditAccounts(db, actor, location) });
    });
    app.get(`${base}/credit/:id`, async (c) => {
        const { actor, location } = await read(c, creditLocation);
        return c.json({ ok: true, data: await getCreditAccount(db, actor, location, parseUuid(c.req.param('id'), 'Cliente')) });
    });
    command('PUT', '/credit/:id', 'SetCreditLimit', creditLimitSchema, creditLocation, (tx, actor, context, location, input, id) => setCreditLimitCommand(tx, actor, context, location, id, input.limitMinor));
    command('POST', '/credit/:id/payments', 'RecordCreditPayment', creditPaymentSchema, creditLocation, (tx, actor, context, location, input, id) => recordCreditPaymentCommand(tx, actor, context, location, id, input));
    command('POST', '/credit/payments/:id/void', 'VoidCreditPayment', nothing, creditLocation, (tx, actor, context, location, _input, id) => voidCreditPaymentCommand(tx, actor, context, location, id));
}
