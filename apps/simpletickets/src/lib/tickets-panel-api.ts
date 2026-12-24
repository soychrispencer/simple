import type {
    CreateTicketCampaignInput,
    CreateTicketGiftCardInput,
    RefundTicketOrderInput,
    TicketAccessRequestView,
    TicketAddonInput,
    TicketAddonView,
    TicketBoxOfficeInput,
    TicketBoxOfficeResponse,
    TicketCampaignView,
    TicketCashlessSummary,
    TicketCourtesyInput,
    TicketCourtesyResponse,
    TicketEventAiDraft,
    TicketFunnelResponse,
    TicketGiftCardView,
    TicketOfflineManifest,
    TicketRefundOrderResponse,
    TicketRefundRequestView,
    TicketReviewView,
    TicketWalletView,
} from '@simple/types';
import { apiFetch } from '@/lib/tickets-api';

const BASE = '/api/tickets';
const enc = encodeURIComponent;
const get = <T>(path: string) => apiFetch<T>(`${BASE}${path}`, { cache: 'no-store' });
const send = <T>(method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body: unknown = {}) => apiFetch<T>(`${BASE}${path}`, { method, body: JSON.stringify(body) });
const inEvent = (eventId: string, path: string) => `/events/${enc(eventId)}${path}`;

export const fetchAddons = (eventId: string) => get<{ addons: TicketAddonView[] }>(inEvent(eventId, '/addons')).then((r) => r.addons);
export const saveAddon = (eventId: string, data: TicketAddonInput, addonId?: string) =>
    send<{ addon: TicketAddonView }>(addonId ? 'PUT' : 'POST', inEvent(eventId, `/addons${addonId ? `/${enc(addonId)}` : ''}`), data).then((r) => r.addon);
export const removeAddon = (eventId: string, addonId: string) => send('DELETE', inEvent(eventId, `/addons/${enc(addonId)}`));
export const redeemAddon = (eventId: string, orderAddonId: string) => send<{ ok: true }>('POST', inEvent(eventId, '/addons/redeem'), { orderAddonId });
export const addDates = (eventId: string, dates: Array<{ startsAt: string; endsAt: string }>) => send<{ created: unknown[] }>('POST', inEvent(eventId, '/dates'), { dates });

export const sellBoxOffice = (eventId: string, data: TicketBoxOfficeInput) => send<TicketBoxOfficeResponse>('POST', inEvent(eventId, '/box-office'), data);
export const sendCourtesies = (eventId: string, data: TicketCourtesyInput & { batchKey: string }) => send<TicketCourtesyResponse>('POST', inEvent(eventId, '/courtesies'), data);

export const fetchRefundRequests = () => get<{ requests: TicketRefundRequestView[] }>('/refund-requests').then((r) => r.requests);
export const resolveRefundRequest = (id: string, body: { approve: boolean; note?: string | null; asCredit?: boolean }) =>
    send<{ ok: true; amount?: number; manual?: boolean }>('POST', `/refund-requests/${enc(id)}/resolve`, body);
export const refundOrder = (publicId: string, body: RefundTicketOrderInput) => send<TicketRefundOrderResponse>('POST', `/sales/${enc(publicId)}/refund`, body).then((r) => r.order);

export const fetchCampaigns = () => get<{ campaigns: TicketCampaignView[] }>('/campaigns').then((r) => r.campaigns);
export const createCampaign = (data: CreateTicketCampaignInput) => send<{ recipients: number }>('POST', '/campaigns', data);

export const fetchGiftCards = () => get<{ giftCards: TicketGiftCardView[] }>('/gift-cards').then((r) => r.giftCards);
export const createGiftCard = (data: CreateTicketGiftCardInput) => send<{ giftCard: TicketGiftCardView }>('POST', '/gift-cards', data).then((r) => r.giftCard);
export const setGiftCardActive = (id: string, isActive: boolean) => send('PATCH', `/gift-cards/${enc(id)}`, { isActive });

export const fetchReviews = () => get<{ reviews: TicketReviewView[] }>('/reviews').then((r) => r.reviews);
export const replyReview = (id: string, reply: string) => send('POST', `/reviews/${enc(id)}/reply`, { reply });

export const fetchAccessRequests = (eventId: string) => get<{ requests: TicketAccessRequestView[] }>(inEvent(eventId, '/access-requests')).then((r) => r.requests);
export const resolveAccessRequests = (eventId: string, ids: string[], approve: boolean) => send('POST', inEvent(eventId, '/access-requests/resolve'), { ids, approve });
export const fetchFunnel = (eventId: string) => get<TicketFunnelResponse>(inEvent(eventId, '/funnel'));
export const fetchManifest = (eventId: string) => get<TicketOfflineManifest>(inEvent(eventId, '/access/manifest'));

export const fetchCashless = (eventId: string) => get<TicketCashlessSummary>(inEvent(eventId, '/cashless'));
export type WalletMovement = { kind: 'load' | 'charge' | 'refund'; amount?: number; method?: 'cash' | 'card' | null; description?: string; idempotencyKey: string };
export const moveWallet = (eventId: string, body: { qrPayload: string; source: 'camera' | 'manual'; movement?: WalletMovement }) => send<TicketWalletView>('POST', inEvent(eventId, '/cashless'), body);

export const draftEvent = (body: { prompt?: string; image?: { mimeType: string; data: string } }) => send<{ draft: TicketEventAiDraft }>('POST', '/assistant/event-draft', body).then((r) => r.draft);
