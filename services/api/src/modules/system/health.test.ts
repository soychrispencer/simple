import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSystemRouter } from './router.js';

const app = (checkDatabase: () => Promise<unknown>) => createSystemRouter({ serviceName: 'api', env: {}, checkDatabase });

describe('control de salud', () => {
    afterEach(() => { vi.useRealTimers(); });

    it('confirma la base sin consultarla en cada visita', async () => {
        const check = vi.fn().mockResolvedValue([]);
        const router = app(check);
        expect((await router.request('/api/health/ready')).status).toBe(200);
        expect((await router.request('/api/health/ready')).status).toBe(200);
        expect(check).toHaveBeenCalledOnce();
    });

    it('responde 503 sin detalles si la base falla, y el proceso sigue vivo', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const router = app(async () => { throw new Error('clave secreta'); });
        const response = await router.request('/api/health/ready');
        expect(response.status).toBe(503);
        expect(await response.text()).not.toContain('secreta');
        expect((await router.request('/api/health')).status).toBe(200);
    });

    it('no se queda esperando una base colgada', async () => {
        vi.useFakeTimers();
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const pending = app(() => new Promise(() => undefined)).request('/api/health/ready');
        await vi.advanceTimersByTimeAsync(3_100);
        expect((await pending).status).toBe(503);
    });
});
