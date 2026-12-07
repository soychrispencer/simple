const GEMINI_TEXT_MODEL = 'gemini-3.8-flash';
/** Respaldo más liviano para cuando el principal está saturado (503) o no responde a tiempo. */
const GEMINI_FALLBACK_MODEL = 'gemini-flash-lite-latest';

type GeminiGenerateContentResponse = {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
};

export async function generateGeminiText(
    prompt: string,
    apiKey: string,
    options: { responseSchema?: Record<string, unknown>; timeoutMs?: number } = {},
): Promise<string> {
    const total = options.timeoutMs ?? 30_000;
    const deadline = Date.now() + total;
    // El principal tiene dos tercios del tiempo; lo que quede es para el respaldo.
    const primaryDeadline = Date.now() + Math.round(total * 2 / 3);
    let response: Response | null = null;
    try {
        response = await requestGemini(GEMINI_TEXT_MODEL, prompt, apiKey, options.responseSchema, primaryDeadline);
    } catch (error) {
        if (!(error instanceof Error) || (error.name !== 'TimeoutError' && error.name !== 'AbortError')) throw error;
    }
    if (!response || RETRYABLE_STATUS.has(response.status)) {
        response = await requestGemini(GEMINI_FALLBACK_MODEL, prompt, apiKey, options.responseSchema, deadline);
    }

    if (!response.ok) {
        throw new Error(`Gemini request failed with status ${response.status}.`);
    }

    const result = await response.json() as GeminiGenerateContentResponse;
    const text = result.candidates?.[0]?.content?.parts?.map((part) => part.text ?? '').join('').trim() ?? '';
    if (!text) throw new Error('Gemini returned an empty response.');
    return text;
}

const RETRYABLE_STATUS = new Set([429, 500, 503]);

function requestGemini(
    model: string,
    prompt: string,
    apiKey: string,
    responseSchema: Record<string, unknown> | undefined,
    deadline: number,
): Promise<Response> {
    return fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'x-goog-api-key': apiKey,
            },
            body: JSON.stringify({
                contents: [{ parts: [{ text: prompt }] }],
                ...(responseSchema ? {
                    generationConfig: {
                        responseMimeType: 'application/json',
                        responseSchema,
                    },
                } : {}),
            }),
            signal: AbortSignal.timeout(Math.max(deadline - Date.now(), 1_000)),
        },
    );
}
