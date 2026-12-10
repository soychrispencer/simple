import { describe, expect, it, vi } from 'vitest';
import { Hono } from 'hono';
import { getOperatorSubtypes } from '@simple/utils';
import { createAccountsRouter } from './router.js';

function makeDeps(findActive: () => Promise<{ id: string } | null>) {
    const personal = { id: 'acc-personal', isPersonal: true, ownerUserId: 'user-1', name: 'Personal' };
    const transaction = vi.fn();
    const deps: any = {
        authUser: async () => ({ id: 'user-1', email: 'pro@ejemplo.cl', name: 'Pro' }),
        ensurePrimaryAccountForUser: async () => personal,
        getAccountMembershipsForUser: () => [{ accountId: personal.id, role: 'owner' }],
        accountsById: new Map([[personal.id, personal]]),
        db: { transaction },
        tables: {},
        agendaBusinessPlan: {
            findActive: vi.fn(findActive),
            transfer: vi.fn(),
            requiredError: 'Necesitas el plan Negocios.',
        },
    };
    return { deps, transaction };
}

async function switchToCompany(deps: any) {
    const app = new Hono();
    app.route('/api/accounts', createAccountsRouter(deps));
    const subtype = getOperatorSubtypes('agenda', 'company')[0]?.id;
    return app.request('/api/accounts/current/workspace?vertical=agenda', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ accountKind: 'company', operatorSubtype: subtype, accountName: 'Centro Norte' }),
    });
}

describe('SimpleAgenda: centro o empresa exige plan Negocios', () => {
    it('no crea el centro si la cuenta personal no tiene Negocios activo', async () => {
        const { deps, transaction } = makeDeps(async () => null);
        const response = await switchToCompany(deps);
        const json = await response.json();
        expect(response.status).toBe(402);
        expect(json.errorCode).toBe('business_plan_required');
        expect(transaction).not.toHaveBeenCalled();
        expect(deps.agendaBusinessPlan.transfer).not.toHaveBeenCalled();
    });

    it('con Negocios activo sigue adelante y crea el centro', async () => {
        const { deps, transaction } = makeDeps(async () => ({ id: 'sub-1' }));
        transaction.mockResolvedValue(null);
        const response = await switchToCompany(deps);
        expect(response.status).toBe(409);
        expect(transaction).toHaveBeenCalled();
    });
});
