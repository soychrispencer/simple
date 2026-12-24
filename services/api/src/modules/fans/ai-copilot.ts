import { fetchExternal } from '../../lib/fetch-external.js';
import type { FansCreatorKind } from './pricing.js';

export async function generateFansCopilotSuggestion(input: {
    mode: 'post_caption' | 'ppv_pitch' | 'retention_dm' | 'fan_summary';
    creatorName: string;
    creatorKind: FansCreatorKind;
    topic?: string;
    fanName?: string;
    fanLtvFormatted?: string;
}): Promise<{ text: string; provider: 'gemini' | 'local_template'; transparencyNote: string }> {
    const apiKey = (process.env.GOOGLE_AI_API_KEY || process.env.GEMINI_API_KEY || '').trim();
    const disclosureContext = input.creatorKind === 'human_verified'
        ? 'Creador real verificado.'
        : 'Perfil IA verificado; prohibido fingir ser una persona física real o prometer encuentros presenciales.';

    if (apiKey) {
        try {
            const prompt = [
                'Eres un asistente de marketing y CRM para creadores en LATAM en español neutro/cercano.',
                disclosureContext,
                `Creador: ${input.creatorName}. Modo: ${input.mode}.`,
                input.topic ? `Tema o contenido: ${input.topic}.` : '',
                input.fanName ? `Fan: ${input.fanName} (${input.fanLtvFormatted ?? ''}).` : '',
                'Devuelve una sola propuesta breve, persuasiva, elegante y directa (máximo 350 caracteres), sin comillas ni explicaciones.',
            ].filter(Boolean).join('\n');

            const res = await fetchExternal(
                `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
                {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        contents: [{ parts: [{ text: prompt }] }],
                    }),
                },
            );
            if (res.ok) {
                const payload = (await res.json()) as {
                    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
                };
                const text = payload.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
                if (text) {
                    return {
                        text,
                        provider: 'gemini',
                        transparencyNote: 'Sugerencia generada por IA; requiere revisión o aprobación del operador.',
                    };
                }
            }
        } catch {
            // Fall back cleanly to local deterministic copy if Gemini is unreachable locally.
        }
    }

    const topic = input.topic?.trim() || 'nueva sesión exclusiva';
    if (input.mode === 'ppv_pitch') {
        return {
            text: `Acabo de guardar en la bóveda ${topic}. Lo dejé desbloqueable aquí mismo antes que suba al pack semanal — cuéntame qué te pareció apenas lo veas.`,
            provider: 'local_template',
            transparencyNote: 'Plantilla local inteligente (sin API key externa).',
        };
    }
    if (input.mode === 'retention_dm') {
        return {
            text: `Hola ${input.fanName || 'crack'}, vi que ya viste lo nuevo de ${topic}. Te dejé un beneficio especial para renovar este mes sin perder acceso a la colección completa.`,
            provider: 'local_template',
            transparencyNote: 'Plantilla local inteligente; respeta consentimiento del fan.',
        };
    }
    if (input.mode === 'fan_summary') {
        return {
            text: `Fan ${input.fanName || 'activo'} · Gasto acumulado: ${input.fanLtvFormatted ?? 'N/A'}. Recomendación: ofrecer adelanto exclusivo sobre "${topic}" evitando material ya adquirido.`,
            provider: 'local_template',
            transparencyNote: 'Resumen CRM calculado localmente.',
        };
    }
    return {
        text: `Nuevo material disponible: ${topic}. Activa tus notificaciones y revisa los planes de suscripción para acceder al contenido exclusivo, detrás de cámara y votaciones en historias.`,
        provider: 'local_template',
        transparencyNote: 'Plantilla local inteligente (sin API key externa).',
    };
}
