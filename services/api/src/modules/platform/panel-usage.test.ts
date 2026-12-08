import { describe, expect, it } from 'vitest';
import { panelUsageDay, panelUsageVisitSchema } from './panel-usage.js';

describe('medición de uso del panel', () => {
    it('acepta rutas del panel ya normalizadas', () => {
        expect(panelUsageVisitSchema.safeParse({ vertical: 'agenda', section: '/panel/clientes/:id' }).success).toBe(true);
        expect(panelUsageVisitSchema.safeParse({ vertical: 'agenda', section: '/panel' }).success).toBe(true);
    });

    it('rechaza rutas fuera del panel o con datos', () => {
        expect(panelUsageVisitSchema.safeParse({ vertical: 'agenda', section: '/admin' }).success).toBe(false);
        expect(panelUsageVisitSchema.safeParse({ vertical: 'agenda', section: '/panel/clientes?nombre=ana' }).success).toBe(false);
        expect(panelUsageVisitSchema.safeParse({ vertical: 'fans', section: '/panel' }).success).toBe(false);
    });

    it('usa el día de Chile', () => {
        expect(panelUsageDay(new Date('2026-12-07T02:30:00Z'))).toBe('2026-12-06');
    });
});
