import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { insightRanges } from '@simple/utils';
import { agendaInsights, countNewPeople, insightBreakdown, insightTotals, withoutMoney, type InsightAppointment } from './insights.js';

// Antes de cargar el módulo: la conexión se arma con esta dirección.
const databaseUrl = vi.hoisted(() => {
    const url = process.env.SIMPLE_AGENDA_TEST_DATABASE_URL;
    if (url) process.env.DATABASE_URL = url;
    return url;
});

const TZ = 'America/Santiago';
const now = new Date('2026-12-10T15:00:00.000Z');
const visit = (startsAt: string, extra: Partial<InsightAppointment> = {}): InsightAppointment => {
    const start = new Date(startsAt);
    return { startsAt: start, endsAt: new Date(start.getTime() + 3_600_000), status: 'completed', price: '20000', person: 'ana', personName: 'Ana', serviceId: 's1', serviceName: 'Consulta', weekday: 2, hour: 11, ...extra };
};

describe('estadísticas de la agenda', () => {
    it('cuenta como atendida la confirmada que ya pasó, y separa nuevas de las que vuelven', () => {
        const range = insightRanges('month', now, TZ).current;
        const rows = [
            visit('2026-12-02T14:00:00Z'),
            visit('2026-12-03T14:00:00Z', { status: 'confirmed', person: 'beto', price: null }),
            visit('2026-12-04T14:00:00Z', { person: 'beto', price: null }),
            visit('2026-12-10T20:00:00Z', { status: 'confirmed', person: 'caro' }),
            visit('2026-12-04T14:00:00Z', { status: 'no_show' }),
            visit('2026-12-05T14:00:00Z', { status: 'cancelled' }),
            visit('2026-11-20T14:00:00Z'),
        ];
        const first = new Map([['ana', new Date('2026-11-20T14:00:00Z')], ['beto', new Date('2026-12-03T14:00:00Z')]]);
        const payments = [{ amount: '20000', paidAt: new Date('2026-12-02T15:00:00Z') }, { amount: '9000', paidAt: new Date('2026-11-30T15:00:00Z') }];
        expect(insightTotals(rows, payments, first, range, now)).toEqual({
            revenue: 20000, attended: 3, people: 2, newPeople: 1, returning: 2, noShows: 1, cancelled: 1, averagePrice: 20000,
        });
    });

    it('ordena los servicios por lo que dejan y muestra las horas seguidas', () => {
        const range = insightRanges('month', now, TZ).current;
        const result = insightBreakdown([
            visit('2026-12-02T14:00:00Z', { serviceId: 'a', serviceName: 'Control', price: '10000', hour: 9 }),
            visit('2026-12-02T15:00:00Z', { serviceId: 'a', serviceName: 'Control', price: '10000', hour: 9 }),
            visit('2026-12-03T14:00:00Z', { serviceId: 'b', serviceName: 'Evaluación', price: '50000', hour: 12 }),
        ], range, now);
        expect(result.services.map((row) => [row.name, row.count, row.revenue])).toEqual([['Evaluación', 1, 50000], ['Control', 2, 20000]]);
        expect(result.hours).toEqual([{ hour: 9, count: 2 }, { hour: 10, count: 0 }, { hour: 11, count: 0 }, { hour: 12, count: 1 }]);
        expect(insightBreakdown([], range, now).hours).toEqual([]);
    });
});

describe.skipIf(!databaseUrl)('estadísticas de la agenda (Postgres)', () => {
    const [mine, other] = [randomUUID(), randomUUID()];
    let client: any;

    beforeAll(async () => {
        const { default: postgres } = await import('postgres');
        client = postgres(databaseUrl as string);
        for (const id of [mine, other]) {
            const [user] = await client`INSERT INTO users (email, name, role) VALUES (${`${id}@prueba.test`}, 'Prueba', 'user') RETURNING id`;
            await client`INSERT INTO agenda_professional_profiles (id, user_id, slug) VALUES (${id}, ${user.id}, ${id})`;
        }
        await client`INSERT INTO agenda_appointments (professional_id, client_name, starts_at, ends_at, duration_minutes, status, price) VALUES
            (${mine}, 'Ana', '2026-12-02 14:00', '2026-12-02 15:00', 60, 'completed', 20000),
            (${other}, 'Zoe', '2026-12-02 14:00', '2026-12-02 15:00', 60, 'completed', 99000)`;
        await client`INSERT INTO agenda_payments (professional_id, amount, status, paid_at) VALUES
            (${mine}, 20000, 'paid', '2026-12-02 15:00'), (${mine}, 5000, 'refunded', '2026-12-02 15:00'), (${other}, 99000, 'paid', '2026-12-02 15:00')`;
    });

    afterAll(async () => {
        await client`DELETE FROM agenda_payments WHERE professional_id IN ${client([mine, other])}`;
        await client`DELETE FROM agenda_appointments WHERE professional_id IN ${client([mine, other])}`;
        await client`DELETE FROM agenda_professional_profiles WHERE id IN ${client([mine, other])}`;
        await client`DELETE FROM users WHERE email IN ${client([`${mine}@prueba.test`, `${other}@prueba.test`])}`;
        await client.end();
    });

    it('solo cuenta lo de la cuenta dueña y deja fuera lo devuelto', async () => {
        const result = await agendaInsights(mine, TZ, 'month', now);
        expect(result.totals).toMatchObject({ revenue: 20000, attended: 1, newPeople: 1 });
        expect(result.clients.map((row) => row.name)).toEqual(['Ana']);
        expect(result.weekdays[2]).toEqual({ weekday: 3, count: 1 });
        expect(result.hours).toEqual([{ hour: 11, count: 1 }]);
        expect(await countNewPeople(other, insightRanges('month', now, TZ).current, now)).toBe(1);
        expect(withoutMoney(result).totals.revenue).toBe(0);
    });
});
