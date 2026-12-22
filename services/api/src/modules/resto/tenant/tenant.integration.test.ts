/**
 * Pruebas de integración contra PostgreSQL real. Se activan con
 * `SIMPLE_TEST_DATABASE_URL`; crean un esquema temporal, aplican la migración
 * 0240 sobre tablas Core mínimas y lo eliminan al terminar.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { publishOutboxBatch, type OutboxHandler } from '../../platform/domain/outbox.js';
import { createRestoHarness, type RestoHarness, type RestoTestUser } from '../test-support.js';

const databaseUrl = process.env.SIMPLE_TEST_DATABASE_URL;

type Fixture = RestoTestUser;

describe.skipIf(!databaseUrl)('SimpleResto Tenant + Core de dominio (Postgres)', () => {
    let harness: RestoHarness;
    let client: RestoHarness['client'];
    let db: any;
    let owner: Fixture;
    let staff: Fixture;
    let otherOwner: Fixture;

    function request(method: string, url: string, user: Fixture | null, body?: unknown, headers: Record<string, string> = {}) {
        return harness.request(method, url, user, body, headers);
    }

    const newLocation = {
        name: 'Café del Centro',
        businessType: 'cafe',
        countryCode: 'CL',
        currency: 'CLP',
        timezone: 'America/Santiago',
    };

    beforeAll(async () => {
        harness = await createRestoHarness(databaseUrl as string, ['0240_simpleresto_foundation', '0241_simpleresto_catalog', '0242_simpleresto_public_menu']);
        ({ client, db } = harness);
        owner = await harness.createUser('owner');
        staff = await harness.createUser('agent', owner.accountId);
        otherOwner = await harness.createUser('owner');
    }, 30_000);

    afterAll(async () => {
        await harness?.close();
    });

    it('exige sesión', async () => {
        const res = await request('GET', '/context', null);
        expect(res.status).toBe(401);
        expect((await res.json()).error.code).toBe('unauthenticated');
    });

    it('devuelve el Business activo y el rol desde la membresía Core', async () => {
        const res = await request('GET', '/context', staff);
        const body = await res.json();
        expect(res.status).toBe(200);
        expect(body.data.business.id).toBe(owner.accountId);
        expect(body.data.role).toBe('staff');
        expect(body.data.locations).toEqual([]);
    });

    it('valida los datos del local', async () => {
        const res = await request('POST', '/locations', owner, { ...newLocation, timezone: 'Marte/Base' });
        expect(res.status).toBe(400);
        const body = await res.json();
        expect(body.error.code).toBe('validation');
        expect(body.error.details.fieldErrors.timezone).toBeTruthy();
    });

    it('Staff no puede crear locales', async () => {
        const res = await request('POST', '/locations', staff, newLocation);
        expect(res.status).toBe(403);
        const [{ count }] = await client`SELECT count(*)::int AS count FROM resto_locations`;
        expect(count).toBe(0);
    });

    let locationId = '';

    it('crea el local, escribe el evento en el outbox y responde igual a un reintento', async () => {
        const key = `test-create-${randomUUID()}`;
        const correlationId = randomUUID();
        const first = await request('POST', '/locations', owner, newLocation, { 'idempotency-key': key, 'x-correlation-id': correlationId });
        expect(first.status).toBe(201);
        expect(first.headers.get('x-correlation-id')).toBe(correlationId);
        const firstBody = await first.json();
        locationId = firstBody.data.id;
        expect(firstBody.data.version).toBe(1);
        expect(firstBody.data.settings.capabilities.hasTables).toBe(false);

        const retry = await request('POST', '/locations', owner, newLocation, { 'idempotency-key': key });
        expect(retry.status).toBe(201);
        expect(retry.headers.get('idempotent-replayed')).toBe('true');
        expect((await retry.json()).data.id).toBe(locationId);

        const events = await client`SELECT type, version, correlation_id, actor_id, business_id, location_id FROM platform_outbox WHERE aggregate_id = ${locationId}`;
        expect(events).toHaveLength(1);
        expect(events[0]).toMatchObject({
            type: 'location.created',
            version: 1,
            correlation_id: correlationId,
            actor_id: owner.userId,
            business_id: owner.accountId,
            location_id: locationId,
        });
    });

    it('rechaza reutilizar la clave con otros datos', async () => {
        const key = `test-reuse-${randomUUID()}`;
        await request('POST', '/locations', owner, { ...newLocation, name: 'Barra Norte' }, { 'idempotency-key': key });
        const res = await request('POST', '/locations', owner, { ...newLocation, name: 'Barra Sur' }, { 'idempotency-key': key });
        expect(res.status).toBe(422);
        expect((await res.json()).error.code).toBe('idempotency_conflict');
    });

    it('un doble envío concurrente crea un solo local', async () => {
        const key = `test-race-${randomUUID()}`;
        const body = { ...newLocation, name: 'Food Truck Plaza' };
        const responses = await Promise.all(Array.from({ length: 5 }, () => request('POST', '/locations', owner, body, { 'idempotency-key': key })));
        expect(responses.every((res) => res.status === 201)).toBe(true);
        const ids = new Set(await Promise.all(responses.map(async (res) => (await res.json()).data.id)));
        expect(ids.size).toBe(1);
        const [{ count }] = await client`SELECT count(*)::int AS count FROM resto_locations WHERE name = 'Food Truck Plaza'`;
        expect(count).toBe(1);
    });

    it('no permite nombres repetidos en el mismo negocio', async () => {
        const res = await request('POST', '/locations', owner, { ...newLocation, name: 'café del centro' });
        expect(res.status).toBe(409);
    });

    it('aísla los locales entre negocios', async () => {
        const read = await request('GET', `/locations/${locationId}`, otherOwner);
        expect(read.status).toBe(404);
        const write = await request('PATCH', `/locations/${locationId}/settings`, otherOwner, { expectedVersion: 1, name: 'Robado' });
        expect(write.status).toBe(404);
        const list = await (await request('GET', '/locations', otherOwner)).json();
        expect(list.data).toEqual([]);
    });

    it('actualiza ajustes con control de versión', async () => {
        const ok = await request('PATCH', `/locations/${locationId}/settings`, owner, { expectedVersion: 1, phone: '+56 9 1234 5678', taxRateBasisPoints: 1900 });
        expect(ok.status).toBe(200);
        const okBody = await ok.json();
        expect(okBody.data.version).toBe(2);
        expect(okBody.data.phone).toBe('+56 9 1234 5678');

        const stale = await request('PATCH', `/locations/${locationId}/settings`, owner, { expectedVersion: 1, name: 'Otro nombre' });
        expect(stale.status).toBe(409);
        const staleBody = await stale.json();
        expect(staleBody.error.code).toBe('version_conflict');
        expect(staleBody.error.details.location.version).toBe(2);
    });

    it('activa una capability (anillo) y lo registra como evento', async () => {
        const res = await request('POST', `/locations/${locationId}/capabilities`, owner, { expectedVersion: 2, capability: 'hasKitchen', enabled: true });
        expect(res.status).toBe(200);
        expect((await res.json()).data.settings.capabilities.hasKitchen).toBe(true);
        const staffTry = await request('POST', `/locations/${locationId}/capabilities`, staff, { expectedVersion: 3, capability: 'hasTables', enabled: true });
        expect(staffTry.status).toBe(403);
        const types = (await client`SELECT type FROM platform_outbox WHERE aggregate_id = ${locationId} ORDER BY seq`).map((row) => row.type);
        expect(types).toEqual(['location.created', 'location.settings_updated', 'location.capability_changed']);
    });

    it('publica eventos una sola vez por handler y reintenta los que fallan', async () => {
        const seen: string[] = [];
        let flakyFailures = 1;
        const recorder: OutboxHandler = {
            name: 'test.recorder',
            accepts: () => true,
            handle: async (event) => { seen.push(event.id); },
        };
        const flaky: OutboxHandler = {
            name: 'test.flaky',
            accepts: (event) => event.type === 'location.created',
            handle: async () => {
                if (flakyFailures > 0) {
                    flakyFailures -= 1;
                    throw new Error('falla transitoria');
                }
            },
        };

        const first = await publishOutboxBatch(db, [recorder, flaky], { batchSize: 100 });
        expect(first.failed).toBeGreaterThanOrEqual(1);
        const [failedRow] = await client`SELECT attempts, last_error, published_at FROM platform_outbox WHERE attempts > 0 LIMIT 1`;
        expect(failedRow.attempts).toBe(1);
        expect(failedRow.last_error).toContain('test.flaky');
        expect(failedRow.published_at).toBeNull();

        // Pasado el backoff, el evento se reintenta; el recorder ya lo había procesado y no se repite.
        const later = () => new Date(Date.now() + 10 * 60_000);
        await publishOutboxBatch(db, [recorder, flaky], { batchSize: 100, now: later });
        const [{ pending }] = await client`SELECT count(*)::int AS pending FROM platform_outbox WHERE published_at IS NULL`;
        expect(pending).toBe(0);
        expect(new Set(seen).size).toBe(seen.length);

        const again = await publishOutboxBatch(db, [recorder, flaky], { batchSize: 100, now: later });
        expect(again.processed).toBe(0);
    });
});
