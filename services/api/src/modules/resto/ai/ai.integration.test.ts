/** Fase 15 — IA en el trabajo diario y pronóstico, contra PostgreSQL real y con la IA simulada. */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { classify, getForecast } from '../reports/insights.js';
import { resolveRestoActor } from '../tenant/service.js';
import { createRestoHarness, RESTO_MIGRATIONS, type RestoHarness, type RestoTestUser } from '../test-support.js';
import { unverifiedNumbers, weekdayAverages } from './analyst.js';

it('promedia por día de la semana sin contar hoy', () => {
    const row = (key: string, totalMinor: number) => ({ key, totalMinor });
    expect(weekdayAverages([row('2026-12-14', 1000), row('2026-12-18', 9000), row('2026-12-21', 2001), row('2026-12-23', 50)], '2026-12-23')).toEqual([
        { day: 'viernes', days: 1, averageMinor: 9000 }, { day: 'lunes', days: 2, averageMinor: 1501 },
    ]);
});
import type { RestoAi } from './runs.js';

const databaseUrl = process.env.SIMPLE_TEST_DATABASE_URL;

it('señala solo las cifras que no están en los datos', () => {
    const sources = [{ title: 'Ventas', period: '22 de diciembre', facts: ['Vendió $120.000 en 14 cobros, promedio $8.571.', '12,5 % más'] }];
    expect(unverifiedNumbers('Vendiste $120.000 en 14 cobros, 12,5% más', sources)).toEqual([]);
    expect(unverifiedNumbers('Vendiste 120000 y ganarás $350.000', sources)).toEqual(['350000']);
    expect(unverifiedNumbers('En 2025 fue igual', sources, '¿Y en 2025?')).toEqual([]);
});

it('clasifica platos por venta y margen, sin castigar a los nuevos', () => {
    const item = (units: number, marginMinor: number | null, isNew = false) => ({ units, marginMinor, isNew });
    expect(classify([item(50, 5000), item(50, 1000), item(2, 6000), item(2, 500), item(0, null), item(0, null, true), item(30, null)])).toEqual(['star', 'adjust', 'promote', 'remove', 'remove', 'none', 'none']);
});

describe.skipIf(!databaseUrl)('SimpleResto IA (Postgres)', () => {
    let harness: RestoHarness;
    let owner: RestoTestUser;
    let staff: RestoTestUser;
    let outsider: RestoTestUser;
    let location: any;
    let answers: unknown[] = [];
    const prompts: string[] = [];
    const ai = (async (request: any) => {
        prompts.push(request.prompt);
        if (answers.length === 0) throw new Error('sin respuesta preparada');
        return JSON.stringify(answers.shift());
    }) as RestoAi;
    const json = (res: Response) => res.json() as Promise<any>;
    const call = (method: string, url: string, user: RestoTestUser, body?: unknown, key: string = randomUUID()) => harness.request(method, `/locations/${location.id}${url}`, user, body, { 'idempotency-key': key });
    const document = { mimeType: 'image/jpeg', data: 'A'.repeat(200) };
    const catalog = async () => (await json(await call('GET', '/catalog', owner))).data;

    beforeAll(async () => {
        harness = await createRestoHarness(databaseUrl as string, RESTO_MIGRATIONS, { ai });
        owner = await harness.createUser('owner');
        staff = await harness.createUser('agent', owner.accountId);
        outsider = await harness.createUser('owner');
        location = (await json(await harness.request('POST', '/locations', owner, { name: 'Bistró', businessType: 'cafe', countryCode: 'CL', currency: 'CLP', timezone: 'America/Santiago' }))).data;
        await harness.client`UPDATE resto_locations SET settings = settings || ${JSON.stringify({ flags: { catalog: true, ordering: true, settlement: true, ai: true, customers: true } })}::jsonb WHERE id = ${location.id}`;
        await call('POST', '/products', owner, { name: 'Agua', amountMinor: 1500, publish: true });
    }, 30_000);
    afterAll(async () => { await harness?.close(); });
    beforeEach(() => { answers = []; prompts.length = 0; });

    it('lee la carta, y solo al aceptar crea categorías, productos y tamaños', async () => {
        expect((await call('POST', '/ai/menu', staff, document)).status).toBe(403);
        expect((await call('POST', '/ai/menu', outsider, document)).status).toBe(404);
        answers = [{ categories: [
            { name: 'Cafés', products: [{ name: 'Latte', price: null, sizes: [{ name: 'Chico', price: 2500 }, { name: 'Grande', price: 3200 }] }, { name: 'Agua', price: 1500 }, { name: 'latte', price: 1 }] },
            { name: 'Dulces', products: [{ name: 'Kuchen', description: 'De nuez', price: 3900 }, { name: 'Torta', price: null }] },
        ] }];
        const proposal = (await json(await call('POST', '/ai/menu', owner, document))).data;
        expect(proposal.categories[0].products).toEqual([
            { name: 'Latte', description: null, amountMinor: 2500, sizes: [{ name: 'Chico', amountMinor: 2500 }, { name: 'Grande', amountMinor: 3200 }], exists: false },
            { name: 'Agua', description: null, amountMinor: 1500, sizes: [], exists: true },
        ]);
        expect(proposal.categories[1].products[1].amountMinor).toBeNull();
        expect((await catalog()).products).toHaveLength(1);

        const pick = (names: string[]) => proposal.categories.map((category: any) => ({ name: category.name, products: category.products.filter((item: any) => names.includes(item.name)).map(({ exists: _exists, ...item }: any) => item) })).filter((category: any) => category.products.length);
        const body = { aiRunId: proposal.aiRunId, edited: false, publish: true, categories: pick(['Latte', 'Kuchen']) };
        // Todo o nada: un nombre repetido no deja la mitad creada.
        expect((await call('POST', '/ai/menu/import', owner, { ...body, categories: pick(['Latte', 'Agua']) })).status).toBe(409);
        expect((await catalog()).categories).toHaveLength(0);
        const key = randomUUID();
        expect((await call('POST', '/ai/menu/import', owner, body, key)).status).toBe(201);
        expect((await call('POST', '/ai/menu/import', owner, body, key)).status).toBe(201);
        const after = await catalog();
        expect(after.products).toHaveLength(3);
        const latte = after.products.find((item: any) => item.name === 'Latte');
        expect(latte.modifierGroups[0]).toMatchObject({ name: 'Tamaño', minSelect: 1, maxSelect: 1, options: [{ name: 'Chico', priceDeltaMinor: 0 }, { name: 'Grande', priceDeltaMinor: 700 }] });
        expect((await harness.client`SELECT status FROM resto_ai_runs WHERE id = ${proposal.aiRunId}`)[0].status).toBe('accepted');
    });

    it('traduce lo que falta sin pasar identificadores a la IA', async () => {
        const texts = (prompt: string) => prompt.split('\n').flatMap((line) => { const match = line.match(/^(\d+)\. (.+)$/); return match ? [{ number: Number(match[1]), text: `EN ${match[2]}` }] : []; });
        answers = [{ items: [] }];
        await call('POST', '/ai/translations', owner, { language: 'en' });
        const items = texts(prompts[0]);
        answers = [{ items }];
        const batch = (await json(await call('POST', '/ai/translations', owner, { language: 'en' }))).data;
        expect(batch.items).toHaveLength(3);
        const latte = (await catalog()).products.find((item: any) => item.name === 'Latte');
        expect(prompts[1]).not.toContain(latte.modifierGroups[0].id);
        const res = await call('POST', '/ai/translations/apply', owner, { aiRunId: batch.aiRunId, edited: false, language: 'en', items: batch.items.map(({ productId, version, translation }: any) => ({ productId, version, translation })) });
        expect(res.status).toBe(200);
        const translated = (await catalog()).products.find((item: any) => item.name === 'Latte');
        expect(translated.translations.en.name).toBe('EN Latte');
        expect(translated.translations.en.options[latte.modifierGroups[0].options[1].id]).toBe('EN Grande');
        expect((await json(await call('POST', '/ai/translations', owner, { language: 'en' }))).data).toEqual({ aiRunId: null, remaining: 0, items: [] });
    });

    it('describe usando solo lo entregado', async () => {
        answers = [{ description: 'Kuchen de nuez con masa casera.' }];
        const res = await json(await call('POST', '/ai/description', owner, { productId: null, name: 'Kuchen', description: null, details: 'nuez, masa casera' }));
        expect(res.data.description).toContain('nuez');
        expect(prompts[0]).toContain('Detalles: nuez, masa casera');
    });

    it('estima la venta con el mismo día de semanas anteriores, saltando días cerrados', async () => {
        const [shift] = await harness.client`INSERT INTO resto_shifts (account_id, location_id, currency, opening_float_minor, opened_by_user_id) VALUES (${owner.accountId}, ${location.id}, 'CLP', 0, ${owner.userId}) RETURNING id`;
        const now = new Date('2026-12-22T15:30:00Z');
        const pay = (at: string, amount: number) => harness.client`INSERT INTO resto_payments (account_id, location_id, shift_id, method, status, amount_minor, currency, captured_at) VALUES (${owner.accountId}, ${location.id}, ${shift.id}, 'other', 'captured', ${amount}, 'CLP', ${at}::timestamptz)`;
        await pay('2026-12-15T15:10:00Z', 10000); await pay('2026-12-08T15:10:00Z', 20000);
        await pay('2026-12-16T15:10:00Z', 99999); await pay('2026-12-22T15:05:00Z', 7000);
        const actor = await resolveRestoActor(harness.db, owner.userId);
        const [row] = await harness.db.query.restoLocations.findMany({ limit: 1 });
        expect(await getForecast(harness.db, actor, row, now)).toMatchObject({ weeks: 2, enough: false });
        await pay('2026-11-24T18:10:00Z', 30000);
        const forecast = await getForecast(harness.db, actor, row, now);
        expect(forecast).toMatchObject({ weeks: 3, enough: true, expectedMinor: 20000, expectedSoFarMinor: 5000, actualMinor: 7000 });
    });

    it('resume el día con sus fuentes y marca cifras inventadas', async () => {
        const now = new Date();
        await harness.client`UPDATE resto_payments SET captured_at = ${now.toISOString()}::timestamptz WHERE amount_minor = 7000`;
        answers = [{ headline: 'Vendiste $7.000', cause: 'Fue un día lento.', action: 'Sube a $45.000 tu meta.', sources: [1] }];
        expect((await call('POST', '/ai/summary', staff, {})).status).toBe(403);
        const summary = (await json(await call('POST', '/ai/summary', owner, {}))).data;
        expect(summary.unverified).toEqual(['45000']);
        expect(summary.sources).toHaveLength(1);
        expect(summary.sources[0].facts[0]).toContain('7.000');
        const insights = (await json(await call('GET', '/insights', owner))).data;
        expect(insights.summary.headline).toBe('Vendiste $7.000');
        expect((await call('POST', `/ai/runs/${summary.aiRunId}/decision`, owner, { decision: 'discarded' })).status).toBe(200);
        expect((await json(await call('GET', '/insights', owner))).data.summary).toBeNull();
        expect((await call('GET', '/insights', staff)).status).toBe(403);
        expect((await call('GET', '/insights/products', owner)).status).toBe(200);
    });

    it('responde preguntas con datos que busca el servidor', async () => {
        const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date());
        const people = await harness.client`INSERT INTO resto_customers (account_id, name, phone, consent_at, consent_source) VALUES (${owner.accountId}, 'Ana', '+56911111111', now(), 'staff'), (${owner.accountId}, 'Beto', '+56922222222', now(), 'staff') RETURNING id`;
        const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
        const order = (number: number, customerId: string, at: string) => harness.client`INSERT INTO resto_orders (account_id, location_id, number, channel, tracking_token, currency, prices_include_tax, subtotal_minor, tax_minor, total_minor, item_count, customer_id, placed_at) VALUES (${owner.accountId}, ${location.id}, ${number}, 'counter', ${'prueba-' + number}, 'CLP', true, 1000, 160, 1000, 1, ${customerId}, ${at}::timestamptz)`;
        await order(9001, people[0].id, daysAgo(300)); await order(9002, people[0].id, daysAgo(3)); await order(9003, people[1].id, daysAgo(2));
        answers = [{ queries: [{ source: 'sales', from: daysAgo(6).slice(0, 10), to: today }, { source: 'customers', from: '2020-01-01', to: '2099-01-01' }, { source: 'feedback', from: today, to: today }] }, { answer: 'Hoy vendiste $7.000.', sources: [1] }];
        const res = await call('POST', '/ai/ask', owner, { question: '¿Cuánto vendí hoy?' });
        expect(res.status).toBe(200);
        expect((await json(res)).data).toMatchObject({ answer: 'Hoy vendiste $7.000.', unverified: [], sources: [{ title: 'Ventas' }] });
        expect(prompts[1]).toContain('$7.000');
        // Solo Ana había comprado antes del período: la compra antigua de una persona no cuenta para las demás.
        expect(prompts[1]).toContain('por hora: de');
        expect(prompts[1]).toContain('Son 2 clientes distintos; 1 ya habían comprado');
        answers = [{ queries: [] }];
        expect((await json(await call('POST', '/ai/ask', owner, { question: '¿Quién ganó el partido?' }))).data.sources).toEqual([]);
        expect((await call('POST', '/ai/ask', staff, { question: '¿Cuánto vendí hoy?' })).status).toBe(403);
    });

    it('respeta el tope mensual del local', async () => {
        await harness.client`UPDATE resto_locations SET settings = settings || '{"aiMonthlyLimit": 1}'::jsonb WHERE id = ${location.id}`;
        expect((await call('POST', '/ai/ask', owner, { question: '¿Cuánto vendí hoy?' })).status).toBe(412);
        expect(prompts).toHaveLength(0);
    });
});
