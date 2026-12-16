import { describe, expect, it } from 'vitest';
import { ruleModality, rulesForModalities, serviceModalities } from './day-modality.js';
import { createAgendaBookingSchedule } from './router.js';

const week = [
    { day: 1, modality: 'online' },
    { day: 3, modality: 'presential' },
    { day: 5, modality: 'both' },
    { day: 6 },
];
const days = (modalities?: string[]) => rulesForModalities(week, modalities).map((rule) => rule.day);

describe('modalidad por día', () => {
    it('un servicio online no ofrece los días solo presenciales', () => {
        expect(days(serviceModalities({ isOnline: true, isPresential: false }))).toEqual([1, 5, 6]);
    });

    it('un servicio presencial no ofrece los días solo online', () => {
        expect(days(serviceModalities({ isOnline: false, isPresential: true }))).toEqual([3, 5, 6]);
    });

    it('un servicio con ambas modalidades ofrece todos los días', () => {
        expect(days(serviceModalities({ isOnline: true, isPresential: true }))).toEqual([1, 3, 5, 6]);
    });

    it('al reservar presencial no se puede tomar una hora de un día online', () => {
        expect(days(['presential'])).not.toContain(1);
        expect(days(['online'])).not.toContain(3);
    });

    it('sin servicio o sin modalidad configurada no cambia nada', () => {
        expect(days(serviceModalities(null))).toEqual([1, 3, 5, 6]);
        expect(ruleModality('cualquiera')).toBe('both');
        expect(ruleModality(undefined)).toBe('both');
    });
});

describe('horas libres con modalidad por día', () => {
    // Semana como la pide un profesional: miércoles presencial, lunes y jueves online.
    const rules = [1, 3, 4].map((dayOfWeek) => ({
        dayOfWeek, startTime: '09:00', endTime: '11:00', isActive: true,
        modality: dayOfWeek === 3 ? 'presential' : 'online',
    }));
    const table = (name: string) => new Proxy({ name } as Record<string, unknown>, {
        get: (target, key) => (key in target ? target[key as string] : String(key)),
    });
    const tables = {
        agendaAvailabilityRules: table('rules'),
        agendaBlockedSlots: table('blocked'),
        agendaAppointments: table('appointments'),
    };
    // El "where" lleva el día pedido; devolvemos las reglas de ese día.
    const db = {
        select: () => ({
            from: (from: { name: string }) => ({
                where: async (day: number | undefined) => (from.name === 'rules' ? rules.filter((rule) => rule.dayOfWeek === day) : []),
            }),
        }),
    };
    const { getPublicBookingSlots } = createAgendaBookingSchedule({
        db,
        sql: () => undefined,
        tables,
        dbHelpers: {
            eq: (column: string, value: unknown) => (column === 'dayOfWeek' ? value : undefined),
            and: (...parts: unknown[]) => parts.find((part) => typeof part === 'number'),
            lt: () => undefined,
        },
        generateSlots: (dayRules: unknown[]) => dayRules,
    } as never);
    const profile = { id: 'p1', timezone: 'America/Santiago', alwaysOpen: false, minNoticeHours: 0 };
    const count = async (date: string, modalities?: string[]) => (
        await getPublicBookingSlots(profile, date, 60, db, undefined, modalities)
    ).length;

    // 2027-01-04 es lunes; 2027-01-06, miércoles.
    it('online no ofrece el miércoles y presencial solo ofrece el miércoles', async () => {
        expect(await count('2027-01-04', ['online'])).toBeGreaterThan(0);
        expect(await count('2027-01-06', ['online'])).toBe(0);
        expect(await count('2027-01-04', ['presential'])).toBe(0);
        expect(await count('2027-01-06', ['presential'])).toBeGreaterThan(0);
    });

    it('un servicio con ambas modalidades ve toda la semana', async () => {
        expect(await count('2027-01-04', ['online', 'presential'])).toBeGreaterThan(0);
        expect(await count('2027-01-06', ['online', 'presential'])).toBeGreaterThan(0);
    });
});
