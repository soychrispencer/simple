import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./persist.js', () => ({ persistPaymentOrderToDb: vi.fn() }));
vi.mock('../mercadopago/service.js', () => ({ cancelPreapproval: vi.fn() }));
vi.mock('../subscriptions/persist-db.js', () => ({
    findSubscriptionAccountIdByProviderId: vi.fn(async () => null),
    loadCurrentSubscriptionFromDb: vi.fn(async () => ({
        id: 'row-1',
        planSlug: 'pro',
        status: 'active',
        providerSubscriptionId: 'mp-pro-1',
        startedAt: new Date('2026-11-01T00:00:00Z'),
    })),
    persistUserSubscription: vi.fn(async () => ({ applied: true, subscriptionDbId: 'row-1', planSlug: 'enterprise' })),
}));

import { confirmSubscriptionFromPreapproval } from './confirm-subscription.js';
import { persistUserSubscription } from '../subscriptions/persist-db.js';

function makeDeps(cancelPreapproval = vi.fn(async () => undefined)) {
    return {
        cancelPreapproval,
        getPaidSubscriptionPlan: () => ({ id: 'enterprise', name: 'Negocios', priceMonthly: 34990, currency: 'CLP', features: [] }) as never,
        upsertActiveSubscription: (sub: Record<string, unknown>) => sub,
        makeSubscriptionId: () => 'mem-1',
        updatePaymentOrder: async (_u: string, _o: string, updater: (c: Record<string, unknown>) => Record<string, unknown>) => updater(order()),
        getPrimaryAccountIdForUser: async () => 'acc-personal',
        parseMercadoPagoPreapprovalStatus: (status: string) => status,
        cancelActiveSubscriptionForUser: vi.fn(),
    };
}

function order(metadata: Record<string, unknown> = {}) {
    return {
        id: 'order-1',
        userId: 'user-1',
        accountId: 'acc-personal',
        vertical: 'agenda',
        amount: 41638,
        currency: 'CLP',
        createdAt: Date.parse('2026-12-10T00:00:00Z'),
        metadata: { kind: 'subscription', planId: 'enterprise', billingCycle: 'monthly', ...metadata },
    };
}

describe('confirmar Negocios después de Pro', () => {
    beforeEach(() => vi.mocked(persistUserSubscription).mockClear());

    it('activa Negocios y corta el cobro de Pro en Mercado Pago', async () => {
        const deps = makeDeps();
        const result = await confirmSubscriptionFromPreapproval(deps as never, {
            userId: 'user-1',
            order: order({ upgradeFromPro: true, replacesProviderSubscriptionId: 'mp-pro-1' }),
            providerStatus: 'authorized',
            providerPreapprovalId: 'mp-negocios-1',
        });
        expect(result.ok && result.applied).toBe(true);
        expect(vi.mocked(persistUserSubscription).mock.calls[0]?.[0]).toMatchObject({ planSlug: 'enterprise', status: 'active' });
        expect(deps.cancelPreapproval).toHaveBeenCalledWith('mp-pro-1');
    });

    it('si Mercado Pago no deja cortar Pro, Negocios igual queda activo', async () => {
        const deps = makeDeps(vi.fn(async () => { throw new Error('MP caído'); }));
        const errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const result = await confirmSubscriptionFromPreapproval(deps as never, {
            userId: 'user-1',
            order: order({ replacesProviderSubscriptionId: 'mp-pro-1' }),
            providerStatus: 'authorized',
            providerPreapprovalId: 'mp-negocios-1',
        });
        expect(result.ok && result.applied).toBe(true);
        expect(errorLog).toHaveBeenCalled();
        errorLog.mockRestore();
    });

    it('un contrato normal no corta ningún otro cobro', async () => {
        const deps = makeDeps();
        await confirmSubscriptionFromPreapproval(deps as never, {
            userId: 'user-1',
            order: order(),
            providerStatus: 'authorized',
            providerPreapprovalId: 'mp-negocios-1',
        });
        expect(deps.cancelPreapproval).not.toHaveBeenCalled();
    });
});
