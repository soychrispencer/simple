/** Fase 23 — campañas por correo contra PostgreSQL real; el envío siempre es de mentira. */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createRestoHarness, RESTO_MIGRATIONS, type RestoHarness, type RestoTestUser } from '../test-support.js';
import { inSegment, sendNextCampaignMail } from './campaigns.js';

const databaseUrl = process.env.SIMPLE_TEST_DATABASE_URL;
const DAY = 24 * 60 * 60_000;

it('clasifica por visitas y por tiempo sin venir', () => {
    const now = new Date('2026-12-23T12:00:00Z');
    const lost = { orders: 5, recent: 1, lastOrderAt: new Date(now.getTime() - 40 * DAY) };
    expect([inSegment(lost, 'all', now), inSegment(lost, 'inactive', now), inSegment(lost, 'frequent', now), inSegment(lost, 'once', now)]).toEqual([true, true, false, false]);
    // Quien nunca pidió no es alguien que dejó de venir.
    expect(inSegment({ orders: 0, recent: 0, lastOrderAt: null }, 'inactive', now)).toBe(false);
});

describe.skipIf(!databaseUrl)('SimpleResto campañas (Postgres)', () => {
    let harness: RestoHarness;
    let owner: RestoTestUser;
    let staff: RestoTestUser;
    let outsider: RestoTestUser;
    let location: any;
    let sent: any[] = [];
    let failing = false;
    const sendMail = async (mail: any) => { if (failing) throw new Error('SMTP'); sent.push(mail); };
    const json = (res: Response) => res.json() as Promise<any>;
    const call = (method: string, url: string, user: RestoTestUser, body?: unknown, key: string = randomUUID()) => harness.request(method, `/locations/${location.id}${url}`, user, body, { 'idempotency-key': key });
    const drain = async (now = new Date()) => { let count = 0; while (await sendNextCampaignMail(harness.db, sendMail, now)) count += 1; return count; };
    const board = async () => (await json(await call('GET', '/campaigns', owner))).data;
    const message = { segment: 'all', subject: 'Viernes <de> pasta', body: 'Ven con quien quieras.\n\n<script>alert(1)</script>' };
    const customer = async (name: string, phone: string, email: string, marketing = true) => (await json(await call('POST', '/customers', owner, { name, phone, email, marketing, consent: true }))).data.id as string;

    beforeAll(async () => {
        harness = await createRestoHarness(databaseUrl as string, RESTO_MIGRATIONS, { sendMail });
        owner = await harness.createUser('owner');
        staff = await harness.createUser('agent', owner.accountId);
        outsider = await harness.createUser('owner');
        location = (await json(await harness.request('POST', '/locations', owner, { name: 'Bistró & Co', businessType: 'cafe', countryCode: 'CL', currency: 'CLP', timezone: 'America/Santiago' }))).data;
        await harness.client`UPDATE resto_locations SET settings = settings || '{"flags":{"catalog":true,"public_menu":true,"ordering":true,"settlement":true,"pos":true,"customers":true}}'::jsonb WHERE id = ${location.id}`;
        await customer('Ana Rojas', '987654321', 'ana@test.local');
        await customer('Leo Paz', '987654322', 'leo@test.local');
        await customer('Sin permiso', '987654323', 'no@test.local', false);
        await customer('Sin correo', '987654324', '');
    }, 30_000);
    afterAll(async () => { await harness?.close(); });
    beforeEach(async () => { sent = []; failing = false; await harness.client`DELETE FROM resto_campaigns`; });

    it('solo el dueño la crea y solo llega a quien aceptó', async () => {
        expect((await call('POST', '/campaigns', staff, message)).status).toBe(403);
        expect((await call('GET', '/campaigns', staff)).status).toBe(403);
        expect((await call('GET', '/campaigns', outsider)).status).toBe(404);
        expect((await board()).audiences).toMatchObject({ segments: { all: 2, once: 0 }, withoutEmail: 1, resting: 0, remaining: 2000 });
        const key = randomUUID();
        expect((await call('POST', '/campaigns', owner, message, key)).status).toBe(201);
        await call('POST', '/campaigns', owner, message, key);
        expect(await drain()).toBe(2);
        expect(sent.map((mail) => mail.to).sort()).toEqual(['ana@test.local', 'leo@test.local']);
        const mail = sent.find((item) => item.to === 'ana@test.local');
        expect(mail.fromName).toBe('Bistró & Co');
        expect(mail.text).toContain('Hola Ana,');
        expect(mail.html).not.toContain('<script>');
        expect(mail.headers['List-Unsubscribe']).toMatch(/\/unsubscribe>$/);
        const after = await board();
        expect(after.items).toHaveLength(1);
        expect(after.items[0]).toMatchObject({ status: 'sent', recipients: 2, sent: 2, returned: 0 });
        // Nadie recibe dos en tres días.
        expect(after.audiences).toMatchObject({ segments: { all: 0 }, resting: 2, remaining: 1998 });
        expect((await call('POST', '/campaigns', owner, message)).status).toBe(412);
    });

    it('la baja vale de inmediato y no revela datos', async () => {
        await call('POST', '/campaigns', owner, message);
        const [row] = await harness.client`SELECT r.token FROM resto_campaign_recipients r JOIN resto_customers c ON c.id = r.customer_id WHERE c.name = 'Leo Paz'`;
        const view = await json(await harness.request('GET', `/public/subscriptions/${row.token}`, null));
        expect(view.data).toMatchObject({ subscribed: true, location: { name: 'Bistró & Co' } });
        expect(JSON.stringify(view)).not.toMatch(/Leo|leo@/);
        expect((await harness.request('GET', `/public/subscriptions/${'x'.repeat(32)}`, null)).status).toBe(404);
        // Así lo envía Gmail: un formulario, sin clave de repetición.
        const oneClick = () => harness.request('POST', `/public/subscriptions/${row.token}/unsubscribe`, null, undefined, { 'content-type': 'application/x-www-form-urlencoded' });
        expect((await oneClick()).status).toBe(200);
        expect((await oneClick()).status).toBe(200);
        await drain();
        expect(sent.map((mail) => mail.to)).toEqual(['ana@test.local']);
        expect((await board()).items[0]).toMatchObject({ status: 'sent', sent: 1, unsubscribed: 1 });
        await harness.client`UPDATE resto_customers SET marketing_at = now() WHERE name = 'Leo Paz'`;
    });

    it('se programa en la hora del local y se puede cancelar', async () => {
        const day = new Date(Date.now() + 5 * DAY).toISOString().slice(0, 10);
        expect((await call('POST', '/campaigns', owner, { ...message, sendAt: '2020-01-01T10:00' })).status).toBe(400);
        const created = (await json(await call('POST', '/campaigns', owner, { ...message, sendAt: `${day}T10:00` }))).data;
        expect(created.status).toBe('scheduled');
        expect(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Santiago' }).format(new Date(created.sendAt))).toBe('10:00');
        expect(await drain()).toBe(0);
        expect((await json(await call('POST', `/campaigns/${created.id}/cancel`, owner))).data.status).toBe('cancelled');
        expect((await call('POST', `/campaigns/${created.id}/cancel`, owner)).status).toBe(409);
        expect(await drain(new Date(Date.now() + 6 * DAY))).toBe(0);
        expect((await board()).audiences.segments.all).toBe(2);
    });

    it('reintenta tres veces y no deja la campaña abierta', async () => {
        await call('POST', '/campaigns', owner, message);
        failing = true;
        for (let hour = 0; hour < 4; hour += 1) await drain(new Date(Date.now() + hour * 60 * 60_000));
        expect(sent).toHaveLength(0);
        expect((await board()).items[0]).toMatchObject({ status: 'sent', sent: 0, failed: 2 });
    });

    it('lleva un cupón vigente y cuenta a quien volvió', async () => {
        const coupon = (await json(await call('POST', '/coupons', owner, { code: 'VUELVE', kind: 'percent', value: 15, minSubtotalMinor: 0, startsOn: null, endsOn: null, maxUses: null }))).data;
        await call('POST', '/campaigns', owner, { ...message, couponId: coupon.id });
        await drain();
        expect(sent[0].text).toContain('VUELVE: 15% de descuento');
        const [ana] = await harness.client`SELECT id FROM resto_customers WHERE name = 'Ana Rojas'`;
        const product = (await json(await call('POST', '/products', owner, { name: 'Pasta', amountMinor: 9000, publish: true }))).data;
        expect((await call('POST', '/shifts/open', owner, { openingFloatMinor: 0 })).status).toBe(201);
        const order = (await json(await call('POST', '/orders', owner, { channel: 'counter', items: [{ productId: product.id, quantity: 1, optionIds: [] }] }))).data;
        await harness.client`UPDATE resto_orders SET customer_id = ${ana.id}, paid_minor = 9000, placed_at = now() + interval '1 hour' WHERE id = ${order.id}`;
        expect((await board()).items[0]).toMatchObject({ couponCode: 'VUELVE', returned: 1, returnedMinor: 9000 });
        await call('PATCH', `/coupons/${coupon.id}`, owner, { active: false });
        expect((await call('POST', '/campaigns', owner, { ...message, couponId: coupon.id })).status).toBe(400);
    });

    it('la prueba llega solo a quien la pide', async () => {
        expect((await call('POST', '/campaigns/test', owner, { subject: message.subject, body: message.body })).status).toBe(200);
        expect(sent).toHaveLength(1);
        expect(sent[0]).toMatchObject({ to: `${owner.userId}@test.local`, subject: `[Prueba] ${message.subject}` });
        expect(sent[0].headers).toBeUndefined();
    });
});
