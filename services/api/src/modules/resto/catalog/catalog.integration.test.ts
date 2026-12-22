/**
 * Catalog (T3) contra PostgreSQL real. Se activa con `SIMPLE_TEST_DATABASE_URL`.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createRestoHarness, type RestoHarness, type RestoTestUser } from '../test-support.js';

const databaseUrl = process.env.SIMPLE_TEST_DATABASE_URL;

describe.skipIf(!databaseUrl)('SimpleResto Catalog (Postgres)', () => {
    let harness: RestoHarness;
    let owner: RestoTestUser;
    let staff: RestoTestUser;
    let otherOwner: RestoTestUser;
    let locationId: string;
    let secondLocationId: string;
    let categoryId: string;
    let productId: string;

    const location = (name: string) => ({ name, businessType: 'cafe', countryCode: 'CL', currency: 'CLP', timezone: 'America/Santiago' });
    const base = () => `/locations/${locationId}`;

    async function json(res: Response) {
        return res.json() as Promise<any>;
    }

    async function outboxTypes(aggregateId: string): Promise<string[]> {
        const rows = await harness.client`SELECT type FROM platform_outbox WHERE aggregate_id = ${aggregateId} ORDER BY seq`;
        return rows.map((row) => row.type as string);
    }

    async function enableCatalog(id: string) {
        await harness.client`UPDATE resto_locations SET settings = jsonb_set(settings, '{flags}', '{"catalog": true}'::jsonb, true) WHERE id = ${id}`;
    }

    beforeAll(async () => {
        harness = await createRestoHarness(databaseUrl as string, ['0240_simpleresto_foundation', '0241_simpleresto_catalog', '0242_simpleresto_public_menu']);
        owner = await harness.createUser('owner');
        staff = await harness.createUser('agent', owner.accountId);
        otherOwner = await harness.createUser('owner');
        locationId = (await json(await harness.request('POST', '/locations', owner, location('Café Centro')))).data.id;
        secondLocationId = (await json(await harness.request('POST', '/locations', owner, location('Café Plaza')))).data.id;
    }, 30_000);

    afterAll(async () => {
        await harness?.close();
    });

    it('responde 404 feature_disabled mientras la carta no esté activa en el local', async () => {
        const res = await harness.request('GET', `${base()}/catalog`, owner);
        expect(res.status).toBe(404);
        expect((await json(res)).error.code).toBe('feature_disabled');
        await enableCatalog(locationId);
        await enableCatalog(secondLocationId);
        const enabled = await json(await harness.request('GET', `${base()}/catalog`, owner));
        expect(enabled.data).toMatchObject({ currency: 'CLP', categories: [], products: [] });
    });

    it('crea categorías y rechaza nombres duplicados', async () => {
        const res = await harness.request('POST', `${base()}/categories`, owner, { name: 'Cafés' });
        expect(res.status).toBe(201);
        categoryId = (await json(res)).data.id;
        const duplicate = await harness.request('POST', `${base()}/categories`, owner, { name: 'cafés' });
        expect(duplicate.status).toBe(409);
        expect(await outboxTypes(categoryId)).toEqual(['category.created']);
    });

    it('Staff no puede editar la carta', async () => {
        const res = await harness.request('POST', `${base()}/products`, staff, { name: 'Latte', amountMinor: 3500 });
        expect(res.status).toBe(403);
    });

    it('valida que el precio sea un entero no negativo', async () => {
        const decimal = await harness.request('POST', `${base()}/products`, owner, { name: 'Latte', amountMinor: 3500.5 });
        expect(decimal.status).toBe(400);
        const negative = await harness.request('POST', `${base()}/products`, owner, { name: 'Latte', amountMinor: -1 });
        expect(negative.status).toBe(400);
    });

    it('crea un producto con precio en la moneda del local, ignorando la que mande el cliente', async () => {
        const res = await harness.request('POST', `${base()}/products`, owner, {
            name: 'Latte', description: 'Doble shot', categoryId, amountMinor: 3500, currency: 'USD',
        }, { 'Idempotency-Key': 'create-product-latte-1' });
        expect(res.status).toBe(201);
        const product = (await json(res)).data;
        productId = product.id;
        expect(product).toMatchObject({
            status: 'draft', version: 1, categoryId, price: { amountMinor: 3500, currency: 'CLP' }, available: true, sellable: false,
        });
        expect(await outboxTypes(productId)).toEqual(['product.created', 'offer.changed']);

        const replay = await harness.request('POST', `${base()}/products`, owner, {
            name: 'Latte', description: 'Doble shot', categoryId, amountMinor: 3500, currency: 'USD',
        }, { 'Idempotency-Key': 'create-product-latte-1' });
        expect(replay.headers.get('Idempotent-Replayed')).toBe('true');
        const [{ count }] = await harness.client`SELECT count(*)::int AS count FROM resto_products`;
        expect(count).toBe(1);
    });

    it('publica y queda vendible; con versión vieja responde 409 con el producto actual', async () => {
        const published = await json(await harness.request('POST', `${base()}/products/${productId}/publish`, owner, { expectedVersion: 1 }));
        expect(published.data).toMatchObject({ status: 'published', version: 2, sellable: true });

        const stale = await harness.request('PATCH', `${base()}/products/${productId}`, owner, { expectedVersion: 1, name: 'Latte grande' });
        expect(stale.status).toBe(409);
        const body = await json(stale);
        expect(body.error.code).toBe('version_conflict');
        expect(body.error.details.product.version).toBe(2);
    });

    it('cambia el precio solo si es distinto y registra desde/hasta', async () => {
        const same = await json(await harness.request('PUT', `${base()}/products/${productId}/offer`, owner, { amountMinor: 3500 }));
        expect(same.data.price.amountMinor).toBe(3500);
        const changed = await json(await harness.request('PUT', `${base()}/products/${productId}/offer`, owner, { amountMinor: 3900 }));
        expect(changed.data.price.amountMinor).toBe(3900);
        const offers = await harness.client`SELECT payload FROM platform_outbox WHERE aggregate_id = ${productId} AND type = 'offer.changed' ORDER BY seq`;
        expect(offers.map((row) => row.payload)).toEqual([
            { from: null, to: 3500, currency: 'CLP' },
            { from: 3500, to: 3900, currency: 'CLP' },
        ]);
    });

    it('el precio y la disponibilidad son por local (ADR-007)', async () => {
        const other = await json(await harness.request('GET', `/locations/${secondLocationId}/catalog`, owner));
        const product = other.data.products.find((item: any) => item.id === productId);
        expect(product).toMatchObject({ status: 'published', price: null, sellable: false });

        const res = await harness.request('POST', `/locations/${secondLocationId}/products/${productId}/unpublish`, owner, { expectedVersion: 2 });
        expect(res.status).toBe(200);
        const republish = await harness.request('POST', `/locations/${secondLocationId}/products/${productId}/publish`, owner, { expectedVersion: 3 });
        expect(republish.status).toBe(412);
        expect((await json(republish)).error.message).toContain('precio');

        await harness.request('PUT', `/locations/${secondLocationId}/products/${productId}/offer`, owner, { amountMinor: 4200 });
        const ok = await json(await harness.request('POST', `/locations/${secondLocationId}/products/${productId}/publish`, owner, { expectedVersion: 3 }));
        expect(ok.data).toMatchObject({ status: 'published', price: { amountMinor: 4200 } });
        const first = await json(await harness.request('GET', `${base()}/catalog`, owner));
        expect(first.data.products[0].price.amountMinor).toBe(3900);
    });

    it('marca agotado en un local sin afectar el otro', async () => {
        const soldOut = await json(await harness.request('PUT', `${base()}/products/${productId}/availability`, owner, { available: false }));
        expect(soldOut.data).toMatchObject({ available: false, sellable: false });
        await harness.request('PUT', `${base()}/products/${productId}/availability`, owner, { available: false });
        const events = await harness.client`SELECT count(*)::int AS count FROM platform_outbox WHERE aggregate_id = ${productId} AND type = 'availability.changed'`;
        expect(events[0].count).toBe(1);
        const other = await json(await harness.request('GET', `/locations/${secondLocationId}/catalog`, owner));
        expect(other.data.products[0].available).toBe(true);
    });

    it('aísla la carta entre negocios', async () => {
        const read = await harness.request('GET', `${base()}/catalog`, otherOwner);
        expect(read.status).toBe(404);
        const theirLocation = (await json(await harness.request('POST', '/locations', otherOwner, location('Otro local')))).data.id;
        await enableCatalog(theirLocation);
        const write = await harness.request('PUT', `/locations/${theirLocation}/products/${productId}/offer`, otherOwner, { amountMinor: 1 });
        expect(write.status).toBe(404);
        const theirCatalog = await json(await harness.request('GET', `/locations/${theirLocation}/catalog`, otherOwner));
        expect(theirCatalog.data.products).toEqual([]);
    });

    it('no elimina una categoría con productos; sí después de archivarlos', async () => {
        const blocked = await harness.request('POST', `${base()}/categories/${categoryId}/archive`, owner, { expectedVersion: 1 });
        expect(blocked.status).toBe(412);
        const archived = await harness.request('POST', `${base()}/products/${productId}/archive`, owner, { expectedVersion: 4 });
        expect(archived.status).toBe(200);
        const ok = await harness.request('POST', `${base()}/categories/${categoryId}/archive`, owner, { expectedVersion: 1 });
        expect(ok.status).toBe(200);
        const catalog = await json(await harness.request('GET', `${base()}/catalog`, owner));
        expect(catalog.data).toMatchObject({ categories: [], products: [] });
        // El nombre de un producto archivado queda libre para reutilizarse.
        const reused = await harness.request('POST', `${base()}/products`, owner, { name: 'Latte', amountMinor: 3000 });
        expect(reused.status).toBe(201);
    });
});
