import { logger } from '@simple/logger';
const GEMINI_TEXT_MODEL = 'gemini-3.8-flash';
/** Respaldo más liviano para cuando el principal está saturado (503) o no responde a tiempo. */
const GEMINI_FALLBACK_MODEL = 'gemini-flash-lite-latest';

type GeminiGenerateContentResponse = {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
};

/** Llave de Gemini para toda la API; vacía si no está configurada. */
export function geminiApiKey(): string {
    return (process.env.GOOGLE_AI_API_KEY || process.env.GEMINI_API_KEY || '').trim();
}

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
    /** null = no contestó a tiempo o se cortó la conexión. */
    const attempt = async (model: string, until: number, thinkingLevel?: 'low'): Promise<Response | null> => {
        let failure = '';
        const response = await requestGemini(model, prompt, apiKey, options.responseSchema, until, thinkingLevel, options.image).catch((error: unknown) => {
            failure = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError') ? 'sin respuesta a tiempo' : 'sin conexión';
            return null;
        });
        logger.info(`[gemini] ${model} ${response?.status ?? failure} en ${Date.now() - started} ms`);
        return response;
    };
    let response: Response | null = null;
    if (started >= primaryRestsUntil) {
        response = await attempt(GEMINI_TEXT_MODEL, primaryDeadline, 'low');
        if (!response || RETRYABLE_STATUS.has(response.status)) primaryRestsUntil = Date.now() + PRIMARY_REST_MS;
    }
    // 400: si el modelo dejara de aceptar el nivel de razonamiento, la IA sigue funcionando con el respaldo.
    if (!response || response.status === 400 || RETRYABLE_STATUS.has(response.status)) {
        response = await attempt(GEMINI_FALLBACK_MODEL, deadline);
        // Las saturaciones y los cortes suelen durar un instante: un segundo intento, si queda tiempo.
        if ((!response || RETRYABLE_STATUS.has(response.status)) && deadline - Date.now() > 5_000) {
            await new Promise((resolve) => setTimeout(resolve, RETRY_PAUSE_MS));
            response = await attempt(GEMINI_FALLBACK_MODEL, deadline);
        }
    }

    if (!response) throw new Error('Gemini did not respond.');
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
