import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createRestoHarness, RESTO_MIGRATIONS, type RestoHarness, type RestoTestUser } from '../test-support.js';
import { localDateTime } from '../shared/zoned.js';

const databaseUrl = process.env.SIMPLE_TEST_DATABASE_URL;
const TZ = 'America/Santiago';

describe.runIf(Boolean(databaseUrl))('SimpleResto — varios locales, equipo y tótem', () => {
    let h: RestoHarness;
    let owner: RestoTestUser;
    let staff: RestoTestUser;
    let location: string;
    let product: string;
    const flags = process.env.RESTO_FLAGS_ENABLED;

    const send = async (method: string, url: string, user: RestoTestUser | null, body?: unknown) => {
        const response = await h.request(method, url, user, body, method === 'GET' ? {} : { 'idempotency-key': randomUUID() });
        return { status: response.status, body: await response.json() as any };
    };
    const newLocation = (user: RestoTestUser, name: string, extra = {}) => send('POST', '/locations', user, { name, businessType: 'cafe', countryCode: 'CL', currency: 'CLP', timezone: TZ, ...extra });
    const at = (minutes: number) => localDateTime(new Date(Date.now() + minutes * 60_000), TZ);

    beforeAll(async () => {
        process.env.RESTO_FLAGS_ENABLED = 'catalog,ordering,settlement,pos,public_menu,team,kiosk';
        h = await createRestoHarness(databaseUrl!, RESTO_MIGRATIONS);
        owner = await h.createUser('owner');
        staff = await h.createUser('agent', owner.accountId);
        location = (await newLocation(owner, 'Centro')).body.data.id;
        const created = await send('POST', `/locations/${location}/products`, owner, { name: 'Café', amountMinor: 2000 });
        product = created.body.data.id;
        await send('POST', `/locations/${location}/products/${product}/publish`, owner, { expectedVersion: created.body.data.version });
    }, 60_000);
    afterAll(async () => {
        process.env.RESTO_FLAGS_ENABLED = flags;
        await h?.close();
    });

    it('abre otro local con los precios copiados, sin publicar su menú', async () => {
        await h.client`UPDATE resto_locations SET settings = settings || '{"publicMenu": true, "tipSuggestionPercent": 15}'::jsonb WHERE id = ${location}`;
        const branch = await newLocation(owner, 'Norte', { copyFromLocationId: location });
        expect(branch.status).toBe(201);
        expect(branch.body.data.settings).toMatchObject({ publicMenu: false, tipSuggestionPercent: 15 });
        const catalog = await send('GET', `/locations/${branch.body.data.id}/catalog`, owner);
        expect(catalog.body.data.products[0].price.amountMinor).toBe(2000);
        expect((await newLocation(owner, 'Sur', { copyFromLocationId: location, currency: 'USD' })).status).toBe(400);
        const stranger = await h.createUser('owner');
        expect((await newLocation(stranger, 'Ajeno', { copyFromLocationId: location })).status).toBe(404);

        const overview = await send('GET', '/overview', owner);
        expect(overview.body.data.locations.map((item: any) => item.name)).toEqual(['Centro', 'Norte']);
        expect((await send('GET', '/overview', staff)).status).toBe(403);

        expect((await send('POST', `/locations/${branch.body.data.id}/archive`, staff)).status).toBe(403);
        expect((await send('POST', `/locations/${branch.body.data.id}/archive`, owner)).status).toBe(200);
        expect((await send('POST', `/locations/${location}/archive`, owner)).status).toBe(409);
    });

    it('marca entrada, pausa y salida una sola vez, y cada quien ve solo sus horas', async () => {
        const team = `/locations/${location}/team`;
        const today = localDateTime(new Date(), TZ).slice(0, 10);
        const [a, b] = await Promise.all([send('POST', `${team}/clock`, staff, { action: 'in' }), send('POST', `${team}/clock`, staff, { action: 'in' })]);
        expect([a.status, b.status].sort()).toEqual([200, 409]);
        expect((await send('POST', `${team}/clock`, staff, { action: 'break_end' })).status).toBe(409);
        expect((await send('POST', `${team}/clock`, staff, { action: 'break_start' })).body.data.onBreakSince).toBeTruthy();
        await h.client`UPDATE resto_time_entries SET started_at = now() - interval '4 hours', break_started_at = now() - interval '30 minutes'`;
        const out = await send('POST', `${team}/clock`, staff, { action: 'out' });
        expect(out.body.data).toMatchObject({ breakMinutes: 30, workedMinutes: 210, edited: false });
        await send('POST', `${team}/clock`, owner, { action: 'in' });
        const from = new Date(Date.parse(today) - 86_400_000).toISOString().slice(0, 10);
        const mine = await send('GET', `${team}?from=${from}`, staff);
        expect(mine.body.data).toMatchObject({ canManage: false, mine: null });
        expect(mine.body.data.entries).toHaveLength(1);
        const all = await send('GET', `${team}?from=${from}`, owner);
        expect(all.body.data.entries).toHaveLength(2);
        expect(all.body.data.mine.locationName).toBe('Centro');

        const entry = out.body.data.id;
        expect((await send('PUT', `${team}/entries/${entry}`, staff, { userId: staff.userId, startedAt: at(-120), endedAt: at(-60), breakMinutes: 0 })).status).toBe(403);
        const fixed = await send('PUT', `${team}/entries/${entry}`, owner, { userId: staff.userId, startedAt: at(-120), endedAt: at(-60), breakMinutes: 10 });
        expect(fixed.body.data).toMatchObject({ workedMinutes: 50, edited: true });
        expect((await send('POST', `${team}/entries`, owner, { userId: staff.userId, startedAt: at(-90), endedAt: at(-30) })).status).toBe(409);
        expect((await send('POST', `${team}/entries`, owner, { userId: staff.userId, startedAt: at(-20), endedAt: at(60) })).status).toBe(400);
    });

    it('planifica turnos sin cruces y repite la semana', async () => {
        const team = `/locations/${location}/team`;
        const shift = { userId: staff.userId, startsAt: '2027-03-01T18:00', endsAt: '2027-03-02T02:00' };
        expect((await send('POST', `${team}/shifts`, staff, shift)).status).toBe(403);
        expect((await send('POST', `${team}/shifts`, owner, shift)).body.data.startsAt).toBe('2027-03-01T21:00:00.000Z');
        expect((await send('POST', `${team}/shifts`, owner, { ...shift, startsAt: '2027-03-02T01:00', endsAt: '2027-03-02T05:00' })).status).toBe(409);
        const outsider = await h.createUser('owner');
        expect((await send('POST', `${team}/shifts`, owner, { ...shift, userId: outsider.userId })).status).toBe(404);
        // Abril ya está en horario de invierno: la hora de pared se mantiene.
        expect((await send('POST', `${team}/copy-week`, owner, { from: '2027-03-01', to: '2027-04-05' })).body.data).toEqual({ copied: 1, skipped: 0 });
        expect((await send('POST', `${team}/copy-week`, owner, { from: '2027-03-01', to: '2027-04-05' })).body.data).toEqual({ copied: 0, skipped: 1 });
        const april = await send('GET', `${team}?from=2027-04-05`, staff);
        expect(april.body.data.shifts[0].startsAt).toBe('2027-04-05T22:00:00.000Z');
    });

    it('el tótem toma pedidos con precios del servidor y se puede anular su enlace', async () => {
        const base = `/locations/${location}/kiosks`;
        expect((await send('POST', base, staff, { name: 'Entrada' })).status).toBe(403);
        const kiosk = (await send('POST', base, owner, { name: 'Entrada' })).body.data;
        const screen = await send('GET', `/public/kiosks/${kiosk.publicToken}`, null);
        expect(screen.body.data).toMatchObject({ open: true, payment: { qr: false } });
        const order = await send('POST', `/public/kiosks/${kiosk.publicToken}/orders`, null, { channel: 'takeaway', customerName: 'Ana', items: [{ productId: product, quantity: 2, unitPriceMinor: 1 }] });
        expect(order.status).toBe(201);
        expect(order.body.data).toMatchObject({ totalMinor: 4000, channel: 'takeaway', status: 'received' });
        const list = await send('GET', `/locations/${location}/orders`, staff);
        expect(JSON.stringify(list.body.data)).toContain('"source":"kiosk"');
        const renewed = (await send('POST', `${base}/${kiosk.id}/renew`, owner)).body.data;
        expect((await send('GET', `/public/kiosks/${kiosk.publicToken}`, null)).status).toBe(404);
        expect((await send('GET', `/public/kiosks/${renewed.publicToken}`, null)).status).toBe(200);
    });

    it('traslada el restaurante completo a un espacio de empresa', async () => {
        const user = await h.createUser('owner');
        await h.client`UPDATE accounts SET is_personal = true WHERE id = ${user.accountId}`;
        const mine = (await newLocation(user, 'Mío')).body.data.id;
        await send('POST', `/locations/${mine}/products`, user, { name: 'Té', amountMinor: 1500 });
        const company = randomUUID();
        await h.client`INSERT INTO accounts (id, name, owner_user_id, is_personal) VALUES (${company}, 'Empresa', ${user.userId}, false)`;
        await h.client`UPDATE account_users SET is_default = false WHERE user_id = ${user.userId}`;
        await h.client`INSERT INTO account_users (account_id, user_id, role, is_default) VALUES (${company}, ${user.userId}, 'owner', true)`;
        expect((await send('POST', '/business/move', user, { fromAccountId: owner.accountId })).status).toBe(404);
        expect((await send('POST', '/business/move', user, { fromAccountId: user.accountId })).body.data).toEqual({ moved: 1 });
        const catalog = await send('GET', `/locations/${mine}/catalog`, user);
        expect(catalog.body.data.products[0]).toMatchObject({ name: 'Té', price: { amountMinor: 1500 } });
        const [left] = await h.client`SELECT count(*)::int AS n FROM platform_outbox WHERE business_id = ${user.accountId} AND published_at IS NULL`;
        expect(left.n).toBe(0);
        expect((await send('POST', '/business/move', user, { fromAccountId: user.accountId })).status).toBe(409);
    });
});
