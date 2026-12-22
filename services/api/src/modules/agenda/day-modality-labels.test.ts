import { describe, expect, it } from 'vitest';
import { buildOperatorSiteScheduleDays, operatorSiteDayModalityLabel } from '@simple/utils';

const rule = (dayOfWeek: number, modality?: string) => ({ dayOfWeek, startTime: '09:00', endTime: '18:00', isActive: true, modality });
const labels = (rules: ReturnType<typeof rule>[]) => {
    const days = buildOperatorSiteScheduleDays(rules);
    return days.map((day) => operatorSiteDayModalityLabel(days, day));
};

describe('modalidad en los horarios públicos', () => {
    it('no muestra nada si todos los días se atienden de las dos formas', () => {
        expect(labels([rule(1, 'both'), rule(2)]).every((label) => label === null)).toBe(true);
    });

    it('marca cada día abierto cuando alguno está limitado', () => {
        expect(labels([rule(1, 'online'), rule(2, 'both'), rule(3, 'presential')]))
            .toEqual(['Online', 'Online y presencial', 'Presencial', null, null, null, null]);
    });
});
