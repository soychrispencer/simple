import { and, asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { restoPriceRules } from '../../../db/schema/resto.js';
import { DomainError } from '../../platform/domain/errors.js';
import { buildEvent, type CommandContext, type DomainEventEnvelope } from '../../platform/domain/events.js';
import { writeOutbox } from '../../platform/domain/outbox.js';
import { scheduleActive, scheduleSchema } from '../shared/schedule.js';
import { requirePermission, type RestoActor, type RestoLocationRow } from '../tenant/service.js';
import { priceRulesChangedV1 } from './events.js';

export type PriceRule = typeof restoPriceRules.$inferSelect;
export type PriceRuleDto = Pick<PriceRule, 'id' | 'name' | 'kind' | 'value' | 'categoryIds' | 'productIds' | 'schedule' | 'active'> & { live: boolean };

const ids = z.array(z.string().uuid()).max(200).default([]).transform((value) => [...new Set(value)]);
export const savePriceRuleSchema = z.object({
    name: z.string().trim().min(1, 'Ponle un nombre.').max(60),
    kind: z.enum(['percent', 'amount', 'price']),
    value: z.number({ error: 'Escribe el valor.' }).int().min(1, 'Escribe el valor.').max(1_000_000_000),
    categoryIds: ids,
    productIds: ids,
    schedule: scheduleSchema,
    active: z.boolean().default(true),
}).superRefine((rule, ctx) => {
    if (rule.kind === 'percent' && rule.value > 100) ctx.addIssue({ code: 'custom', path: ['value'], message: 'Usa un porcentaje entre 1 y 100.' });
    if (rule.categoryIds.length + rule.productIds.length === 0) ctx.addIssue({ code: 'custom', path: ['categoryIds'], message: 'Elige a qué se aplica.' });
});
export type SavePriceRuleInput = z.infer<typeof savePriceRuleSchema>;

/** Precio vigente: gana la regla más barata y ninguna sube el precio de la carta. */
export function effectivePrice(
    rules: ReadonlyArray<Pick<PriceRule, 'name' | 'kind' | 'value' | 'categoryIds' | 'productIds'>>,
    product: { id: string; categoryId: string | null; amountMinor: number },
): { amountMinor: number; regularMinor: number | null; promo: string | null } {
    let best = { amountMinor: product.amountMinor, regularMinor: null as number | null, promo: null as string | null };
    for (const rule of rules) {
        if (!rule.productIds.includes(product.id) && !(product.categoryId && rule.categoryIds.includes(product.categoryId))) continue;
        const amountMinor = rule.kind === 'price' ? rule.value
            : Math.max(0, product.amountMinor - (rule.kind === 'amount' ? rule.value : Math.round((product.amountMinor * rule.value) / 100)));
        if (amountMinor < best.amountMinor) best = { amountMinor, regularMinor: product.amountMinor, promo: rule.name };
    }
    return best;
}

/** Reglas del local que rigen en ese momento. */
export async function activePriceRules(dbOrTx: any, location: { id: string; timezone: string }, at: Date = new Date()): Promise<PriceRule[]> {
    const rules: PriceRule[] = await dbOrTx.select().from(restoPriceRules).where(and(eq(restoPriceRules.locationId, location.id), eq(restoPriceRules.active, true)));
    return rules.filter((rule) => scheduleActive(rule.schedule, location.timezone, at));
}

export async function listPriceRules(db: any, location: RestoLocationRow): Promise<PriceRuleDto[]> {
    const rules: PriceRule[] = await db.select().from(restoPriceRules).where(eq(restoPriceRules.locationId, location.id)).orderBy(asc(restoPriceRules.createdAt));
    const now = new Date();
    return rules.map(({ id, name, kind, value, categoryIds, productIds, schedule, active }) =>
        ({ id, name, kind, value, categoryIds, productIds, schedule, active, live: active && scheduleActive(schedule, location.timezone, now) }));
}

type Output = Promise<{ value: PriceRuleDto[]; events: DomainEventEnvelope[] }>;

async function changed(tx: any, context: CommandContext, location: RestoLocationRow, id: string, action: 'saved' | 'deleted', name: string): Output {
    const event = buildEvent(priceRulesChangedV1, { ...context, locationId: location.id }, { aggregateId: id, payload: { action, name } });
    await writeOutbox(tx, [event]);
    return { value: await listPriceRules(tx, location), events: [event] };
}

export async function savePriceRuleCommand(tx: any, actor: RestoActor, context: CommandContext, location: RestoLocationRow, id: string | null, input: SavePriceRuleInput): Output {
    requirePermission(actor, 'catalog:write');
    const [row] = id
        ? await tx.update(restoPriceRules).set({ ...input, updatedAt: new Date() }).where(and(eq(restoPriceRules.id, id), eq(restoPriceRules.locationId, location.id))).returning({ id: restoPriceRules.id })
        : await tx.insert(restoPriceRules).values({ ...input, accountId: actor.businessId, locationId: location.id }).returning({ id: restoPriceRules.id });
    if (!row) throw new DomainError('not_found', 'No encontramos esa promoción.');
    return changed(tx, context, location, row.id, 'saved', input.name);
}

export async function deletePriceRuleCommand(tx: any, actor: RestoActor, context: CommandContext, location: RestoLocationRow, id: string): Output {
    requirePermission(actor, 'catalog:write');
    const [row] = await tx.delete(restoPriceRules).where(and(eq(restoPriceRules.id, id), eq(restoPriceRules.locationId, location.id))).returning({ name: restoPriceRules.name });
    if (!row) throw new DomainError('not_found', 'No encontramos esa promoción.');
    return changed(tx, context, location, id, 'deleted', row.name);
}
