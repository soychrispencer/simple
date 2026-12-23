const GEMINI_TEXT_MODEL = 'gemini-3.8-flash';
/** Respaldo más liviano para cuando el principal está saturado (503) o no responde a tiempo. */
const GEMINI_FALLBACK_MODEL = 'gemini-flash-lite-latest';

type GeminiGenerateContentResponse = {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
};

/** Si el principal está saturado, durante este rato se pide directo al respaldo en vez de esperarlo cada vez. */
const PRIMARY_REST_MS = 5 * 60_000;
let primaryRestsUntil = 0;
const RETRY_PAUSE_MS = 1_000;

export function resetGeminiRest(): void {
    primaryRestsUntil = 0;
}

export async function generateGeminiText(
    prompt: string,
    apiKey: string,
    options: { responseSchema?: Record<string, unknown>; timeoutMs?: number; image?: { mimeType: string; data: string } } = {},
): Promise<string> {
    const total = options.timeoutMs ?? 30_000;
    const deadline = Date.now() + total;
    // El principal tiene la mitad del tiempo; lo que quede es para el respaldo.
    const started = Date.now();
    const primaryDeadline = started + Math.round(total / 2);
    let response: Response | null = null;
    if (started >= primaryRestsUntil) {
        try {
            response = await requestGemini(GEMINI_TEXT_MODEL, prompt, apiKey, options.responseSchema, primaryDeadline, 'low', options.image);
        } catch (error) {
            if (!(error instanceof Error) || (error.name !== 'TimeoutError' && error.name !== 'AbortError')) throw error;
        }
        console.info(`[gemini] ${GEMINI_TEXT_MODEL} ${response?.status ?? 'sin respuesta a tiempo'} en ${Date.now() - started} ms`);
        if (!response || RETRYABLE_STATUS.has(response.status)) primaryRestsUntil = Date.now() + PRIMARY_REST_MS;
    }
    // 400: si el modelo dejara de aceptar el nivel de razonamiento, la IA sigue funcionando con el respaldo.
    if (!response || response.status === 400 || RETRYABLE_STATUS.has(response.status)) {
        response = await requestGemini(GEMINI_FALLBACK_MODEL, prompt, apiKey, options.responseSchema, deadline, undefined, options.image);
        console.info(`[gemini] ${GEMINI_FALLBACK_MODEL} ${response.status} en ${Date.now() - started} ms`);
        // Las saturaciones suelen durar un instante: un segundo intento, si queda tiempo.
        if (RETRYABLE_STATUS.has(response.status) && deadline - Date.now() > 5_000) {
            await new Promise((resolve) => setTimeout(resolve, RETRY_PAUSE_MS));
            response = await requestGemini(GEMINI_FALLBACK_MODEL, prompt, apiKey, options.responseSchema, deadline, undefined, options.image);
            console.info(`[gemini] ${GEMINI_FALLBACK_MODEL} ${response.status} en ${Date.now() - started} ms (segundo intento)`);
        }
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
    /** Por defecto el modelo principal razona en nivel medio, que demora mucho para textos cortos. */
    thinkingLevel?: 'low',
    /** Imagen en base64 que acompaña al texto. */
    image?: { mimeType: string; data: string },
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
                contents: [{ parts: [...(image ? [{ inlineData: image }] : []), { text: prompt }] }],
                ...(responseSchema || thinkingLevel ? {
                    generationConfig: {
                        ...(responseSchema ? { responseMimeType: 'application/json', responseSchema } : {}),
                        ...(thinkingLevel ? { thinkingConfig: { thinkingLevel } } : {}),
                    },
                } : {}),
            }),
            signal: AbortSignal.timeout(Math.max(deadline - Date.now(), 1_000)),
        },
    );
}
