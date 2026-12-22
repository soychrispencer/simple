import { request } from './resto-api';

/** Conversaciones de WhatsApp (Fase 14). */
export type RestoWhatsappSettings = { assistant: boolean; orders: boolean; bookings: boolean; knowledge: string };
export type RestoWhatsappConnection = {
    connected: boolean;
    displayPhone: string | null;
    verifiedName: string | null;
    connectedAt: string | null;
    webhook: { url: string | null; verifyToken: string } | null;
    lastWebhookAt: string | null;
};
export type ConnectWhatsappInput = { phoneNumberId: string; wabaId: string; accessToken: string; appSecret: string };

export type ChatAuthor = 'customer' | 'assistant' | 'staff';
export type RestoChat = {
    id: string;
    phone: string;
    name: string | null;
    mode: 'assistant' | 'person';
    unread: number;
    lastMessageAt: string;
    preview: string;
    previewAuthor: ChatAuthor | null;
    replyUntil: string | null;
};
export type RestoChatMessage = {
    id: string;
    author: ChatAuthor;
    kind: 'text' | 'audio' | 'button' | 'other';
    body: string;
    buttons: string[];
    status: 'received' | 'handled' | 'queued' | 'sent' | 'delivered' | 'read' | 'failed';
    error: string | null;
    sentBy: string | null;
    createdAt: string;
};
export type RestoChatDetail = RestoChat & { draft: boolean; lastOrder: { id: string; number: number; status: string } | null; messages: RestoChatMessage[] };

const base = (locationId: string) => `/locations/${locationId}`;

export const messagingApi = {
    connection: (locationId: string) => request<RestoWhatsappConnection>('GET', `${base(locationId)}/whatsapp`),
    connect: (locationId: string, input: ConnectWhatsappInput) => request<RestoWhatsappConnection>('PUT', `${base(locationId)}/whatsapp`, { body: input }),
    disconnect: (locationId: string) => request<RestoWhatsappConnection>('DELETE', `${base(locationId)}/whatsapp`),
    chats: (locationId: string) => request<{ connected: boolean; waiting: number; items: RestoChat[] }>('GET', `${base(locationId)}/chats`),
    chat: (locationId: string, id: string) => request<RestoChatDetail>('GET', `${base(locationId)}/chats/${id}`),
    markRead: (locationId: string, id: string) => request<null>('POST', `${base(locationId)}/chats/${id}/read`, { body: {} }),
    reply: (locationId: string, id: string, body: string, key: string) => request<{ id: string }>('POST', `${base(locationId)}/chats/${id}/messages`, { body: { body }, idempotencyKey: key }),
    setMode: (locationId: string, id: string, mode: 'assistant' | 'person') => request<{ id: string }>('PUT', `${base(locationId)}/chats/${id}/mode`, { body: { mode } }),
};
