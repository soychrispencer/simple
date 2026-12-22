import { describe, expect, it } from 'vitest';
import { DEMO_INDUSTRIES } from './industries.js';
import { DEMO_CLIENT_COUNT, planDemoAgenda, santiagoDate } from './plan.js';

const NOW = new Date('2026-12-14T16:00:00Z');

describe('planDemoAgenda', () => {
    it('convierte la hora de Santiago con y sin horario de verano', () => {
        expect(santiagoDate('2026-12-14', '09:00').toISOString()).toBe('2026-12-14T12:00:00.000Z');
        expect(santiagoDate('2026-06-15', '09:00').toISOString()).toBe('2026-06-15T13:00:00.000Z');
    });

    it.each(DEMO_INDUSTRIES.map((industry) => [industry.id, industry] as const))('%s: sin citas encimadas, sin envíos posibles y con pasado y futuro', (_id, industry) => {
        const { clients, appointments } = planDemoAgenda(industry, NOW);
        expect(clients).toHaveLength(DEMO_CLIENT_COUNT);
        expect(clients.every((client) => client.phone.startsWith('+56 9 0000 '))).toBe(true);
        for (let index = 1; index < appointments.length; index += 1) {
            expect(appointments[index]!.startsAt.getTime()).toBeGreaterThanOrEqual(appointments[index - 1]!.endsAt.getTime());
        }
        expect(appointments.filter((item) => item.status === 'completed').length).toBeGreaterThan(50);
        expect(appointments.filter((item) => item.startsAt > NOW).length).toBeGreaterThan(15);
        expect(appointments.every((item) => item.startsAt > NOW ? item.status === 'confirmed' || item.status === 'pending' : true)).toBe(true);
        expect(appointments.some((item) => item.campaign === 'active')).toBe(true);
        expect(appointments.some((item) => item.campaign === 'finished')).toBe(true);
    });
});
