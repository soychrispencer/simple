import type {
    AssignTicketStaffInput,
    CancelTicketEventInput,
    CreateOrganizerBrandInput,
    CreateTicketBillingCheckoutInput,
    CreateTicketCheckoutInput,
    CreateTicketCouponInput,
    CreateTicketEventInput,
    CreateTicketPromoterInput,
    JoinTicketWaitlistInput,
    SaveTicketSeatMapInput,
    TicketAccessOverviewResponse,
    TicketApiKeyView,
    TicketAttendeesResponse,
    TicketAttendeeStatus,
    TicketBillingCheckoutResponse,
    TicketBillingOverviewResponse,
    TicketCheckinInput,
    TicketCheckinView,
    TicketCheckoutResponse,
    TicketCouponPreviewRequest,
    TicketCouponPreviewResponse,
    TicketCouponView,
    TicketEventCancelResponse,
    TicketEventView,
    TicketOrderPublicView,
    TicketOrderStatus,
    TicketOrganizerView,
    TicketPromoterView,
    TicketPublicEventsResponse,
    TicketReportsResponse,
    TicketSaleOrderDetail,
    TicketSalesQuery,
    TicketSalesResponse,
    TicketSeatMapView,
    TicketStaffMemberView,
    TicketWaitlistEntryView,
    TicketWebhookDeliveryView,
    TicketWebhookEndpointView,
    TransferTicketInput,
    UpdateTicketCouponInput,
    UpdateTicketEventInput,
    UpdateTicketOrganizerInput,
    UpdateTicketPromoterInput,
} from '@simple/types';

/** Error de la API con su código, para reaccionar a casos puntuales (precio cambiado, fila, etc.). */
export class TicketsApiError extends Error {
    constructor(message: string, readonly code: string | null, readonly status: number) {
        super(message);
    }
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await fetch(path, {
        credentials: 'include',
        headers: {
            ...(init?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
            ...(init?.headers ?? {}),
        },
        ...init,
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.ok) {
        const message = (data && typeof data.error === 'string' && data.error)
            || `Error de servidor (${res.status})`;
        throw new TicketsApiError(message, typeof data?.code === 'string' ? data.code : null, res.status);
    }
    return data as T;
}

// ── Public API ───────────────────────────────────────────────────────────────

export async function fetchPublicEvents(params?: { q?: string; category?: string; commune?: string; from?: string; to?: string; free?: boolean }): Promise<TicketEventView[]> {
    const sp = new URLSearchParams();
    if (params?.q?.trim()) sp.set('q', params.q.trim());
    if (params?.category && params.category !== 'all') sp.set('category', params.category);
    if (params?.commune?.trim()) sp.set('commune', params.commune.trim());
    if (params?.from) sp.set('from', params.from);
    if (params?.to) sp.set('to', params.to);
    if (params?.free) sp.set('free', 'true');
    const qs = sp.toString();
    const res = await apiFetch<TicketPublicEventsResponse>(`/api/public/tickets/events${qs ? `?${qs}` : ''}`);
    return res.events;
}

export async function fetchPublicEventBySlug(slug: string, code?: string | null): Promise<TicketEventView | null> {
    const qs = code?.trim() ? `?code=${encodeURIComponent(code.trim())}` : '';
    const res = await fetch(`/api/public/tickets/events/${encodeURIComponent(slug)}${qs}`, { cache: 'no-store' });
    if (res.status === 404) return null;
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.ok) return null;
    return data.event as TicketEventView;
}

export async function previewPublicCoupon(
    slug: string,
    payload: TicketCouponPreviewRequest,
): Promise<TicketCouponPreviewResponse> {
    return apiFetch<TicketCouponPreviewResponse>(`/api/public/tickets/events/${encodeURIComponent(slug)}/coupon-preview`, {
        method: 'POST',
        body: JSON.stringify(payload),
    });
}

export async function fetchPublicOrganizerBySlug(slug: string): Promise<{ organizer: TicketOrganizerView; events: TicketEventView[] } | null> {
    const res = await fetch(`/api/public/tickets/organizers/${encodeURIComponent(slug)}`, { cache: 'no-store' });
    if (res.status === 404) return null;
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.ok) return null;
    return { organizer: data.organizer, events: data.events };
}

export async function submitTicketCheckout(slug: string, payload: CreateTicketCheckoutInput): Promise<TicketCheckoutResponse> {
    return apiFetch<TicketCheckoutResponse>(`/api/public/tickets/events/${encodeURIComponent(slug)}/checkout`, {
        method: 'POST',
        body: JSON.stringify(payload),
    });
}

export async function fetchPublicOrder(publicId: string, token?: string | null): Promise<TicketOrderPublicView> {
    const qs = token ? `?token=${encodeURIComponent(token)}` : '';
    const res = await apiFetch<{ ok: true; order: TicketOrderPublicView }>(`/api/public/tickets/orders/${encodeURIComponent(publicId)}${qs}`, {
        cache: 'no-store',
    });
    return res.order;
}

export async function resendPublicOrderEmail(publicId: string, token?: string | null): Promise<{ deliveryStatus: string }> {
    const qs = token ? `?token=${encodeURIComponent(token)}` : '';
    return apiFetch<{ ok: true; deliveryStatus: string }>(`/api/public/tickets/orders/${encodeURIComponent(publicId)}/resend${qs}`, {
        method: 'POST',
        body: JSON.stringify({ token }),
    });
}

// ── Organizer Panel API ──────────────────────────────────────────────────────

export type OrganizerOverviewResponse = {
    ok: true;
    events: TicketEventView[];
    organizer: TicketOrganizerView;
    payment: { connected: boolean; mpUserId?: string | null };
    runtime: { blockers: string[]; readyForPaidSales: boolean };
    summary: TicketSalesResponse['summary'];
};

export async function fetchTicketsOverview(): Promise<OrganizerOverviewResponse> {
    return apiFetch<OrganizerOverviewResponse>('/api/tickets/overview', { cache: 'no-store' });
}

export async function updateTicketOrganizer(input: UpdateTicketOrganizerInput & { legalName?: string | null; taxId?: string | null }): Promise<TicketOrganizerView> {
    const res = await apiFetch<{ ok: true; organizer: TicketOrganizerView }>('/api/tickets/organizer', {
        method: 'PATCH',
        body: JSON.stringify(input),
    });
    return res.organizer;
}

export async function uploadTicketImage(file: File, purpose: 'cover' | 'logo' = 'cover'): Promise<string> {
    const form = new FormData();
    form.append('file', file);
    form.append('purpose', purpose);
    const res = await apiFetch<{ ok: true; url: string }>('/api/tickets/media/upload', {
        method: 'POST',
        body: form,
    });
    return res.url;
}

export async function fetchOrganizerEvents(): Promise<TicketEventView[]> {
    const res = await apiFetch<{ ok: true; events: TicketEventView[] }>('/api/tickets/events', { cache: 'no-store' });
    return res.events;
}

export async function fetchOrganizerEvent(eventId: string): Promise<TicketEventView> {
    const res = await apiFetch<{ ok: true; event: TicketEventView }>(`/api/tickets/events/${encodeURIComponent(eventId)}`, {
        cache: 'no-store',
    });
    return res.event;
}

export async function createOrganizerEvent(input: CreateTicketEventInput): Promise<TicketEventView> {
    const res = await apiFetch<{ ok: true; event: TicketEventView }>('/api/tickets/events', {
        method: 'POST',
        body: JSON.stringify(input),
    });
    return res.event;
}

export async function updateOrganizerEvent(
    eventId: string,
    input: UpdateTicketEventInput,
): Promise<TicketEventView> {
    const res = await apiFetch<{ ok: true; event: TicketEventView }>(`/api/tickets/events/${encodeURIComponent(eventId)}`, {
        method: 'PATCH',
        body: JSON.stringify(input),
    });
    return res.event;
}

export async function duplicateOrganizerEvent(eventId: string): Promise<TicketEventView> {
    const res = await apiFetch<{ ok: true; event: TicketEventView }>(`/api/tickets/events/${encodeURIComponent(eventId)}/duplicate`, {
        method: 'POST',
    });
    return res.event;
}

export async function cancelOrganizerEvent(
    eventId: string,
    input: CancelTicketEventInput,
): Promise<TicketEventCancelResponse> {
    return apiFetch<TicketEventCancelResponse>(`/api/tickets/events/${encodeURIComponent(eventId)}/cancel`, {
        method: 'POST',
        body: JSON.stringify(input),
    });
}

export function getSalesExportCsvUrl(query?: Pick<TicketSalesQuery, 'q' | 'status' | 'period' | 'eventId'>): string {
    const sp = new URLSearchParams();
    if (query?.q) sp.set('q', query.q);
    if (query?.status && query.status !== 'all') sp.set('status', query.status);
    if (query?.period && query.period !== 'all') sp.set('period', query.period);
    if (query?.eventId) sp.set('eventId', query.eventId);
    const qs = sp.toString();
    return `/api/tickets/sales/export${qs ? `?${qs}` : ''}`;
}

export function getAttendeesExportCsvUrl(
    eventId: string,
    params?: { q?: string; status?: TicketAttendeeStatus },
): string {
    const sp = new URLSearchParams();
    if (params?.q) sp.set('q', params.q);
    if (params?.status && params.status !== 'all') sp.set('status', params.status);
    const qs = sp.toString();
    return `/api/tickets/events/${encodeURIComponent(eventId)}/attendees/export${qs ? `?${qs}` : ''}`;
}

export async function fetchOrganizerSales(query?: TicketSalesQuery): Promise<TicketSalesResponse> {
    const sp = new URLSearchParams();
    if (query?.q) sp.set('q', query.q);
    if (query?.status && query.status !== 'all') sp.set('status', query.status);
    if (query?.period && query.period !== 'all') sp.set('period', query.period);
    if (query?.eventId) sp.set('eventId', query.eventId);
    if (query?.cursor) sp.set('cursor', query.cursor);
    if (query?.limit) sp.set('limit', String(query.limit));
    const qs = sp.toString();
    return apiFetch<TicketSalesResponse>(`/api/tickets/sales${qs ? `?${qs}` : ''}`, { cache: 'no-store' });
}

export async function fetchOrganizerSaleDetail(publicId: string): Promise<TicketSaleOrderDetail> {
    const res = await apiFetch<{ ok: true; order: TicketSaleOrderDetail }>(`/api/tickets/sales/${encodeURIComponent(publicId)}`, {
        cache: 'no-store',
    });
    return res.order;
}

export async function refundOrganizerOrder(publicId: string, reason: string): Promise<TicketSaleOrderDetail> {
    const res = await apiFetch<{ ok: true; order: TicketSaleOrderDetail }>(`/api/tickets/sales/${encodeURIComponent(publicId)}/refund`, {
        method: 'POST',
        body: JSON.stringify({ reason, confirm: true }),
    });
    return res.order;
}

export async function resendOrganizerOrder(publicId: string): Promise<{ deliveryStatus: string }> {
    return apiFetch<{ ok: true; deliveryStatus: string }>(`/api/tickets/sales/${encodeURIComponent(publicId)}/resend`, {
        method: 'POST',
    });
}

export async function fetchEventAttendees(
    eventId: string,
    params?: { q?: string; status?: TicketAttendeeStatus },
): Promise<TicketAttendeesResponse> {
    const sp = new URLSearchParams();
    if (params?.q) sp.set('q', params.q);
    if (params?.status && params.status !== 'all') sp.set('status', params.status);
    const qs = sp.toString();
    return apiFetch<TicketAttendeesResponse>(
        `/api/tickets/events/${encodeURIComponent(eventId)}/attendees${qs ? `?${qs}` : ''}`,
        { cache: 'no-store' },
    );
}

export async function voidAttendeeTicket(ticketId: string, reason: string): Promise<void> {
    await apiFetch<{ ok: true }>(`/api/tickets/tickets/${encodeURIComponent(ticketId)}/void`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
    });
}

export async function fetchAccessOverview(eventId: string): Promise<TicketAccessOverviewResponse> {
    return apiFetch<TicketAccessOverviewResponse>(`/api/tickets/events/${encodeURIComponent(eventId)}/access/overview`, {
        cache: 'no-store',
    });
}

export async function createAccessPoint(eventId: string, name: string): Promise<{ id: string; name: string }> {
    const res = await apiFetch<{ ok: true; accessPoint: { id: string; name: string } }>(
        `/api/tickets/events/${encodeURIComponent(eventId)}/access-points`,
        { method: 'POST', body: JSON.stringify({ name }) },
    );
    return res.accessPoint;
}

export async function submitTicketCheckin(eventId: string, payload: TicketCheckinInput): Promise<TicketCheckinView> {
    const res = await apiFetch<{ ok: true; checkin: TicketCheckinView }>(
        `/api/tickets/events/${encodeURIComponent(eventId)}/checkin`,
        { method: 'POST', body: JSON.stringify(payload) },
    );
    return res.checkin;
}

export async function disconnectTicketsMercadoPago(): Promise<void> {
    await apiFetch<{ ok: true }>('/api/integrations/mercadopago/disconnect', {
        method: 'POST',
        body: JSON.stringify({ vertical: 'tickets' }),
    });
}

// ── Promociones, reportes y equipo ───────────────────────────────────────────

export async function fetchOrganizerCoupons(eventId?: string | null): Promise<TicketCouponView[]> {
    const qs = eventId ? `?eventId=${encodeURIComponent(eventId)}` : '';
    const res = await apiFetch<{ ok: true; coupons: TicketCouponView[] }>(`/api/tickets/coupons${qs}`, { cache: 'no-store' });
    return res.coupons;
}

export async function createOrganizerCoupon(input: CreateTicketCouponInput): Promise<TicketCouponView> {
    const res = await apiFetch<{ ok: true; coupon: TicketCouponView }>('/api/tickets/coupons', {
        method: 'POST',
        body: JSON.stringify(input),
    });
    return res.coupon;
}

export async function updateOrganizerCoupon(
    couponId: string,
    input: UpdateTicketCouponInput,
): Promise<TicketCouponView> {
    const res = await apiFetch<{ ok: true; coupon: TicketCouponView }>(`/api/tickets/coupons/${encodeURIComponent(couponId)}`, {
        method: 'PATCH',
        body: JSON.stringify(input),
    });
    return res.coupon;
}

export async function deleteOrganizerCoupon(couponId: string): Promise<void> {
    await apiFetch<{ ok: true }>(`/api/tickets/coupons/${encodeURIComponent(couponId)}`, {
        method: 'DELETE',
    });
}

export async function fetchTicketReports(params?: { eventId?: string | null; rangeDays?: number }): Promise<TicketReportsResponse> {
    const sp = new URLSearchParams();
    if (params?.eventId) sp.set('eventId', params.eventId);
    if (params?.rangeDays) sp.set('rangeDays', String(params.rangeDays));
    const qs = sp.toString();
    return apiFetch<TicketReportsResponse>(`/api/tickets/reports${qs ? `?${qs}` : ''}`, { cache: 'no-store' });
}

export async function fetchTicketStaff(): Promise<TicketStaffMemberView[]> {
    const res = await apiFetch<{ ok: true; members: TicketStaffMemberView[] }>('/api/tickets/staff', { cache: 'no-store' });
    return res.members;
}

export async function assignTicketStaff(input: AssignTicketStaffInput): Promise<TicketStaffMemberView> {
    const res = await apiFetch<{ ok: true; member: TicketStaffMemberView }>('/api/tickets/staff', {
        method: 'POST',
        body: JSON.stringify(input),
    });
    return res.member;
}

export async function removeTicketStaff(assignmentId: string): Promise<void> {
    await apiFetch<{ ok: true }>(`/api/tickets/staff/${encodeURIComponent(assignmentId)}`, {
        method: 'DELETE',
    });
}

// ── Multi-marca, promotores y planes SaaS ────────────────────────────────────

export async function fetchOrganizerBrands(): Promise<TicketOrganizerView[]> {
    const res = await apiFetch<{ ok: true; organizers: TicketOrganizerView[] }>('/api/tickets/organizers', { cache: 'no-store' });
    return res.organizers;
}

export async function createOrganizerBrand(input: CreateOrganizerBrandInput): Promise<TicketOrganizerView> {
    const res = await apiFetch<{ ok: true; organizer: TicketOrganizerView }>('/api/tickets/organizers', {
        method: 'POST',
        body: JSON.stringify(input),
    });
    return res.organizer;
}

export async function updateOrganizerBrand(
    organizerId: string,
    input: UpdateTicketOrganizerInput & { legalName?: string | null; taxId?: string | null },
): Promise<TicketOrganizerView> {
    const res = await apiFetch<{ ok: true; organizer: TicketOrganizerView }>(`/api/tickets/organizers/${encodeURIComponent(organizerId)}`, {
        method: 'PATCH',
        body: JSON.stringify(input),
    });
    return res.organizer;
}

export async function fetchOrganizerPromoters(eventId?: string | null): Promise<TicketPromoterView[]> {
    const qs = eventId ? `?eventId=${encodeURIComponent(eventId)}` : '';
    const res = await apiFetch<{ ok: true; promoters: TicketPromoterView[] }>(`/api/tickets/promoters${qs}`, { cache: 'no-store' });
    return res.promoters;
}

export async function createOrganizerPromoter(input: CreateTicketPromoterInput): Promise<TicketPromoterView> {
    const res = await apiFetch<{ ok: true; promoter: TicketPromoterView }>('/api/tickets/promoters', {
        method: 'POST',
        body: JSON.stringify(input),
    });
    return res.promoter;
}

export async function updateOrganizerPromoter(
    promoterId: string,
    input: UpdateTicketPromoterInput,
): Promise<TicketPromoterView> {
    const res = await apiFetch<{ ok: true; promoter: TicketPromoterView }>(`/api/tickets/promoters/${encodeURIComponent(promoterId)}`, {
        method: 'PATCH',
        body: JSON.stringify(input),
    });
    return res.promoter;
}

export async function deleteOrganizerPromoter(promoterId: string): Promise<void> {
    await apiFetch<{ ok: true }>(`/api/tickets/promoters/${encodeURIComponent(promoterId)}`, {
        method: 'DELETE',
    });
}

export async function fetchTicketBillingOverview(): Promise<TicketBillingOverviewResponse> {
    return apiFetch<TicketBillingOverviewResponse>('/api/tickets/billing', { cache: 'no-store' });
}

export async function createTicketBillingCheckout(
    input: CreateTicketBillingCheckoutInput,
): Promise<TicketBillingCheckoutResponse> {
    return apiFetch<TicketBillingCheckoutResponse>('/api/tickets/billing/checkout', {
        method: 'POST',
        body: JSON.stringify(input),
    });
}

export async function verifyTicketBillingPayment(input: {
    paymentOrderId: string;
    mpPaymentId?: string | null;
}): Promise<{ ok: true; status: string; activated: boolean }> {
    return apiFetch<{ ok: true; status: string; activated: boolean }>('/api/tickets/billing/verify', {
        method: 'POST',
        body: JSON.stringify(input),
    });
}

// ── Fase 4: Mapas de asientos, lista de espera, transferencias y API/Webhooks ─

export async function joinPublicWaitlist(
    slug: string,
    payload: JoinTicketWaitlistInput,
): Promise<{ ok: true; entryId: string }> {
    return apiFetch<{ ok: true; entryId: string }>(`/api/public/tickets/events/${encodeURIComponent(slug)}/waitlist`, {
        method: 'POST',
        body: JSON.stringify(payload),
    });
}

export async function transferPublicTicket(
    publicId: string,
    ticketCode: string,
    payload: TransferTicketInput,
): Promise<{ ok: true; ticketCode: string; recipientEmail: string }> {
    const qs = payload.token ? `?token=${encodeURIComponent(payload.token)}` : '';
    return apiFetch<{ ok: true; ticketCode: string; recipientEmail: string }>(
        `/api/public/tickets/orders/${encodeURIComponent(publicId)}/tickets/${encodeURIComponent(ticketCode)}/transfer${qs}`,
        {
            method: 'POST',
            body: JSON.stringify(payload),
        },
    );
}

export async function saveOrganizerSeatMap(
    eventId: string,
    input: SaveTicketSeatMapInput,
): Promise<TicketSeatMapView> {
    const res = await apiFetch<{ ok: true; seatMap: TicketSeatMapView }>(
        `/api/tickets/events/${encodeURIComponent(eventId)}/seat-map`,
        {
            method: 'PUT',
            body: JSON.stringify(input),
        },
    );
    return res.seatMap;
}

export async function fetchEventWaitlist(eventId: string): Promise<TicketWaitlistEntryView[]> {
    const res = await apiFetch<{ ok: true; entries: TicketWaitlistEntryView[] }>(
        `/api/tickets/events/${encodeURIComponent(eventId)}/waitlist`,
        { cache: 'no-store' },
    );
    return res.entries;
}

export async function notifyEventWaitlist(eventId: string): Promise<{ ok: true; notifiedCount: number }> {
    return apiFetch<{ ok: true; notifiedCount: number }>(
        `/api/tickets/events/${encodeURIComponent(eventId)}/waitlist/notify`,
        { method: 'POST' },
    );
}

export async function fetchTicketDevelopers(): Promise<{
    ok: true;
    apiKeys: TicketApiKeyView[];
    endpoints: TicketWebhookEndpointView[];
    deliveries: TicketWebhookDeliveryView[];
}> {
    return apiFetch('/api/tickets/developers', { cache: 'no-store' });
}

export async function createDeveloperApiKey(name: string): Promise<{ ok: true; apiKey: TicketApiKeyView; plainKey: string }> {
    return apiFetch('/api/tickets/developers/api-keys', {
        method: 'POST',
        body: JSON.stringify({ name }),
    });
}

export async function revokeDeveloperApiKey(keyId: string): Promise<void> {
    await apiFetch(`/api/tickets/developers/api-keys/${encodeURIComponent(keyId)}`, { method: 'DELETE' });
}

export async function createDeveloperWebhook(input: {
    url: string;
    events: string[];
}): Promise<{ ok: true; endpoint: TicketWebhookEndpointView; signingSecret: string }> {
    return apiFetch('/api/tickets/developers/webhooks', {
        method: 'POST',
        body: JSON.stringify(input),
    });
}

export async function deleteDeveloperWebhook(endpointId: string): Promise<void> {
    await apiFetch(`/api/tickets/developers/webhooks/${encodeURIComponent(endpointId)}`, { method: 'DELETE' });
}

export async function testDeveloperWebhook(endpointId: string): Promise<{ ok: true; dispatched: number; delivered: number }> {
    return apiFetch(`/api/tickets/developers/webhooks/${encodeURIComponent(endpointId)}/test`, { method: 'POST' });
}

export type BuyerOrderSummary = {
    publicId: string;
    status: TicketOrderStatus;
    totalAmount: number;
    currency: string;
    createdAt: string;
    ticketCount: number;
    orderUrl: string;
    event: {
        title: string;
        slug: string;
        startsAt: string;
        timezone: string;
        venueName: string;
        coverImageUrl: string | null;
    };
};

export async function fetchMyTicketOrders(): Promise<{ ok: true; authenticated: boolean; orders: BuyerOrderSummary[] }> {
    return apiFetch('/api/public/tickets/my-orders');
}

export async function recoverTicketOrdersByEmail(email: string): Promise<{ ok: true; message: string }> {
    return apiFetch('/api/public/tickets/my-orders/recover', {
        method: 'POST',
        body: JSON.stringify({ email }),
    });
}

export async function confirmOrganizerBankTransfer(publicId: string): Promise<{ ok: true; alreadyPaid: boolean; publicId: string }> {
    return apiFetch(`/api/tickets/sales/${encodeURIComponent(publicId)}/confirm-transfer`, {
        method: 'POST',
    });
}
