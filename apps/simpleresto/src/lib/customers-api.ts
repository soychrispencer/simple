import { request, type RestoOrder, type RestoResult } from './resto-api';

/** Clientes, cupones, tarjetas de regalo, reservas y opiniones (Fase 13). */
export type RestoLoyalty = { enabled: boolean; kind: 'points' | 'visits'; earnMinor: number; goal: number; rewardMinor: number };
export type RestoReservationSettings = { enabled: boolean; autoConfirm: boolean; maxCovers: number; maxParty: number; durationMinutes: number; noticeMinutes: number; daysAhead: number; waitlist: boolean };
export type RestoFeedbackSettings = { enabled: boolean; googleUrl: string | null };

export type RestoCustomer = {
    id: string;
    name: string;
    phone: string;
    email: string | null;
    notes: string | null;
    points: number;
    marketing: boolean;
    since: string;
    orders: number;
    spentMinor: number;
    lastOrderAt: string | null;
};
export type ReservationStatus = 'pending' | 'confirmed' | 'seated' | 'completed' | 'cancelled' | 'no_show';
export type RestoCustomerDetail = RestoCustomer & {
    favorites: Array<{ name: string; quantity: number }>;
    recentOrders: Array<{ id: string; number: number; channel: string; status: string; totalMinor: number; placedAt: string }>;
    entries: Array<{ id: string; kind: 'earn' | 'redeem' | 'adjust'; points: number; reason: string | null; orderNumber: number | null; createdAt: string }>;
    reservations: Array<{ id: string; status: ReservationStatus; partySize: number; startsAt: string }>;
    noShows: number;
};
export type CustomerSort = 'recent' | 'spent' | 'visits';
export type CustomerInput = { name: string; phone: string; email: string | null; notes: string | null; marketing: boolean };

export type RestoCoupon = {
    id: string;
    code: string;
    kind: 'percent' | 'amount';
    value: number;
    minSubtotalMinor: number;
    startsOn: string | null;
    endsOn: string | null;
    maxUses: number | null;
    usedCount: number;
    active: boolean;
    discountedMinor: number;
};
export type CouponInput = Pick<RestoCoupon, 'code' | 'kind' | 'value' | 'minSubtotalMinor' | 'startsOn' | 'endsOn' | 'maxUses'>;

export type RestoGiftCard = {
    id: string;
    code: string;
    initialMinor: number;
    balanceMinor: number;
    currency: string;
    saleMethod: 'cash' | 'card_manual' | 'other';
    recipientName: string | null;
    message: string | null;
    status: 'active' | 'void';
    createdBy: string | null;
    createdAt: string;
};

export type RestoReservation = {
    id: string;
    kind: 'booking' | 'waitlist';
    status: ReservationStatus;
    source: 'guest' | 'staff' | 'whatsapp';
    publicToken: string;
    name: string;
    phone: string;
    email: string | null;
    partySize: number;
    startsAt: string;
    endsAt: string;
    note: string | null;
    table: { id: string; name: string } | null;
    customerId: string | null;
    notifiedAt: string | null;
    createdAt: string;
};
export type ReservationInput = { kind: 'booking' | 'waitlist'; name: string; phone: string; partySize: number; startsAt: string | null; tableId: string | null; note: string | null };

export type RestoFeedbackList = {
    average: number | null;
    count: number;
    distribution: number[];
    pending: number;
    items: Array<{ orderId: string; orderNumber: number; rating: number; comment: string | null; customerId: string | null; customerName: string | null; tableName: string | null; createdAt: string; reviewed: boolean }>;
};

export type CampaignSegment = 'all' | 'frequent' | 'inactive' | 'once';
export type RestoCampaign = {
    id: string; segment: CampaignSegment; subject: string; body: string; couponCode: string | null;
    status: 'scheduled' | 'sending' | 'sent' | 'cancelled'; sendAt: string; by: string | null;
    recipients: number; sent: number; failed: number; unsubscribed: number; returned: number; returnedMinor: number;
};
export type CampaignBoard = { items: RestoCampaign[]; audiences: { segments: Record<CampaignSegment, number>; withoutEmail: number; resting: number; remaining: number } };
export type CampaignContent = { subject: string; body: string; couponId: string | null };

const base = (locationId: string) => `/locations/${encodeURIComponent(locationId)}`;

export const customersApi = {
    list: (locationId: string, q: string, sort: CustomerSort = 'recent') => request<{ total: number; items: RestoCustomer[] }>('GET', `${base(locationId)}/customers?q=${encodeURIComponent(q)}&sort=${sort}`),
    get: (locationId: string, id: string) => request<RestoCustomerDetail>('GET', `${base(locationId)}/customers/${id}`),
    create: (locationId: string, input: CustomerInput) => request<RestoCustomer>('POST', `${base(locationId)}/customers`, { body: { ...input, consent: true } }),
    update: (locationId: string, id: string, input: CustomerInput) => request<RestoCustomer>('PUT', `${base(locationId)}/customers/${id}`, { body: input }),
    remove: (locationId: string, id: string) => request<{ id: string }>('DELETE', `${base(locationId)}/customers/${id}`),
    adjustPoints: (locationId: string, id: string, input: { points: number; reason: string }, key: string) => request<RestoCustomer>('POST', `${base(locationId)}/customers/${id}/points`, { body: input, idempotencyKey: key }),
    exportUrl: (locationId: string) => `/api/resto/v1${base(locationId)}/customers/export`,

    setOrderCustomer: (locationId: string, orderId: string, customerId: string | null) => request<RestoOrder>('PUT', `${base(locationId)}/orders/${orderId}/customer`, { body: { customerId } }),
    redeemReward: (locationId: string, orderId: string, key: string) => request<RestoOrder>('POST', `${base(locationId)}/orders/${orderId}/reward`, { body: {}, idempotencyKey: key }),
    applyCoupon: (locationId: string, orderId: string, code: string, key: string) => request<RestoOrder>('POST', `${base(locationId)}/orders/${orderId}/coupon`, { body: { code }, idempotencyKey: key }),

    coupons: (locationId: string) => request<RestoCoupon[]>('GET', `${base(locationId)}/coupons`),
    createCoupon: (locationId: string, input: CouponInput) => request<RestoCoupon>('POST', `${base(locationId)}/coupons`, { body: input }),
    toggleCoupon: (locationId: string, id: string, active: boolean) => request<{ id: string; active: boolean }>('PATCH', `${base(locationId)}/coupons/${id}`, { body: { active } }),

    campaigns: (locationId: string) => request<CampaignBoard>('GET', `${base(locationId)}/campaigns`),
    testCampaign: (locationId: string, input: CampaignContent) => request<undefined>('POST', `${base(locationId)}/campaigns/test`, { body: input }),
    createCampaign: (locationId: string, input: CampaignContent & { segment: CampaignSegment; sendAt: string | null }, key: string) => request<RestoCampaign>('POST', `${base(locationId)}/campaigns`, { body: input, idempotencyKey: key }),
    cancelCampaign: (locationId: string, id: string) => request<RestoCampaign>('POST', `${base(locationId)}/campaigns/${id}/cancel`, { body: {} }),

    giftCards: (locationId: string) => request<{ outstandingMinor: number; items: RestoGiftCard[] }>('GET', `${base(locationId)}/gift-cards`),
    issueGiftCard: (locationId: string, input: { amountMinor: number; saleMethod: RestoGiftCard['saleMethod']; recipientName: string | null; message: string | null }, key: string) =>
        request<RestoGiftCard>('POST', `${base(locationId)}/gift-cards`, { body: input, idempotencyKey: key }),
    voidGiftCard: (locationId: string, id: string) => request<RestoGiftCard>('POST', `${base(locationId)}/gift-cards/${id}/void`, { body: {} }),

    reservations: (locationId: string, date: string) => request<{ bookings: RestoReservation[]; waitlist: RestoReservation[] }>('GET', `${base(locationId)}/reservations?date=${date}`),
    createReservation: (locationId: string, input: ReservationInput, key: string) => request<RestoReservation>('POST', `${base(locationId)}/reservations`, { body: input, idempotencyKey: key }),
    updateReservation: (locationId: string, id: string, input: Partial<Pick<ReservationInput, 'name' | 'partySize' | 'tableId' | 'note'>> & { startsAt?: string }) => request<RestoReservation>('PATCH', `${base(locationId)}/reservations/${id}`, { body: input }),
    setReservationStatus: (locationId: string, id: string, status: Exclude<ReservationStatus, 'pending'>) => request<RestoReservation>('POST', `${base(locationId)}/reservations/${id}/status`, { body: { status } }),
    notifyReservation: (locationId: string, id: string) => request<RestoReservation>('POST', `${base(locationId)}/reservations/${id}/notify`, { body: {} }),

    feedback: (locationId: string) => request<RestoFeedbackList>('GET', `${base(locationId)}/feedback`),
    reviewFeedback: (locationId: string, orderId: string): Promise<RestoResult<undefined>> => request('POST', `${base(locationId)}/feedback/${orderId}/review`, { body: {} }),
};

// ── Lo que ve el cliente ─────────────────────────────────────────────────────

export type CouponRule = { code: string; kind: 'percent' | 'amount'; value: number; minSubtotalMinor: number; amountMinor: number };
export type PublicBookingInfo = {
    location: { name: string; slug: string; timezone: string; phone: string | null; addressLine: string | null; countryCode: string };
    booking: Pick<RestoReservationSettings, 'maxParty' | 'daysAhead' | 'autoConfirm' | 'durationMinutes'> | null;
    waitlist: boolean;
};
export type PublicReservation = {
    token: string;
    kind: 'booking' | 'waitlist';
    status: ReservationStatus;
    name: string;
    partySize: number;
    startsAt: string;
    note: string | null;
    ahead: number | null;
    notified: boolean;
    canCancel: boolean;
    location: { name: string; slug: string; timezone: string; phone: string | null; addressLine: string | null };
};
export type PublicSubscription = { token: string; subscribed: boolean; location: { name: string; slug: string } };
export type PublicGiftCard = { code: string; initialMinor: number; balanceMinor: number; currency: string; recipientName: string | null; message: string | null; location: { name: string; slug: string } };

const slugPath = (slug: string) => `/public/reservations/${encodeURIComponent(slug)}`;
export const guestApi = {
    checkCoupon: (slug: string, code: string, subtotalMinor: number) => request<CouponRule>('POST', `/public/menus/${encodeURIComponent(slug)}/coupons/check`, { body: { code, subtotalMinor } }),
    slots: (slug: string, date: string, party: number) => request<string[]>('GET', `${slugPath(slug)}/slots?date=${date}&party=${party}`),
    book: (slug: string, input: { name: string; phone: string; email: string | null; partySize: number; startsAt: string; note: string | null; consent: boolean; marketing: boolean }, key: string) =>
        request<PublicReservation>('POST', `${slugPath(slug)}/bookings`, { body: input, idempotencyKey: key }),
    joinWaitlist: (slug: string, input: { name: string; phone: string; partySize: number; note: string | null }, key: string) =>
        request<PublicReservation>('POST', `${slugPath(slug)}/waitlist`, { body: input, idempotencyKey: key }),
    reservation: (token: string) => request<PublicReservation>('GET', `/public/bookings/${encodeURIComponent(token)}`),
    unsubscribe: (token: string) => request<PublicSubscription>('POST', `/public/subscriptions/${encodeURIComponent(token)}/unsubscribe`, { body: {} }),
    cancelReservation: (token: string) => request<PublicReservation>('POST', `/public/bookings/${encodeURIComponent(token)}/cancel`, { body: {} }),
};
