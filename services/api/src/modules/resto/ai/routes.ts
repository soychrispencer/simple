import type { Context, Hono } from 'hono';
import { z } from 'zod';
import { DomainError } from '../../platform/domain/errors.js';
import { rateLimit } from '../../../lib/rate-limit.js';
import { loadCatalogLocation } from '../catalog/service.js';
import { documentImageSchema } from '../inventory/schemas.js';
import { getForecast, getProductPerformance } from '../reports/insights.js';
import { localDate } from '../reports/service.js';
import { loadSettlementLocation } from '../settlement/service.js';
import { MENU_LANGUAGES } from '../shared/diet.js';
import { commandContext, parseBody, parseUuid, readJson, type RestoRouteKit } from '../shared/http.js';
import { askBusiness, askSchema, getDaySummary, summarizeDay } from './analyst.js';
import { applyTranslationsCommand, applyTranslationsSchema, describeProduct, describeProductSchema, importMenuCommand, importMenuSchema, readMenu, translateMissing, translateProduct, translateProductSchema } from './menu.js';
import { decideAiRun, getAiUsage, type RestoAi } from './runs.js';

const summarySchema = z.object({ date: z.iso.date().optional() });
const decisionSchema = z.object({ decision: z.enum(['accepted', 'edited', 'discarded']) });

export function registerAiRoutes(app: Hono, { db, readActor, runCommand }: RestoRouteKit, ai: RestoAi | null): void {
    const base = '/locations/:locationId';
    const locationId = (c: Context) => parseUuid(c.req.param('locationId'), 'Local');
    const menu = async (c: Context) => { const actor = await readActor(c); c.header('Cache-Control', 'no-store'); return { actor, location: await loadCatalogLocation(db, actor, locationId(c)) }; };
    const sales = async (c: Context) => { const actor = await readActor(c); c.header('Cache-Control', 'no-store'); return { actor, location: await loadSettlementLocation(db, actor, locationId(c)) }; };

    app.get(`${base}/ai`, async (c) => { const { location } = await menu(c); return c.json({ ok: true, data: await getAiUsage(db, ai, location) }); });

    // ── Carta ────────────────────────────────────────────────────────────────
    app.post(`${base}/ai/menu`, async (c) => { const { actor, location } = await menu(c); return c.json({ ok: true, data: await readMenu(db, ai, actor, location, parseBody(documentImageSchema, await readJson(c))) }); });
    app.post(`${base}/ai/menu/import`, async (c) => {
        const input = parseBody(importMenuSchema, await readJson(c));
        return runCommand(c, { scope: `ai-menu-import:${locationId(c)}`, request: input, status: 201 }, async (tx, actor) => importMenuCommand(tx, actor, commandContext(c, actor, locationId(c)), await loadCatalogLocation(tx, actor, locationId(c)), input));
    });
    app.post(`${base}/ai/description`, async (c) => { const { actor, location } = await menu(c); return c.json({ ok: true, data: await describeProduct(db, ai, actor, location, parseBody(describeProductSchema, await readJson(c))) }); });
    app.post(`${base}/ai/translation`, async (c) => { const { actor, location } = await menu(c); return c.json({ ok: true, data: await translateProduct(db, ai, actor, location, parseBody(translateProductSchema, await readJson(c))) }); });
    app.post(`${base}/ai/translations`, async (c) => { const { actor, location } = await menu(c); return c.json({ ok: true, data: await translateMissing(db, ai, actor, location, parseBody(z.object({ language: z.enum(MENU_LANGUAGES) }), await readJson(c)).language) }); });
    app.post(`${base}/ai/translations/apply`, async (c) => {
        const input = parseBody(applyTranslationsSchema, await readJson(c));
        return runCommand(c, { scope: `ai-translations:${locationId(c)}`, request: input }, async (tx, actor) => applyTranslationsCommand(tx, actor, commandContext(c, actor, locationId(c)), await loadCatalogLocation(tx, actor, locationId(c)), input));
    });

    // ── Negocio ──────────────────────────────────────────────────────────────
    app.get(`${base}/insights`, async (c) => {
        const { actor, location } = await sales(c);
        const [forecast, summary, usage] = await Promise.all([getForecast(db, actor, location), getDaySummary(db, actor, location, localDate(location.timezone)), getAiUsage(db, ai, location)]);
        return c.json({ ok: true, data: { forecast, summary, ai: usage } });
    });
    app.get(`${base}/insights/products`, async (c) => { const { actor, location } = await sales(c); return c.json({ ok: true, data: await getProductPerformance(db, actor, location) }); });
    app.post(`${base}/ai/summary`, async (c) => {
        const { actor, location } = await sales(c);
        const today = localDate(location.timezone);
        const date = parseBody(summarySchema, await readJson(c)).date ?? today;
        if (date > today) throw new DomainError('validation', 'Ese día todavía no llega.');
        return c.json({ ok: true, data: await summarizeDay(db, ai, actor, location, date) });
    });
    app.post(`${base}/ai/ask`, rateLimit({ name: 'resto-ai-ask', limit: 20, windowMs: 60_000 }), async (c) => { const { actor, location } = await sales(c); return c.json({ ok: true, data: await askBusiness(db, ai, actor, location, parseBody(askSchema, await readJson(c))) }); });
    app.post(`${base}/ai/runs/:runId/decision`, async (c) => {
        const { location } = await menu(c);
        await decideAiRun(db, location.id, parseUuid(c.req.param('runId'), 'Propuesta'), parseBody(decisionSchema, await readJson(c)).decision);
        return c.json({ ok: true, data: null });
    });
}
