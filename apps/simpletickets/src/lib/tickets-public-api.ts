import type {
    CreateTicketCheckoutInput,
    TicketCheckoutQuote,
    TicketEventView,
    TicketQueueStatus,
    TicketReviewView,
    TicketSinglePublicView,
} from '@simple/types';
import { apiFetch } from '@/lib/tickets-api';

const PUBLIC = '/api/public/tickets';
const enc = encodeURIComponent;
const post = <T>(path: string, body: unknown = {}) => apiFetch<T>(`${PUBLIC}${path}`, { method: 'POST', body: JSON.stringify(body) });
export const withToken = (token?: string | null) => (token ? `?token=${enc(token)}` : '');

export type QuoteInput = Pick<CreateTicketCheckoutInput, 'items' | 'addons' | 'couponCode' | 'referralCode' | 'giftCardCode' | 'donationAmount' | 'inviteCode'> & { buyerEmail?: string };

export const quoteCheckout = (slug: string, input: QuoteInput) => post<TicketCheckoutQuote>(`/events/${enc(slug)}/quote`, input);
export const pollQueue = (slug: string, token: string | null) => post<TicketQueueStatus>(`/events/${enc(slug)}/queue`, { token });
export const askEvent = (slug: string, question: string) => post<{ ok: true; answer: string | null }>(`/events/${enc(slug)}/ask`, { question });
export const requestAccess = (slug: string, input: { ticketTypeId: string; fullName: string; email: string; message?: string; quantity?: number }) =>
    post<{ ok: true }>(`/events/${enc(slug)}/access-request`, input);

/** Mide visitas y compras iniciadas. Nunca interrumpe a la persona si falla. */
export function trackEvent(slug: string, kind: 'view' | 'checkout_start', source: string | null) {
    void post(`/events/${enc(slug)}/track`, { kind, source }).catch(() => {});
}

export type CommunityState = {
    ok: true;
    authenticated: boolean;
    favorites: TicketEventView[];
    favoriteSlugs: string[];
    following: Array<{ slug: string; displayName: string; logoUrl: string | null }>;
};
export const fetchCommunity = () => apiFetch<CommunityState>(`${PUBLIC}/me/community`, { cache: 'no-store' });
export const setFavorite = (slug: string, active: boolean) => post<{ ok: true; favorite: boolean }>(`/events/${enc(slug)}/favorite`, { active });
export const setFollow = (slug: string, active: boolean) => post<{ ok: true; following: boolean; followers: number }>(`/organizers/${enc(slug)}/follow`, { active });
export const fetchOrganizerReviews = (slug: string) => apiFetch<{ ok: true; reviews: TicketReviewView[] }>(`${PUBLIC}/organizers/${enc(slug)}/reviews`);
export const saveEmailPreference = (input: { accountId: string; email: string; signature: string; subscribed: boolean }) => post<{ ok: true; subscribed: boolean }>('/email-preferences', input);

const order = (publicId: string, path: string, token: string | null) => `/orders/${enc(publicId)}${path}${withToken(token)}`;
export const requestRefund = (publicId: string, token: string | null, input: { reason: string; ticketCodes?: string[] }) => post<{ ok: true }>(order(publicId, '/refund-request', token), input);
export const sendReview = (publicId: string, token: string | null, input: { rating: number; comment?: string }) => post<{ ok: true }>(order(publicId, '/review', token), input);
export const listForResale = (publicId: string, token: string | null, code: string, price?: number) =>
    post<{ ok: true; id: string; price: number }>(order(publicId, `/tickets/${enc(code)}/resale`, token), { price });
export const cancelResale = (publicId: string, token: string | null, listingId: string) =>
    apiFetch<{ ok: true }>(`${PUBLIC}${order(publicId, `/resale/${enc(listingId)}`, token)}`, { method: 'DELETE' });

export const fetchSingleTicket = (code: string, token: string | null) =>
    apiFetch<{ ok: true } & TicketSinglePublicView>(`${PUBLIC}/tickets/${enc(code)}${withToken(token)}`, { cache: 'no-store' });
export const transferSingleTicket = (code: string, token: string | null, input: { toName: string; toEmail: string }) =>
    post<{ ok: true }>(`/tickets/${enc(code)}/transfer${withToken(token)}`, input);
