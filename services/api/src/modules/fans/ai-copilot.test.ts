import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetGeminiRest } from '../../lib/gemini.js';
import { generateFansCopilotSuggestion } from './ai-copilot.js';

const input = { mode: 'post_caption', creatorName: 'Luna', creatorKind: 'human_verified', topic: 'sesión en la playa' } as const;

describe('generateFansCopilotSuggestion', () => {
    beforeEach(() => { vi.stubEnv('GOOGLE_AI_API_KEY', 'k'); vi.spyOn(console, 'warn').mockImplementation(() => {}); });
    afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); resetGeminiRest(); });

    it('usa la IA compartida, sin poner la llave en la dirección', async () => {
        const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Ya está arriba' }] } }] })));
        vi.stubGlobal('fetch', fetchMock);
        await expect(generateFansCopilotSuggestion(input)).resolves.toMatchObject({ text: 'Ya está arriba', provider: 'gemini' });
        expect(String(fetchMock.mock.calls[0][0])).not.toContain('key=');
    });

    it('lo que ha gastado el fan solo llega a la nota interna', async () => {
        const fetchMock = vi.fn().mockImplementation(async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'ok' }] } }] })));
        vi.stubGlobal('fetch', fetchMock);
        for (const mode of ['post_caption', 'ppv_pitch', 'retention_dm', 'fan_summary'] as const) await generateFansCopilotSuggestion({ ...input, mode, fanName: 'Ana', fanLtvFormatted: '$25.000' });
        const prompts = fetchMock.mock.calls.map(([, init]) => String(init.body));
        expect(prompts.map((prompt) => prompt.includes('$25.000'))).toEqual([false, false, false, true]);
        expect(prompts.map((prompt) => prompt.includes('Ana'))).toEqual([false, true, true, true]);
    });

    it('si la IA falla, entrega la plantilla', async () => {
        vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => new Response('{}', { status: 404 })));
        const result = await generateFansCopilotSuggestion(input);
        expect(result.provider).toBe('local_template');
        expect(result.text).toContain('sesión en la playa');
    });
});
