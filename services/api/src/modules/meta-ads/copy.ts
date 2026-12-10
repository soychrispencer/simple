import { generateGeminiText } from '../../lib/gemini.js';

/** Datos reales de lo que se promociona: la IA solo puede usar esto. */
export type MetaAdCopyInput = {
    vertical: 'agenda' | 'autos' | 'propiedades' | 'serenatas';
    name: string;
    activity: string | null;
    city: string | null;
    modality: string[];
    offer: string | null;
    price: string | null;
    description: string | null;
};

export type MetaAdCopy = { headline: string; primaryText: string };

const HEADLINE_MAX = 40;
const TEXT_MAX = 300;

function cut(value: string, max: number): string {
    const clean = value.replace(/\s+/g, ' ').trim();
    if (clean.length <= max) return clean;
    return `${clean.slice(0, max - 1).replace(/\s+\S*$/, '')}…`;
}

/** Texto base sin IA: siempre disponible y sin promesas. */
export function fallbackMetaAdCopy(input: MetaAdCopyInput): MetaAdCopy {
    const who = [input.activity, input.name].filter(Boolean).join(' · ') || input.name;
    const where = input.modality.includes('online') && !input.modality.includes('presencial')
        ? 'online'
        : input.city ? `en ${input.city}` : '';
    const offer = input.offer ? `${input.offer}${where ? ` ${where}` : ''}.` : where ? `Atención ${where}.` : '';
    const price = input.price ? ` Desde ${input.price}.` : '';
    const action = input.vertical === 'agenda' ? 'Reserva tu hora en línea en pocos pasos.' : 'Escríbenos y coordinemos.';
    return {
        headline: cut(input.vertical === 'agenda' ? `Reserva con ${input.name}` : input.name, HEADLINE_MAX),
        primaryText: cut(`${who}. ${offer}${price} ${action}`.replace(/\s+\./g, '.'), TEXT_MAX),
    };
}

/** Frases que Meta no acepta en salud/bienestar (atributos personales) o promesas que no podemos sostener. */
const FORBIDDEN = [/\b¿?(tienes|sufres|padeces|estás)\b/i, /\bgarantiz/i, /\bcura\b/i, /\b100 ?%/];

export function isSafeMetaAdCopy(copy: MetaAdCopy): boolean {
    const text = `${copy.headline} ${copy.primaryText}`;
    return !FORBIDDEN.some((pattern) => pattern.test(text));
}

export async function generateMetaAdCopy(input: MetaAdCopyInput): Promise<MetaAdCopy & { source: 'ai' | 'fallback' }> {
    const fallback = fallbackMetaAdCopy(input);
    const apiKey = process.env.GOOGLE_AI_API_KEY;
    if (!apiKey) return { ...fallback, source: 'fallback' };

    const prompt = `Eres redactor de anuncios para Instagram y Facebook en Chile.
Escribe UN anuncio breve y claro para conseguir clientes, en español chileno natural.

DATOS CONFIRMADOS (única fuente de verdad):
${JSON.stringify(input, null, 2)}

REGLAS ESTRICTAS:
- Responde solo JSON con las claves "headline" (máx. ${HEADLINE_MAX} caracteres) y "primaryText" (máx. ${TEXT_MAX} caracteres, 1 a 3 frases).
- No inventes títulos, años de experiencia, resultados, testimonios, descuentos ni precios. Usa el precio solo si viene en los datos.
- Prohibido aludir a condiciones o características personales de quien lee (nada de "¿Tienes ansiedad?", "¿Sufres de…?", "si estás…").
- Nada de promesas de resultados, "garantizado", "cura" ni superlativos.
- Sin emojis en exceso (máximo uno), sin mayúsculas sostenidas, sin hashtags.
- Termina con una invitación concreta a ${input.vertical === 'agenda' ? 'reservar una hora' : 'contactar'}.`;

    try {
        const raw = await generateGeminiText(prompt, apiKey, {
            timeoutMs: 20_000,
            responseSchema: {
                type: 'OBJECT',
                properties: { headline: { type: 'STRING' }, primaryText: { type: 'STRING' } },
                required: ['headline', 'primaryText'],
            },
        });
        const parsed = JSON.parse(raw) as Partial<MetaAdCopy>;
        const copy = {
            headline: cut(String(parsed.headline ?? ''), HEADLINE_MAX),
            primaryText: cut(String(parsed.primaryText ?? ''), TEXT_MAX),
        };
        if (!copy.headline || !copy.primaryText || !isSafeMetaAdCopy(copy)) return { ...fallback, source: 'fallback' };
        return { ...copy, source: 'ai' };
    } catch {
        return { ...fallback, source: 'fallback' };
    }
}
