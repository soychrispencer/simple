import type { PublicMenu } from './public-menu';
import { createIdempotencyKey, request, type PlaceTableOrderInput, type PublicOrder, type RestoLocation, type RestoRole } from './resto-api';

/** Crecer (Fase 16): varios locales, turnos y asistencia, y tótems. */
export type BranchOverview = {
    locations: Array<{ id: string; name: string; currency: string; salesMinor: number; paymentCount: number; previousMinor: number; openOrders: number; waitingMinutes: number | null; tillOpen: boolean }>;
};
export type WorkShift = { id: string; userId: string; startsAt: string; endsAt: string; note: string | null };
export type TimeEntry = {
    id: string; userId: string; startedAt: string; endedAt: string | null; onBreakSince: string | null;
    breakMinutes: number; workedMinutes: number; note: string | null; edited: boolean;
};
export type TeamMember = { userId: string; name: string; role: RestoRole; active: boolean };
export type TeamWeek = {
    members: TeamMember[]; shifts: WorkShift[]; entries: TimeEntry[];
    mine: (TimeEntry & { locationId: string; locationName: string }) | null;
    canManage: boolean;
};
export type ClockAction = 'in' | 'out' | 'break_start' | 'break_end';
export type SaveShiftInput = { userId: string; startsAt: string; endsAt: string; note: string | null };
export type SaveEntryInput = { userId: string; startedAt: string; endedAt: string | null; breakMinutes: number; note: string | null };
export type RestoKiosk = { id: string; name: string; publicToken: string; terminalId: string | null; lastSeenAt: string | null };
export type PublicKiosk = { menu: PublicMenu; open: boolean; payment: { qr: boolean; card: boolean } };
export type PlaceKioskOrderInput = PlaceTableOrderInput & { channel: 'counter' | 'takeaway' };

const at = (locationId: string, path: string) => `/locations/${encodeURIComponent(locationId)}${path}`;
const key = (scope: string) => ({ idempotencyKey: createIdempotencyKey(scope) });

export const branchesApi = {
    overview: () => request<BranchOverview>('GET', '/overview'),
    archive: (locationId: string) => request<RestoLocation>('POST', at(locationId, '/archive'), { body: {}, ...key('archive') }),
    moveBusiness: (fromAccountId: string) => request<{ moved: number }>('POST', '/business/move', { body: { fromAccountId }, ...key('move') }),
};
export const teamApi = {
    week: (locationId: string, from: string) => request<TeamWeek>('GET', at(locationId, `/team?from=${from}`)),
    clock: (locationId: string, action: ClockAction) => request<TimeEntry>('POST', at(locationId, '/team/clock'), { body: { action }, ...key('clock') }),
    saveShift: (locationId: string, id: string | null, input: SaveShiftInput, idempotencyKey: string) => request<WorkShift>(id ? 'PUT' : 'POST', at(locationId, `/team/shifts${id ? `/${id}` : ''}`), { body: input, idempotencyKey }),
    deleteShift: (locationId: string, id: string) => request<{ id: string }>('DELETE', at(locationId, `/team/shifts/${id}`), key('shift')),
    copyWeek: (locationId: string, from: string, to: string) => request<{ copied: number; skipped: number }>('POST', at(locationId, '/team/copy-week'), { body: { from, to }, ...key('copy') }),
    saveEntry: (locationId: string, id: string | null, input: SaveEntryInput, idempotencyKey: string) => request<TimeEntry>(id ? 'PUT' : 'POST', at(locationId, `/team/entries${id ? `/${id}` : ''}`), { body: input, idempotencyKey }),
    deleteEntry: (locationId: string, id: string) => request<{ id: string }>('DELETE', at(locationId, `/team/entries/${id}`), key('entry')),
};
export type DeliveryApp = {
    provider: 'uber_eats' | 'rappi'; supported: boolean; connected: boolean; storeId: string | null; storeName: string | null;
    autoAccept: boolean; prepMinutes: number;
    /** Dirección que se copia en el panel de la app; null si se registra sola. */
    webhookUrl: string | null;
    /** false: la app no nos avisará si cancela un pedido. */
    cancelNotices: boolean;
    lastOrderAt: string | null; lastError: string | null;
};
export const deliveryAppsApi = {
    list: (locationId: string) => request<DeliveryApp[]>('GET', at(locationId, '/channels')),
    connect: (locationId: string, provider: DeliveryApp['provider'], input: { storeId: string; clientId: string; clientSecret: string }) => request<DeliveryApp[]>('PUT', at(locationId, `/channels/${provider}`), { body: input }),
    update: (locationId: string, provider: DeliveryApp['provider'], input: { autoAccept?: boolean; prepMinutes?: number }) => request<DeliveryApp[]>('PATCH', at(locationId, `/channels/${provider}`), { body: input }),
    disconnect: (locationId: string, provider: DeliveryApp['provider']) => request<DeliveryApp[]>('DELETE', at(locationId, `/channels/${provider}`)),
};
export type ApiScope = 'read' | 'orders' | 'catalog' | 'sales';
export type ApiKey = { id: string; name: string; prefix: string; scopes: ApiScope[]; createdAt: string; lastUsedAt: string | null };
export const apiKeysApi = {
    list: (locationId: string) => request<ApiKey[]>('GET', at(locationId, '/api-keys')),
    create: (locationId: string, input: { name: string; scopes: ApiScope[] }) => request<ApiKey & { token: string }>('POST', at(locationId, '/api-keys'), { body: input }),
    revoke: (locationId: string, id: string) => request<{ revoked: boolean }>('DELETE', at(locationId, `/api-keys/${id}`)),
};
export const kioskApi = {
    list: (locationId: string) => request<RestoKiosk[]>('GET', at(locationId, '/kiosks')),
    create: (locationId: string, name: string) => request<RestoKiosk>('POST', at(locationId, '/kiosks'), { body: { name } }),
    update: (locationId: string, id: string, input: { name?: string; terminalId?: string | null }) => request<RestoKiosk>('PATCH', at(locationId, `/kiosks/${id}`), { body: input }),
    renew: (locationId: string, id: string) => request<RestoKiosk>('POST', at(locationId, `/kiosks/${id}/renew`), { body: {} }),
    remove: (locationId: string, id: string) => request<{ deleted: boolean }>('DELETE', at(locationId, `/kiosks/${id}`)),
    open: (token: string) => request<PublicKiosk>('GET', `/public/kiosks/${encodeURIComponent(token)}`),
    payByCard: (token: string, trackingToken: string) => request<PublicOrder>('POST', `/public/kiosks/${encodeURIComponent(token)}/orders/${encodeURIComponent(trackingToken)}/card`, { body: {} }),
    order: (token: string, input: PlaceKioskOrderInput, idempotencyKey: string) => request<PublicOrder>('POST', `/public/kiosks/${encodeURIComponent(token)}/orders`, { body: input, idempotencyKey }),
};
