/** Fase 11 — boleta electrónica contra PostgreSQL real, con un proveedor simulado. */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { OpenFacturaError } from '../../openfactura/client.js';
import { publishOutboxBatch } from '../../platform/domain/outbox.js';
import { createRestoHarness, RESTO_MIGRATIONS, type RestoHarness, type RestoTestUser } from '../test-support.js';
import { processNextDocument, restoFiscalHandler } from './documents.js';

const databaseUrl = process.env.SIMPLE_TEST_DATABASE_URL;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

describe.skipIf(!databaseUrl)('SimpleResto boleta electrónica (Postgres)', () => {
    let harness: RestoHarness;
    let owner: RestoTestUser;
    let staff: RestoTestUser;
    let outsider: RestoTestUser;
    let location: any;
    let latte: any;
    let table: any;
    let folio = 100;
    const issued = new Map<string, { token: string; folio: number; dte: any }>();
    const provider = {
        getOrganization: vi.fn(async ({ apiKey }: any) => {
            if (apiKey.startsWith('mala')) throw new OpenFacturaError('Invalid authentication credentials', 403, null, true);
            return { rut: '76000000-0', legalName: 'Café SpA', activity: 'Cafetería', activityCode: 561000, address: 'Calle 1', commune: 'Ñuñoa', branchCode: '1' };
        }),
        getFolios: vi.fn(async () => new Map([[39, 100], [61, 100]])),
        issue: vi.fn(async (_auth: any, dte: any, key: string) => {
            const existing = issued.get(key);
            if (existing) return existing;
            folio += 1;
            const document = { token: `token-${folio}`, folio, dte };
            issued.set(key, document);
            return document;
        }),
        getSiiStatus: vi.fn(async () => 'accepted' as 'accepted' | 'pending' | 'rejected'),
        getPdf: vi.fn(async () => Buffer.from('%PDF-prueba')),
    };
    const sendMail = vi.fn(async (_mail: any) => {});

    const json = (res: Response) => res.json() as Promise<any>;
    const base = () => `/locations/${location.id}`;
    const call = (method: string, url: string, user: RestoTestUser | null, body?: unknown) =>
        harness.request(method, `${base()}${url}`, user, body, { 'idempotency-key': randomUUID() });
    const publish = () => publishOutboxBatch(harness.db, [restoFiscalHandler], { batchSize: 200 });
    async function drain(at?: Date) {
        await publish();
        for (let i = 0; i < 20 && await processNextDocument(harness.db, provider as any, at ?? new Date()); i += 1);
    }
    const payments = async () => (await json(await call('GET', '/till', owner))).data.payments as any[];
    const fiscalOf = async (id: string) => (await payments()).find((item) => item.id === id).fiscal as any[];

    async function charge(patch: Record<string, unknown> = {}, quantity = 1) {
        const order = (await json(await call('POST', '/orders', owner, { channel: 'table', tableId: table.id, items: [{ productId: latte.id, quantity }] }))).data;
        const response = await call('POST', '/payments', owner, { orderIds: [order.id], method: 'cash', ...patch });
        expect(response.status).toBe(201);
        return { order, payment: (await json(response)).data };
    }

    beforeAll(async () => {
        vi.stubEnv('RESTO_APP_URL', 'https://resto.ejemplo.test');
        harness = await createRestoHarness(databaseUrl as string, RESTO_MIGRATIONS, { openFactura: provider as any, sendMail });
        owner = await harness.createUser('owner');
        staff = await harness.createUser('agent', owner.accountId);
        outsider = await harness.createUser('owner');
        location = (await json(await harness.request('POST', '/locations', owner, { name: 'Café Boleta', businessType: 'cafe', countryCode: 'CL', currency: 'CLP', timezone: 'America/Santiago' }))).data;
        const settings = { flags: { catalog: true, ordering: true, settlement: true, pos: true }, capabilities: { hasTables: true, hasDelivery: false, hasInventory: false, hasKitchen: false } };
        await harness.client`UPDATE resto_locations SET settings = settings || ${JSON.stringify(settings)}::jsonb WHERE id = ${location.id}`;
        latte = (await json(await call('POST', '/products', owner, { name: 'Latte', amountMinor: 3500, publish: true }))).data;
        [table] = (await json(await call('POST', '/tables/batch', owner, { prefix: 'Mesa', from: 1, count: 1 }))).data;
        await call('POST', '/shifts/open', owner, { openingFloatMinor: 0 });
    }, 30_000);
    beforeEach(() => vi.clearAllMocks());
    afterAll(async () => {
        vi.unstubAllEnvs();
        await harness?.close();
    });

    it('sin conexión no emite nada; conectar exige ser dueño y una llave válida', async () => {
        const { payment } = await charge();
        await drain();
        expect(await fiscalOf(payment.id)).toEqual([]);
        expect((await call('POST', `/payments/${payment.id}/receipt`, owner)).status).toBe(412);
        const good = { apiKey: 'llave-de-prueba-0001', testMode: true };
        expect((await call('PUT', '/fiscal/connection', staff, good)).status).toBe(403);
        expect((await call('PUT', '/fiscal/connection', outsider, good)).status).toBe(404);
        const rejected = await call('PUT', '/fiscal/connection', owner, { ...good, apiKey: 'mala-llave-000000' });
        expect(rejected.status).toBe(400);
        const connected = await json(await call('PUT', '/fiscal/connection', owner, good));
        expect(connected.data).toMatchObject({ connected: true, testMode: true, autoMethods: ['cash', 'mercadopago', 'other'], issuer: { rut: '76000000-0' } });
        expect(JSON.stringify(connected)).not.toContain(good.apiKey);
        const [row] = await harness.client`SELECT api_key FROM resto_fiscal_accounts`;
        expect(row.api_key).not.toContain(good.apiKey);
        // Lo cobrado antes de conectar se emite solo si alguien lo pide.
        expect((await call('POST', `/payments/${payment.id}/receipt`, staff)).status).toBe(201);
        expect((await call('POST', `/payments/${payment.id}/receipt`, staff)).status).toBe(409);
        await drain();
        expect((await fiscalOf(payment.id))[0]).toMatchObject({ kind: 'receipt', status: 'issued', testMode: true });
    });

    it('emite sola al cobrar, sin la propina, y el SII la acepta', async () => {
        const { payment, order } = await charge({ tipMinor: 700 }, 2);
        await drain();
        await publish();
        const [document] = await fiscalOf(payment.id);
        expect(document).toMatchObject({ status: 'issued', totalMinor: 7000 });
        const sent = provider.issue.mock.calls.at(-1)?.[1];
        expect(sent.Encabezado.Totales).toMatchObject({ MntTotal: 7000, MntNeto: 5882, IVA: 1118 });
        expect(sent.Detalle).toEqual([expect.objectContaining({ NmbItem: 'Latte', QtyItem: 2, MontoItem: 7000 })]);
        await drain(new Date(Date.now() + 4 * MINUTE));
        expect((await fiscalOf(payment.id))[0].status).toBe('accepted');

        const publicReceipt = await json(await harness.request('GET', `/public/receipts/${document.publicToken}`, null));
        expect(publicReceipt.data).toMatchObject({ folio: document.folio, totalMinor: 7000, testMode: true });
        const pdf = await harness.request('GET', `/public/receipts/${document.publicToken}/pdf`, null);
        expect(pdf.headers.get('content-type')).toBe('application/pdf');
        const [{ tracking_token: tracking }] = await harness.client`SELECT tracking_token FROM resto_orders WHERE id = ${order.id}`;
        expect((await json(await harness.request('GET', `/public/orders/${tracking}`, null))).data.receipts).toEqual([{ token: document.publicToken, folio: document.folio, kind: 'receipt' }]);
        expect((await call('POST', `/payments/${payment.id}/receipt/email`, staff, { email: 'cliente@ejemplo.test' })).status).toBe(200);
        expect(sendMail.mock.calls[0][0].text).toContain(`https://resto.ejemplo.test/${location.slug}/boleta/${document.publicToken}`);
    });

    it('la tarjeta no emite sola, y el dueño puede cambiarlo', async () => {
        const first = await charge({ method: 'card_manual' });
        await drain();
        expect(await fiscalOf(first.payment.id)).toEqual([]);
        expect((await call('PATCH', '/fiscal/connection', staff, { autoMethods: [] })).status).toBe(403);
        expect((await json(await call('PATCH', '/fiscal/connection', owner, { autoMethods: ['cash', 'card_manual'] }))).data.autoMethods).toEqual(['cash', 'card_manual']);
        const second = await charge({ method: 'card_manual' });
        await drain();
        expect((await fiscalOf(second.payment.id))[0].status).toBe('issued');
    });

    it('al devolver emite la nota de crédito, o cancela la boleta que no alcanzó a salir', async () => {
        const { payment } = await charge();
        await drain();
        await call('POST', `/payments/${payment.id}/refund`, owner, { reason: null });
        await drain();
        const documents = await fiscalOf(payment.id);
        expect(documents.map((item) => [item.kind, item.status])).toEqual([['receipt', 'issued'], ['credit_note', 'issued']]);
        expect(provider.issue.mock.calls.at(-1)?.[1].Referencia[0]).toMatchObject({ FolioRef: String(documents[0].folio), CodRef: '1' });

        const quick = await charge();
        await publish();
        await call('POST', `/payments/${quick.payment.id}/refund`, owner, { reason: null });
        const before = provider.issue.mock.calls.length;
        await drain();
        expect(provider.issue.mock.calls.length).toBe(before);
        expect((await fiscalOf(quick.payment.id)).map((item) => item.status)).toEqual(['cancelled']);
    });

    it('si el proveedor no responde, reintenta con la misma clave y no duplica', async () => {
        const { payment } = await charge();
        await publish();
        const real = provider.issue.getMockImplementation()!;
        // Emitió, pero la respuesta se perdió.
        provider.issue.mockImplementationOnce(async (...args: [any, any, string]) => {
            await real(...args);
            throw new OpenFacturaError('timeout', 0, null, false);
        });
        const start = Date.now() + 1000;
        await processNextDocument(harness.db, provider as any, new Date(start));
        expect((await fiscalOf(payment.id))[0].status).toBe('pending');
        // Devolverlo ahora no puede cancelar la boleta: quizá ya existe.
        await call('POST', `/payments/${payment.id}/refund`, owner, { reason: null });
        await publish();
        const total = folio;
        await drain(new Date(start + 2 * MINUTE));
        await drain(new Date(start + 10 * MINUTE));
        const documents = await fiscalOf(payment.id);
        expect(documents.map((item) => item.status)).toEqual(['accepted', 'issued']);
        expect(folio).toBe(total + 1);
    });

    it('un rechazo queda a la vista y se puede reintentar; una duda exige revisar', async () => {
        const { payment } = await charge();
        await publish();
        provider.issue.mockRejectedValueOnce(new OpenFacturaError('Validación de Folios', 400, 'OF-07', true));
        await drain(new Date(Date.now() + 1000));
        const [failed] = await fiscalOf(payment.id);
        expect(failed).toMatchObject({ status: 'failed', needsCheck: false, lastError: expect.stringContaining('folios') });
        expect((await json(await call('GET', '/fiscal/issues', staff))).data.map((item: any) => item.id)).toContain(failed.id);
        const retried = await json(await call('POST', `/fiscal/documents/${failed.id}/retry`, staff, {}));
        expect(retried.data.fiscal[0].status).toBe('pending');
        await drain(new Date(Date.now() + 1000));
        expect((await fiscalOf(payment.id))[0].status).toBe('issued');

        const lost = await charge();
        await publish();
        const start = Date.now() + 2000;
        provider.issue.mockRejectedValueOnce(new OpenFacturaError('timeout', 0, null, false));
        await processNextDocument(harness.db, provider as any, new Date(start));
        await drain(new Date(start + 24 * HOUR));
        const [doubtful] = await fiscalOf(lost.payment.id);
        expect(doubtful).toMatchObject({ status: 'failed', needsCheck: true });
        expect((await json(await call('POST', `/fiscal/documents/${doubtful.id}/retry`, staff, {}))).error.details.reason).toBe('may_be_issued');
        expect((await call('POST', `/fiscal/documents/${doubtful.id}/retry`, staff, { confirmedNotIssued: true })).status).toBe(200);
    });

    it('fuera de Chile no se ofrece', async () => {
        const abroad = (await json(await harness.request('POST', '/locations', owner, { name: 'Lima', businessType: 'cafe', countryCode: 'PE', currency: 'PEN', timezone: 'America/Lima' }))).data;
        await harness.client`UPDATE resto_locations SET settings = settings || '{"flags":{"catalog":true,"ordering":true,"settlement":true}}'::jsonb WHERE id = ${abroad.id}`;
        const connection = await json(await harness.request('GET', `/locations/${abroad.id}/fiscal/connection`, owner));
        expect(connection.data.supported).toBe(false);
        expect((await harness.request('PUT', `/locations/${abroad.id}/fiscal/connection`, owner, { apiKey: 'llave-de-prueba-0001', testMode: true })).status).toBe(412);
    });
});
