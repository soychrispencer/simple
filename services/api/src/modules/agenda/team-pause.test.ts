import { beforeEach, describe, expect, it, vi } from 'vitest';

const queue: unknown[][] = [];
function chain(): any {
    const result = queue.shift() ?? [];
    const query: any = {
        from: () => query,
        innerJoin: () => query,
        where: () => query,
        limit: async () => result,
    };
    return query;
}
vi.mock('../../db/index.js', () => ({ db: { select: () => chain() } }));
vi.mock('../mercadopago/service.js', () => ({ updatePreapprovalRecurringAmount: vi.fn() }));
vi.mock('./admin-plan-rules.js', () => ({
    AGENDA_RENEWAL_CANCELLED_STATUS: 'renewal_cancelled',
    isLiveMercadoPagoSubscription: () => false,
    resolvePaidPeriodEnd: vi.fn(),
}));

import { isTeamAgendaPaused } from './business-upgrade.js';

const center = { isPersonal: false, ownerUserId: 'owner-1' };
const member = { accountId: 'acc-center', userId: 'member-1' };

describe('agendas del equipo en pausa', () => {
    beforeEach(() => { queue.length = 0; });

    it('la agenda de un profesional queda en pausa si el centro tuvo plan y ya no tiene Negocios', async () => {
        queue.push([center], [], [{ id: 'old-sub' }]);
        expect(await isTeamAgendaPaused(member)).toBe(true);
    });

    it('con Negocios activo no hay pausa', async () => {
        queue.push([center], [{ id: 'sub', expiresAt: null }]);
        expect(await isTeamAgendaPaused(member)).toBe(false);
    });

    it('la agenda del dueño nunca queda en pausa', async () => {
        queue.push([center]);
        expect(await isTeamAgendaPaused({ accountId: 'acc-center', userId: 'owner-1' })).toBe(false);
    });

    it('un centro antiguo que nunca tuvo plan sigue funcionando', async () => {
        queue.push([center], [], []);
        expect(await isTeamAgendaPaused(member)).toBe(false);
    });

    it('Negocios vencido cuenta como sin plan', async () => {
        queue.push([center], [{ id: 'sub', expiresAt: new Date('2020-01-01') }], [{ id: 'sub' }]);
        expect(await isTeamAgendaPaused(member)).toBe(true);
    });

    it('una cuenta personal nunca queda en pausa', async () => {
        queue.push([{ isPersonal: true, ownerUserId: 'x' }]);
        expect(await isTeamAgendaPaused(member)).toBe(false);
    });
});
