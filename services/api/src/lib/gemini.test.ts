import { afterEach, describe, expect, it, vi } from 'vitest';
import { generateGeminiText } from './gemini.js';

const answer = (status: number) => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'listo' }] } }] }), { status });
const stub = (...statuses: number[]) => {
    const fetchMock = vi.fn();
    for (const status of statuses) fetchMock.mockResolvedValueOnce(answer(status));
    vi.stubGlobal('fetch', fetchMock);
    return () => fetchMock.mock.calls.map(([url, init]) => ({ url: String(url), body: JSON.parse(String(init.body)) }));
};

afterEach(() => vi.unstubAllGlobals());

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
});
