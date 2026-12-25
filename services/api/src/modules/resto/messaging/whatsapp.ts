import { createHmac, timingSafeEqual } from 'node:crypto';
import type { RestoChatButton } from '../../../db/schema/resto.js';

const GRAPH = `https://graph.facebook.com/${process.env.WHATSAPP_CLOUD_API_VERSION?.trim() || 'v27.0'}`;
const MAX_MEDIA_BYTES = 8 * 1024 * 1024;

export type WhatsappKeys = { phoneNumberId: string; accessToken: string; appSecret: string };
export type InboundMessage = { providerId: string; from: string; name: string | null; at: Date; kind: 'text' | 'audio' | 'button' | 'other'; body: string; buttonId?: string; mediaId?: string };
export type DeliveryUpdate = { providerId: string; status: 'sent' | 'delivered' | 'read' | 'failed'; error: string | null };

export class WhatsappError extends Error {
    /** `definitive`: repetirlo daría lo mismo. */
    constructor(message: string, readonly status: number, readonly code: number | null, readonly definitive: boolean) {
        super(message);
        this.name = 'WhatsappError';
    }
}

/** API de la nube de WhatsApp. Separada para probar sin llamar a Meta. */
export type WhatsappGateway = {
    getPhone: (keys: WhatsappKeys) => Promise<{ displayPhone: string; verifiedName: string | null }>;
    /** Pide que los mensajes de la cuenta lleguen a la app dueña de la llave. */
    subscribe: (keys: WhatsappKeys, wabaId: string) => Promise<void>;
    send: (keys: WhatsappKeys, to: string, message: { body: string; buttons?: RestoChatButton[] }) => Promise<string>;
    /** Marca leído y muestra "escribiendo…". */
    markRead: (keys: WhatsappKeys, providerId: string, typing: boolean) => Promise<void>;
    downloadMedia: (keys: WhatsappKeys, mediaId: string) => Promise<{ mimeType: string; data: string }>;
};

async function graph<T>(keys: WhatsappKeys, path: string, body?: unknown): Promise<T> {
    // La prueba del secreto demuestra que la llave es de la misma app: sin ella no se podrían validar los avisos.
    const proof = createHmac('sha256', keys.appSecret).update(keys.accessToken).digest('hex');
    let response: Response;
    try {
        response = await fetch(`${GRAPH}/${path}${path.includes('?') ? '&' : '?'}appsecret_proof=${proof}`, {
            method: body === undefined ? 'GET' : 'POST',
            headers: { Authorization: `Bearer ${keys.accessToken}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
            body: body === undefined ? undefined : JSON.stringify(body),
            signal: AbortSignal.timeout(15_000),
        });
    } catch (error) {
        throw new WhatsappError(error instanceof Error ? error.message : 'Sin respuesta de Meta', 0, null, false);
    }
    const payload = await response.json().catch(() => ({})) as T & { error?: { message?: string; code?: number } };
    if (!response.ok || payload.error) {
        const code = payload.error?.code ?? null;
        // 4 y 80007: límite de llamadas; 131048, 131056 y 130429: demasiados mensajes seguidos.
        const definitive = response.status >= 400 && response.status < 500 && response.status !== 429 && ![4, 80007, 130429, 131048, 131056].includes(code ?? 0);
        throw new WhatsappError(payload.error?.message ?? 'Meta respondió con un error', response.status, code, definitive);
    }
    return payload;
}

export const whatsappGateway: WhatsappGateway = {
    async getPhone(keys) {
        const phone = await graph<{ display_phone_number?: string; verified_name?: string }>(keys, `${encodeURIComponent(keys.phoneNumberId)}?fields=display_phone_number,verified_name`);
        return { displayPhone: phone.display_phone_number ?? '', verifiedName: phone.verified_name ?? null };
    },
    async subscribe(keys, wabaId) {
        await graph(keys, `${encodeURIComponent(wabaId)}/subscribed_apps`, {});
    },
    async send(keys, to, { body, buttons }) {
        const content = buttons?.length
            ? { type: 'interactive', interactive: { type: 'button', body: { text: body }, action: { buttons: buttons.map(({ id, title }) => ({ type: 'reply', reply: { id, title } })) } } }
            : { type: 'text', text: { body, preview_url: true } };
        const sent = await graph<{ messages?: Array<{ id?: string }> }>(keys, `${encodeURIComponent(keys.phoneNumberId)}/messages`, { messaging_product: 'whatsapp', recipient_type: 'individual', to: to.replace(/\D/g, ''), ...content });
        const id = sent.messages?.[0]?.id;
        if (!id) throw new WhatsappError('Meta no devolvió el identificador del mensaje', 200, null, true);
        return id;
    },
    async markRead(keys, providerId, typing) {
        await graph(keys, `${encodeURIComponent(keys.phoneNumberId)}/messages`, { messaging_product: 'whatsapp', status: 'read', message_id: providerId, ...(typing ? { typing_indicator: { type: 'text' } } : {}) });
    },
    async downloadMedia(keys, mediaId) {
        const media = await graph<{ url?: string; mime_type?: string; file_size?: number }>(keys, encodeURIComponent(mediaId));
        if (!media.url || (media.file_size ?? 0) > MAX_MEDIA_BYTES) throw new WhatsappError('El audio es demasiado largo', 413, null, true);
        const host = new URL(media.url).hostname;
        // La llave solo se entrega a Meta.
        if (!['.fbsbx.com', '.facebook.com', '.whatsapp.net', '.fbcdn.net'].some((suffix) => host.endsWith(suffix))) throw new WhatsappError('Dirección de audio inesperada', 400, null, true);
        const response = await fetch(media.url, { headers: { Authorization: `Bearer ${keys.accessToken}` }, signal: AbortSignal.timeout(20_000) });
        if (!response.ok) throw new WhatsappError('No se pudo descargar el audio', response.status, null, response.status < 500);
        const data = Buffer.from(await response.arrayBuffer());
        if (data.length > MAX_MEDIA_BYTES) throw new WhatsappError('El audio es demasiado largo', 413, null, true);
        return { mimeType: (media.mime_type ?? 'audio/ogg').split(';')[0], data: data.toString('base64') };
    },
};

export function verifyWebhookSignature(rawBody: string, header: string | undefined, appSecret: string): boolean {
    const expected = Buffer.from(`sha256=${createHmac('sha256', appSecret).update(rawBody, 'utf8').digest('hex')}`);
    const received = Buffer.from(header ?? '');
    return received.length === expected.length && timingSafeEqual(received, expected);
}

/** Lee un aviso de Meta. Ignora lo que sea de otro número. */
export function parseWebhook(payload: any, phoneNumberId: string): { messages: InboundMessage[]; updates: DeliveryUpdate[] } {
    const messages: InboundMessage[] = [];
    const updates: DeliveryUpdate[] = [];
    const list = (value: unknown): any[] => (Array.isArray(value) ? value : []);
    for (const change of list(payload?.entry).flatMap((entry) => list(entry?.changes))) {
        const value = change?.value;
        if (change?.field !== 'messages' || value?.metadata?.phone_number_id !== phoneNumberId) continue;
        for (const item of list(value.messages)) {
            if (typeof item?.id !== 'string' || typeof item?.from !== 'string' || !/^\d{6,15}$/.test(item.from)) continue;
            const contact = list(value.contacts).find((entry) => entry?.wa_id === item.from) ?? list(value.contacts)[0];
            const seconds = Number(item.timestamp);
            const base = { providerId: item.id, from: `+${item.from}`, name: typeof contact?.profile?.name === 'string' ? contact.profile.name.trim().slice(0, 80) || null : null, at: Number.isFinite(seconds) && seconds > 0 ? new Date(seconds * 1000) : new Date() };
            const reply = item.interactive?.button_reply ?? item.interactive?.list_reply;
            if (item.type === 'text' && typeof item.text?.body === 'string') messages.push({ ...base, kind: 'text', body: item.text.body.slice(0, 4096) });
            else if (item.type === 'interactive' && typeof reply?.id === 'string') messages.push({ ...base, kind: 'button', body: String(reply.title ?? ''), buttonId: reply.id });
            else if (item.type === 'audio' && typeof item.audio?.id === 'string') messages.push({ ...base, kind: 'audio', body: '', mediaId: item.audio.id });
            else if (item.type !== 'reaction') messages.push({ ...base, kind: 'other', body: typeof item[item.type]?.caption === 'string' ? item[item.type].caption.slice(0, 1000) : '' });
        }
        for (const item of list(value.statuses)) {
            if (typeof item?.id === 'string' && ['sent', 'delivered', 'read', 'failed'].includes(item.status)) {
                updates.push({ providerId: item.id, status: item.status, error: item.status === 'failed' ? String(item.errors?.[0]?.title ?? 'WhatsApp no pudo entregarlo').slice(0, 300) : null });
            }
        }
    }
    return { messages, updates };
}
