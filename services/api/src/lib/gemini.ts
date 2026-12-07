const GEMINI_TEXT_MODEL = 'gemini-3.8-flash';

type GeminiGenerateContentResponse = {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
};

export async function generateGeminiText(
    prompt: string,
    apiKey: string,
    options: { responseSchema?: Record<string, unknown>; timeoutMs?: number } = {},
): Promise<string> {
    const deadline = Date.now() + (options.timeoutMs ?? 30_000);
    let response = await requestGemini(prompt, apiKey, options.responseSchema, deadline);
    // Saturación pasajera: un reintento corto si queda tiempo.
    if (RETRYABLE_STATUS.has(response.status) && deadline - Date.now() > 5_000) {
        await new Promise((resolve) => setTimeout(resolve, 1_500));
        response = await requestGemini(prompt, apiKey, options.responseSchema, deadline);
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
    prompt: string,
    apiKey: string,
    responseSchema: Record<string, unknown> | undefined,
    deadline: number,
): Promise<Response> {
    return fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_TEXT_MODEL}:generateContent`,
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
