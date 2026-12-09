import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addChileVat, AGENDA_PRICING } from '@simple/utils';

vi.mock('../../db/index.js', () => ({ db: {} }));
vi.mock('../mercadopago/service.js', () => ({ updatePreapprovalRecurringAmount: vi.fn() }));
vi.mock('./admin-plan-rules.js', () => ({
    AGENDA_RENEWAL_CANCELLED_STATUS: 'renewal_cancelled',
    isLiveMercadoPagoSubscription: (sub: { providerSubscriptionId?: string | null; status?: string }) => (
        Boolean(sub?.providerSubscriptionId?.startsWith('mp-')) && sub.status === 'active'
    ),
    resolvePaidPeriodEnd: vi.fn(),
}));

import { resolvePaidPeriodEnd } from './admin-plan-rules.js';
import { agendaBusinessMonthlyChargeClp, planAgendaProToBusinessUpgrade } from './business-upgrade.js';

const now = new Date('2026-12-10T12:00:00Z');

function sub(overrides: Record<string, unknown>) {
    return {
        id: 'sub-1',
        planSlug: 'pro',
        status: 'active',
        providerSubscriptionId: null,
        providerStatus: null,
        expiresAt: null,
        startedAt: new Date('2026-11-20T12:00:00Z'),
        billingCycle: 'monthly',
        ...overrides,
    } as never;
}

describe('cobro mensual del plan Negocios', () => {
    it('incluye 3 profesionales y suma cada adicional, con IVA', () => {
        expect(agendaBusinessMonthlyChargeClp(1)).toBe(addChileVat(AGENDA_PRICING.teamsMonthlyNetClp));
        expect(agendaBusinessMonthlyChargeClp(3)).toBe(addChileVat(AGENDA_PRICING.teamsMonthlyNetClp));
        expect(agendaBusinessMonthlyChargeClp(5)).toBe(addChileVat(
            AGENDA_PRICING.teamsMonthlyNetClp + 2 * AGENDA_PRICING.teamsAdditionalProfessionalNetClp,
        ));
    });
});

describe('paso de Pro a Negocios', () => {
    beforeEach(() => vi.mocked(resolvePaidPeriodEnd).mockReset());

    it('Pro pagado con Mercado Pago: el primer cobro llega al terminar lo pagado y se corta Pro', async () => {
        const periodEnd = new Date('2026-12-20T12:00:00Z');
        vi.mocked(resolvePaidPeriodEnd).mockResolvedValue(periodEnd);
        const upgrade = await planAgendaProToBusinessUpgrade(sub({ providerSubscriptionId: 'mp-pro-1' }), now);
        expect(upgrade).toEqual({ firstChargeAt: periodEnd, replacesProviderSubscriptionId: 'mp-pro-1' });
    });

    it('Pro con renovación cortada: el primer cobro llega en su fecha de término, sin nada que cortar', async () => {
        const expiresAt = new Date('2026-12-28T12:00:00Z');
        const upgrade = await planAgendaProToBusinessUpgrade(sub({ providerStatus: 'renewal_cancelled', expiresAt }), now);
        expect(upgrade).toEqual({ firstChargeAt: expiresAt, replacesProviderSubscriptionId: null });
    });

    it('Pro de regalo: Negocios se cobra al contratar', async () => {
        const upgrade = await planAgendaProToBusinessUpgrade(sub({ providerSubscriptionId: 'admin-manual-1', expiresAt: new Date('2027-01-07') }), now);
        expect(upgrade).toEqual({ firstChargeAt: null, replacesProviderSubscriptionId: null });
    });

    it('si no tiene Pro vigente no es un paso de Pro a Negocios', async () => {
        expect(await planAgendaProToBusinessUpgrade(sub({ planSlug: 'enterprise' }), now)).toBeNull();
        expect(await planAgendaProToBusinessUpgrade(sub({ status: 'cancelled' }), now)).toBeNull();
        expect(await planAgendaProToBusinessUpgrade(null, now)).toBeNull();
    });
});
