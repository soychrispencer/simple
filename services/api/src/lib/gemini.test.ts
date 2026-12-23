import { afterEach, describe, expect, it, vi } from 'vitest';
import { generateGeminiText, resetGeminiRest } from './gemini.js';

const answer = (status: number) => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'listo' }] } }] }), { status });
const stub = (...statuses: number[]) => {
    const fetchMock = vi.fn();
    for (const status of statuses) fetchMock.mockResolvedValueOnce(answer(status));
    vi.stubGlobal('fetch', fetchMock);
    return () => fetchMock.mock.calls.map(([url, init]) => ({ url: String(url), body: JSON.parse(String(init.body)) }));
};

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); resetGeminiRest(); });

describe('generateGeminiText', () => {
    it('pide al modelo principal que razone poco, para responder rápido', async () => {
        const calls = stub(200);
        await expect(generateGeminiText('hola', 'k')).resolves.toBe('listo');
        expect(calls()).toHaveLength(1);
        expect(calls()[0].body.generationConfig).toEqual({ thinkingConfig: { thinkingLevel: 'low' } });
    });

    it.each([400, 503])('usa el respaldo, sin ese ajuste, si el principal responde %i', async (status) => {
        const calls = stub(status, 200);
        await expect(generateGeminiText('hola', 'k')).resolves.toBe('listo');
        expect(calls()[1].url).toContain('flash-lite');
        expect(calls()[1].body.generationConfig).toBeUndefined();
    });

    it('si el respaldo también está saturado, lo intenta una vez más', async () => {
        const calls = stub(503, 503, 200);
        await expect(generateGeminiText('hola', 'k')).resolves.toBe('listo');
        expect(calls()).toHaveLength(3);
        stub(503, 503);
        await expect(generateGeminiText('hola', 'k')).rejects.toThrow('503');
    });

    it('un corte de conexión también se reintenta', async () => {
        const fetchMock = vi.fn().mockRejectedValueOnce(new TypeError('fetch failed')).mockRejectedValueOnce(new TypeError('fetch failed')).mockResolvedValueOnce(answer(200));
        vi.stubGlobal('fetch', fetchMock);
        await expect(generateGeminiText('hola', 'k')).resolves.toBe('listo');
        vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')));
        await expect(generateGeminiText('hola', 'k')).rejects.toThrow('did not respond');
    });

    it('con el principal saturado, va directo al respaldo por unos minutos y después vuelve', async () => {
        vi.useFakeTimers({ now: 1_800_000_000_000, toFake: ['Date'] });
        const calls = stub(503, 200, 200, 200);
        await generateGeminiText('uno', 'k');
        await generateGeminiText('dos', 'k');
        expect(calls()).toHaveLength(3);
        expect(calls()[2].url).toContain('flash-lite');
        vi.setSystemTime(Date.now() + 5 * 60_000 + 1);
        await generateGeminiText('tres', 'k');
        expect(calls()[3].url).not.toContain('flash-lite');
    });
});
