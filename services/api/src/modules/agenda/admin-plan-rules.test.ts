import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../mercadopago/service.js', () => ({
    cancelPreapproval: vi.fn(),
    getPreapprovalById: vi.fn(),
}));
vi.mock('../subscriptions/persist-db.js', () => ({
    loadCurrentSubscriptionFromDb: vi.fn(),
    persistUserSubscription: vi.fn(),
}));
vi.mock('./cancel-subscription.js', () => ({
    cancelAgendaProSubscription: vi.fn(),
}));

import { cancelPreapproval, getPreapprovalById } from '../mercadopago/service.js';
import { loadCurrentSubscriptionFromDb, persistUserSubscription } from '../subscriptions/persist-db.js';
import { cancelAgendaProSubscription } from './cancel-subscription.js';
import { endAgendaPlanFromAdmin, giftExpiryError, isLiveMercadoPagoSubscription } from './admin-plan-rules.js';

const DAY = 86_400_000;

function sub(overrides: Record<string, unknown> = {}) {
    return {
        id: 'sub-1',
        accountId: 'acc-1',
        userId: 'user-1',
        vertical: 'agenda',
        billingProfileType: null,
        planSlug: 'pro',
        planName: 'Pro',
        billingCycle: 'monthly',
        priceMonthly: 14990,
        currency: 'CLP',
        features: [],
        status: 'active',
        providerStatus: 'authorized',
        providerSubscriptionId: 'mp-pre-123',
        startedAt: new Date(Date.now() - 5 * DAY),
        updatedAt: new Date(),
        expiresAt: null,
        ...overrides,
    } as never;
}

describe('reglas de planes desde SimpleAdmin', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(persistUserSubscription).mockResolvedValue({ subscriptionDbId: 'sub-1', planSlug: 'pro', applied: true });
        vi.mocked(cancelAgendaProSubscription).mockResolvedValue({ ok: true, message: 'ok' });
    });

    it('reconoce solo las suscripciones que cobra Mercado Pago', () => {
        expect(isLiveMercadoPagoSubscription(sub())).toBe(true);
        expect(isLiveMercadoPagoSubscription(sub({ providerSubscriptionId: 'admin-manual-1' }))).toBe(false);
        expect(isLiveMercadoPagoSubscription(sub({ providerSubscriptionId: 'cancelled-renewal-mp-pre-123' }))).toBe(false);
        expect(isLiveMercadoPagoSubscription(sub({ status: 'cancelled' }))).toBe(false);
        expect(isLiveMercadoPagoSubscription(null)).toBe(false);
    });

    it('un regalo exige fecha futura', () => {
        expect(giftExpiryError(null)).toMatch(/hasta qué fecha/);
        expect(giftExpiryError(new Date(Date.now() - DAY))).toMatch(/futura/);
        expect(giftExpiryError(new Date(Date.now() + DAY))).toBeNull();
    });

    it('a quien paga le corta la renovación y le deja el plan hasta el próximo cobro', async () => {
        const nextPayment = new Date(Date.now() + 25 * DAY);
        vi.mocked(loadCurrentSubscriptionFromDb).mockResolvedValue(sub());
        vi.mocked(getPreapprovalById).mockResolvedValue({ next_payment_date: nextPayment.toISOString() });

        const result = await endAgendaPlanFromAdmin('user-1', 'acc-1', true);

        expect(result.ok).toBe(true);
        expect(result.ok && result.keepsUntil?.toISOString()).toBe(nextPayment.toISOString());
        expect(cancelPreapproval).toHaveBeenCalledWith('mp-pre-123');
        expect(cancelAgendaProSubscription).not.toHaveBeenCalled();
        expect(persistUserSubscription).toHaveBeenCalledWith(expect.objectContaining({
            status: 'active',
            providerStatus: 'renewal_cancelled',
            providerSubscriptionId: 'cancelled-renewal-mp-pre-123',
            expectedProviderSubscriptionId: 'mp-pre-123',
            expiresAt: nextPayment,
        }));
    });

    it('si Mercado Pago no informa el próximo cobro, calcula el fin del mes pagado', async () => {
        vi.mocked(loadCurrentSubscriptionFromDb).mockResolvedValue(sub());
        vi.mocked(getPreapprovalById).mockRejectedValue(new Error('timeout'));

        const result = await endAgendaPlanFromAdmin('user-1', 'acc-1', true);

        expect(result.ok).toBe(true);
        const keepsUntil = result.ok ? result.keepsUntil : null;
        expect(keepsUntil && keepsUntil.getTime() > Date.now()).toBe(true);
        expect(keepsUntil && keepsUntil.getTime() < Date.now() + 32 * DAY).toBe(true);
    });

    it('si no se puede cancelar en Mercado Pago, no toca nada', async () => {
        vi.mocked(loadCurrentSubscriptionFromDb).mockResolvedValue(sub());
        vi.mocked(getPreapprovalById).mockResolvedValue({ next_payment_date: new Date(Date.now() + 10 * DAY).toISOString() });
        vi.mocked(cancelPreapproval).mockRejectedValueOnce(new Error('MP caído'));

        const result = await endAgendaPlanFromAdmin('user-1', 'acc-1', true);

        expect(result.ok).toBe(false);
        expect(persistUserSubscription).not.toHaveBeenCalled();
    });

    it('un regalo se quita de inmediato sin llamar a Mercado Pago', async () => {
        vi.mocked(loadCurrentSubscriptionFromDb).mockResolvedValue(sub({ providerSubscriptionId: 'admin-manual-9', providerStatus: 'manual' }));

        const result = await endAgendaPlanFromAdmin('user-1', 'acc-1', true);

        expect(result.ok && result.keepsUntil).toBeNull();
        expect(cancelAgendaProSubscription).toHaveBeenCalled();
        expect(cancelPreapproval).not.toHaveBeenCalled();
    });
});
