/**
 * Fase 2 — slug del local, foto, modificadores y menú público, contra PostgreSQL
 * real. Se activa con `SIMPLE_TEST_DATABASE_URL`.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createRestoHarness, type RestoHarness, type RestoTestUser } from '../test-support.js';

const databaseUrl = process.env.SIMPLE_TEST_DATABASE_URL;

describe.skipIf(!databaseUrl)('SimpleResto menú público (Postgres)', () => {
    let harness: RestoHarness;
    let owner: RestoTestUser;
    let otherOwner: RestoTestUser;
    let location: any;
    let product: any;

    const json = (res: Response) => res.json() as Promise<any>;
    const newLocation = (name: string) => ({ name, businessType: 'cafe', countryCode: 'CL', currency: 'CLP', timezone: 'America/Santiago' });
    const base = () => `/locations/${location.id}`;

    async function setFlags(id: string, flags: Record<string, boolean>) {
        await harness.client`UPDATE resto_locations SET settings = jsonb_set(settings, '{flags}', ${JSON.stringify(flags)}::jsonb, true) WHERE id = ${id}`;
    }

    async function reloadLocation() {
        const context = await json(await harness.request('GET', '/context', owner));
        location = context.data.locations.find((item: any) => item.id === location.id);
    }

    beforeAll(async () => {
        harness = await createRestoHarness(databaseUrl as string, [
            '0230_simpleresto_foundation',
            '0231_simpleresto_catalog',
            '0232_simpleresto_public_menu',
        ]);
        owner = await harness.createUser('owner');
        otherOwner = await harness.createUser('owner');
        location = (await json(await harness.request('POST', '/locations', owner, newLocation('Café Ñuñoa Centro')))).data;
        await setFlags(location.id, { catalog: true, public_menu: true });
    }, 30_000);

    afterAll(async () => {
        await harness?.close();
    });

    it('genera el slug desde el nombre y le agrega un sufijo si ya está tomado', async () => {
        expect(location.slug).toBe('cafe-nunoa-centro');
        const other = await json(await harness.request('POST', '/locations', otherOwner, newLocation('Café Ñuñoa Centro')));
        expect(other.data.slug).toMatch(/^cafe-nunoa-centro-[0-9a-f]{6}$/);
    });

    it('edita el slug con validación de formato y unicidad', async () => {
        const invalid = await harness.request('PATCH', `${base()}/settings`, owner, { expectedVersion: location.version, slug: 'Café Ñuñoa!' });
        expect(invalid.status).toBe(400);
        const reserved = await harness.request('PATCH', `${base()}/settings`, owner, { expectedVersion: location.version, slug: 'panel' });
        expect(reserved.status).toBe(400);
        const reservedName = await json(await harness.request('POST', '/locations', otherOwner, newLocation('Panel')));
        expect(reservedName.data.slug).toMatch(/^panel-[0-9a-f]{6}$/);

        const otherSlug = (await json(await harness.request('GET', '/context', otherOwner))).data.locations[0].slug;
        const taken = await harness.request('PATCH', `${base()}/settings`, owner, { expectedVersion: location.version, slug: otherSlug });
        expect(taken.status).toBe(409);
        expect((await json(taken)).error.details.fieldErrors.slug).toBeTruthy();

        const ok = await json(await harness.request('PATCH', `${base()}/settings`, owner, { expectedVersion: location.version, slug: 'cafe-nunoa' }));
        expect(ok.data.slug).toBe('cafe-nunoa');
        location = ok.data;
    });

    it('acepta solo fotos de nuestro storage', async () => {
        const external = await harness.request('POST', `${base()}/products`, owner, {
            name: 'Latte', amountMinor: 3500, imageUrl: 'https://example.com/latte.jpg',
        });
        expect(external.status).toBe(400);
        expect((await json(external)).error.details.fieldErrors.imageUrl).toBeTruthy();

        const res = await harness.request('POST', `${base()}/products`, owner, {
            name: 'Latte', amountMinor: 3500, imageUrl: '/uploads/resto/latte.webp', publish: true,
        });
        expect(res.status).toBe(201);
        product = (await json(res)).data;
        expect(product).toMatchObject({ imageUrl: '/uploads/resto/latte.webp', modifierGroups: [] });
    });

    it('guarda modificadores, conserva ids enviados y sube la versión del producto', async () => {
        const first = await harness.request('PUT', `${base()}/products/${product.id}/modifiers`, owner, {
            expectedVersion: product.version,
            groups: [
                { name: 'Leche', minSelect: 1, maxSelect: 1, options: [{ name: 'Entera' }, { name: 'Avena', priceDeltaMinor: 500 }] },
                { name: 'Extras', maxSelect: 3, options: [{ name: 'Shot extra', priceDeltaMinor: 800 }] },
            ],
        });
        expect(first.status).toBe(200);
        const saved = (await json(first)).data;
        expect(saved.version).toBe(product.version + 1);
        expect(saved.modifierGroups.map((group: any) => group.name)).toEqual(['Leche', 'Extras']);
        expect(saved.modifierGroups[0].options[1]).toMatchObject({ name: 'Avena', priceDeltaMinor: 500 });

        const milk = saved.modifierGroups[0];
        const second = await json(await harness.request('PUT', `${base()}/products/${product.id}/modifiers`, owner, {
            expectedVersion: saved.version,
            groups: [{ id: milk.id, name: 'Tipo de leche', minSelect: 1, maxSelect: 1, options: [{ id: milk.options[1].id, name: 'Avena', priceDeltaMinor: 600 }] }],
        }));
        expect(second.data.modifierGroups).toHaveLength(1);
        expect(second.data.modifierGroups[0]).toMatchObject({ id: milk.id, name: 'Tipo de leche' });
        expect(second.data.modifierGroups[0].options).toEqual([{ id: milk.options[1].id, name: 'Avena', priceDeltaMinor: 600 }]);
        product = second.data;

        const rows = await harness.client`SELECT type FROM platform_outbox WHERE aggregate_id = ${product.id} AND type = 'product.modifiers_changed'`;
        expect(rows).toHaveLength(2);
    });

    it('rechaza modificadores inválidos, versiones viejas e ids de otro producto', async () => {
        const minOverMax = await harness.request('PUT', `${base()}/products/${product.id}/modifiers`, owner, {
            expectedVersion: product.version,
            groups: [{ name: 'Leche', minSelect: 2, maxSelect: 1, options: [{ name: 'Entera' }, { name: 'Avena' }] }],
        });
        expect(minOverMax.status).toBe(400);

        const stale = await harness.request('PUT', `${base()}/products/${product.id}/modifiers`, owner, { expectedVersion: 1, groups: [] });
        expect(stale.status).toBe(409);

        const other = (await json(await harness.request('POST', `${base()}/products`, owner, { name: 'Mocha', amountMinor: 3900 }))).data;
        const foreign = await harness.request('PUT', `${base()}/products/${other.id}/modifiers`, owner, {
            expectedVersion: other.version,
            groups: [{ id: product.modifierGroups[0].id, name: 'Robado', options: [{ name: 'X' }] }],
        });
        expect(foreign.status).toBe(400);
    });

    it('el menú público responde 404 hasta que el dueño lo publica', async () => {
        const hidden = await harness.request('GET', `/public/menus/${location.slug}`, null);
        expect(hidden.status).toBe(404);

        const published = await json(await harness.request('PATCH', `${base()}/settings`, owner, { expectedVersion: location.version, publicMenu: true }));
        expect(published.data.settings.publicMenu).toBe(true);
        location = published.data;

        const res = await harness.request('GET', `/public/menus/${location.slug.toUpperCase()}`, null);
        expect(res.status).toBe(200);
        const menu = (await json(res)).data;
        expect(menu.location).toMatchObject({ slug: 'cafe-nunoa', name: 'Café Ñuñoa Centro', currency: 'CLP' });
        // Solo productos publicados: el Mocha quedó en borrador.
        const names = menu.categories.flatMap((section: any) => section.products.map((item: any) => item.name));
        expect(names).toEqual(['Latte']);
        expect(menu.categories[0].products[0]).toMatchObject({
            price: { amountMinor: 3500, currency: 'CLP' },
            available: true,
            imageUrl: '/uploads/resto/latte.webp',
        });
        expect(menu.categories[0].products[0].modifierGroups[0].options[0].priceDeltaMinor).toBe(600);
    });

    it('muestra agotados marcados y se oculta si se apaga el flag', async () => {
        await harness.request('PUT', `${base()}/products/${product.id}/availability`, owner, { available: false });
        const menu = (await json(await harness.request('GET', `/public/menus/${location.slug}`, null))).data;
        expect(menu.categories[0].products[0].available).toBe(false);

        await setFlags(location.id, { catalog: true, public_menu: false });
        const off = await harness.request('GET', `/public/menus/${location.slug}`, null);
        expect(off.status).toBe(404);
        await setFlags(location.id, { catalog: true, public_menu: true });
    });

    it('responde 404 a slugs inexistentes o mal formados', async () => {
        expect((await harness.request('GET', '/public/menus/no-existe', null)).status).toBe(404);
        expect((await harness.request('GET', '/public/menus/..%2F..', null)).status).toBe(404);
    });
});
