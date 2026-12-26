/**
 * Cliente de la API de SimpleResto (`/api/resto/v1`).
 *
 * - Todas las lecturas y commands pasan por aquí: no hay datos simulados.
 * - Cada command envía `Idempotency-Key` (estable por intento de usuario) y
 *   `X-Correlation-Id`, para que un doble clic o un reintento de red no duplique.
 * - El backend es la autoridad: el cliente nunca calcula precios ni totales.
 */

import type { BusinessInsights } from '@simple/utils';
import type { RestoFeedbackSettings, RestoLoyalty, RestoReservationSettings } from './customers-api';
import type { RestoWhatsappSettings } from './messaging-api';

export const RESTO_BUSINESS_TYPES = [
    { id: 'restaurant', label: 'Restaurante' },
    { id: 'cafe', label: 'Cafetería' },
    { id: 'food_truck', label: 'Food truck' },
    { id: 'bar', label: 'Bar' },
    { id: 'dark_kitchen', label: 'Cocina solo delivery' },
    { id: 'bakery', label: 'Panadería o pastelería' },
    { id: 'ice_cream', label: 'Heladería' },
    { id: 'fast_food', label: 'Comida rápida' },
    { id: 'other', label: 'Otro' },
] as const;

export type RestoBusinessType = (typeof RESTO_BUSINESS_TYPES)[number]['id'];

export const RESTO_COUNTRIES = [
    { code: 'CL', label: 'Chile', currency: 'CLP', timezone: 'America/Santiago' },
    { code: 'AR', label: 'Argentina', currency: 'ARS', timezone: 'America/Argentina/Buenos_Aires' },
    { code: 'PE', label: 'Perú', currency: 'PEN', timezone: 'America/Lima' },
    { code: 'CO', label: 'Colombia', currency: 'COP', timezone: 'America/Bogota' },
    { code: 'MX', label: 'México', currency: 'MXN', timezone: 'America/Mexico_City' },
    { code: 'UY', label: 'Uruguay', currency: 'UYU', timezone: 'America/Montevideo' },
    { code: 'US', label: 'Estados Unidos', currency: 'USD', timezone: 'America/New_York' },
] as const;

export type RestoCountryCode = (typeof RESTO_COUNTRIES)[number]['code'];

export type RestoCapability = 'hasTables' | 'hasDelivery' | 'hasInventory' | 'hasKitchen';
import { markOffline } from './connectivity';

export type RestoRole = 'owner' | 'staff';

export const RESTO_CAPABILITY_COPY: Record<RestoCapability, { label: string; description: string; available: boolean }> = {
    hasKitchen: {
        label: 'Cocina con pantalla',
        description: 'Los pedidos llegan a una pantalla de cocina para prepararlos en orden.',
        available: true,
    },
    hasTables: {
        label: 'Atención en mesa',
        description: 'Identifica cada pedido con su mesa o ubicación.',
        available: true,
    },
    hasDelivery: {
        label: 'Delivery',
        description: 'Recibe pedidos desde tu menú público y envíalos con Uber Direct.',
        available: true,
    },
    hasInventory: {
        label: 'Inventario',
        description: 'Cada venta descuenta los ingredientes de su receta.',
        available: true,
    },
};

/** Dónde recoge el repartidor. */
export type RestoDeliveryPickup = { street: string; city: string; state: string; zip: string | null; phone: string; notes: string | null };

/** `day`: 1 = lunes … 7 = domingo. Si `closes` no es posterior a `opens`, cierra al día siguiente. */
export type OpeningPeriod = { day: number; opens: string; closes: string };

export type PublicHours = {
    open: boolean;
    closesAt: string | null;
    opensAt: { day: number; time: string; daysAhead: number } | null;
    periods: OpeningPeriod[];
};

export type RestoLocation = {
    id: string;
    businessId: string;
    name: string;
    /** Dirección pública del menú: `/{slug}`. */
    slug: string;
    businessType: RestoBusinessType;
    countryCode: RestoCountryCode;
    currency: string;
    timezone: string;
    addressLine: string | null;
    phone: string | null;
    status: 'active' | 'archived';
    version: number;
    settings: {
        capabilities: Record<RestoCapability, boolean>;
        pricesIncludeTax: boolean;
        taxRateBasisPoints: number;
        /** Propina que se sugiere; 0 = no sugerir. */
        tipSuggestionPercent: number;
        publicMenu: boolean;
        deliveryPickup: RestoDeliveryPickup | null;
        openingHours: OpeningPeriod[] | null;
        pickup: RestoPickupSettings;
        /** El cliente paga desde su teléfono. */
        guestPayments: boolean;
        tableCalls: boolean;
        menuLanguages: Array<'en' | 'pt'>;
        autoSoldOut: boolean;
        aiMonthlyLimit: number;
        whatsapp: RestoWhatsappSettings;
        loyalty: RestoLoyalty;
        reservations: RestoReservationSettings;
        feedback: RestoFeedbackSettings;
    };
    flags: Record<string, boolean>;
    createdAt: string;
    updatedAt: string;
};

export type RestoPickupSettings = { enabled: boolean; prepMinutes: number; scheduling: boolean };

export type RestoContext = {
    user: { id: string; name: string | null; email: string | null };
    business: { id: string; name: string; isPersonal: boolean };
    role: RestoRole;
    permissions: string[];
    /** Alguien puede autorizar con su clave lo que esta persona no puede hacer sola. */
    approvals: boolean;
    locations: RestoLocation[];
};

/** `people`: quienes tienen clave para autorizar. */
export type RestoApprovals = { mine: boolean; people: string[] };

export type RestoApiError = {
    code: string;
    message: string;
    status: number;
    details?: Record<string, unknown> & { fieldErrors?: Record<string, string> };
};

export type RestoResult<T> = { ok: true; data: T; replayed: boolean } | { ok: false; error: RestoApiError };

const BASE = '/api/resto/v1';
/** Con mala señal, pasado este tiempo la venta se guarda y se reintenta con la misma clave. */
const SALE_TIMEOUT_MS = 12_000;

function newId(): string {
    if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

/** Genera una clave de idempotencia; reutilízala si el usuario reintenta la misma acción. */
export function createIdempotencyKey(scope: string): string {
    return `${scope}:${newId()}`.slice(0, 200);
}

/** Clave de quien administra. Va en cabecera: no queda en el registro de la acción. */
const approval = (pin?: string): Record<string, string> | undefined => (pin ? { 'X-Approval-Pin': pin } : undefined);

export async function request<T>(method: string, path: string, options: { body?: unknown; idempotencyKey?: string; headers?: Record<string, string>; timeoutMs?: number } = {}): Promise<RestoResult<T>> {
    const headers: Record<string, string> = {
        Accept: 'application/json',
        'X-Simple-App': 'simpleresto',
        'X-Correlation-Id': newId(),
        ...options.headers,
    };
    if (options.body !== undefined) headers['Content-Type'] = 'application/json';
    if (options.idempotencyKey) headers['Idempotency-Key'] = options.idempotencyKey;

    const unreachable = (): RestoResult<T> => {
        markOffline(true);
        return { ok: false, error: { code: 'network', status: 0, message: 'No pudimos conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.' } };
    };
    let response: Response;
    try {
        response = await fetch(`${BASE}${path}`, {
            method,
            headers,
            credentials: 'include',
            cache: 'no-store',
            signal: options.timeoutMs ? AbortSignal.timeout(options.timeoutMs) : undefined,
            body: options.body === undefined ? undefined : JSON.stringify(options.body),
        });
    } catch {
        return unreachable();
    }

    let payload: any;
    try {
        payload = await response.json();
    } catch {
        payload = null;
    }
    // El servidor siempre contesta JSON; si no, contestó un intermediario porque no está disponible.
    if (response.status >= 500 && !payload) return unreachable();
    // Sin internet, `sw.js` responde con la última copia y lo avisa aquí.
    markOffline(response.headers.get('X-Resto-Offline') === '1');

    if (response.ok && payload?.ok) {
        return { ok: true, data: payload.data as T, replayed: response.headers.get('Idempotent-Replayed') === 'true' };
    }
    return {
        ok: false,
        error: {
            code: payload?.error?.code ?? 'internal',
            message: payload?.error?.message
                // El límite de frecuencia de la plataforma responde `error` como texto.
                ?? (response.status === 429 ? 'Hay muchos intentos seguidos. Espera un minuto y vuelve a probar.' : 'Algo salió mal. Inténtalo de nuevo.'),
            status: response.status,
            details: payload?.error?.details,
        },
    };
}

export type CreateLocationInput = {
    copyFromLocationId?: string | null;
    name: string;
    businessType: RestoBusinessType;
    countryCode: RestoCountryCode;
    currency: string;
    timezone: string;
    addressLine?: string | null;
    phone?: string | null;
};

export type UpdateLocationSettingsInput = {
    expectedVersion: number;
    name?: string;
    businessType?: RestoBusinessType;
    timezone?: string;
    addressLine?: string | null;
    phone?: string | null;
    pricesIncludeTax?: boolean;
    taxRateBasisPoints?: number;
    tipSuggestionPercent?: number;
    slug?: string;
    publicMenu?: boolean;
    deliveryPickup?: RestoDeliveryPickup;
    openingHours?: OpeningPeriod[] | null;
    pickup?: RestoPickupSettings;
    guestPayments?: boolean;
    tableCalls?: boolean;
    menuLanguages?: Array<'en' | 'pt'>;
    autoSoldOut?: boolean;
    aiMonthlyLimit?: number;
    whatsapp?: RestoWhatsappSettings;
    loyalty?: RestoLoyalty;
    reservations?: RestoReservationSettings;
    feedback?: RestoFeedbackSettings;
};

export const restoApi = {
    context: () => request<RestoContext>('GET', '/context'),
    plan: () => request<RestoPlan>('GET', '/plan'),
    approvals: () => request<RestoApprovals>('GET', '/approvals'),
    setApprovalPin: (pin: string) => request<RestoApprovals>('PUT', '/approvals', { body: { pin } }),
    clearApprovalPin: () => request<RestoApprovals>('DELETE', '/approvals'),
    createLocation: (input: CreateLocationInput, idempotencyKey: string) =>
        request<RestoLocation>('POST', '/locations', { body: input, idempotencyKey }),
    updateLocationSettings: (locationId: string, input: UpdateLocationSettingsInput, idempotencyKey: string) =>
        request<RestoLocation>('PATCH', `/locations/${encodeURIComponent(locationId)}/settings`, { body: input, idempotencyKey }),
    setCapability: (locationId: string, input: { expectedVersion: number; capability: RestoCapability; enabled: boolean }, idempotencyKey: string) =>
        request<RestoLocation>('POST', `/locations/${encodeURIComponent(locationId)}/capabilities`, { body: input, idempotencyKey }),
};

// ── Catalog (T3) ──────────────────────────────────────────────────────────────

export type RestoMoney = { amountMinor: number; currency: string };

export type RestoTranslation = { name: string | null; description: string | null; groups: Record<string, string>; options: Record<string, string> };
export type RestoTranslations = Partial<Record<'en' | 'pt', RestoTranslation>>;

/** `days`: 1 = lunes … 7 = domingo. Si `to` no es posterior a `from`, termina al día siguiente. */
export type RestoSchedule = { days: number[]; from: string; to: string };
export type RestoStation = { id: string; name: string };
export type RestoPriceRule = {
    id: string;
    name: string;
    kind: 'percent' | 'amount' | 'price';
    value: number;
    categoryIds: string[];
    productIds: string[];
    schedule: RestoSchedule;
    active: boolean;
    /** Rige en este momento. */
    live: boolean;
};
export type SavePriceRuleInput = Omit<RestoPriceRule, 'id' | 'live'>;

export type RestoCategory = {
    id: string;
    name: string;
    position: number;
    version: number;
    translations: Partial<Record<'en' | 'pt', string>>;
    /** null = la prepara la cocina. */
    stationId: string | null;
    /** null = siempre a la vista. */
    schedule: RestoSchedule | null;
};

/** `productId`: la opción es otro producto (combo); `available` false = está agotado. */
export type RestoModifierOption = { id: string; name: string; priceDeltaMinor: number; productId?: string | null; available?: boolean };
export type RestoModifierGroup = { id: string; name: string; minSelect: number; maxSelect: number; options: RestoModifierOption[] };

export type RestoProduct = {
    id: string;
    categoryId: string | null;
    name: string;
    description: string | null;
    imageUrl: string | null;
    /** null = sin informar. */
    allergens: string[] | null;
    diets: string[];
    translations: RestoTranslations;
    modifierGroups: RestoModifierGroup[];
    status: 'draft' | 'published' | 'archived';
    position: number;
    version: number;
    price: RestoMoney | null;
    /** Precio por horario que rige ahora. */
    promo: { amountMinor: number; name: string } | null;
    /** Porciones que quedan; null = sin contar. */
    remaining: number | null;
    available: boolean;
    sellable: boolean;
};

export type RestoCatalog = { locationId: string; currency: string; stations: RestoStation[]; categories: RestoCategory[]; products: RestoProduct[] };

export type CreateProductInput = {
    name: string;
    description?: string | null;
    categoryId?: string | null;
    amountMinor: number;
    imageUrl?: string | null;
    publish?: boolean;
    allergens?: string[] | null;
    diets?: string[];
};

export type UpdateProductInput = {
    expectedVersion: number;
    name?: string;
    description?: string | null;
    categoryId?: string | null;
    imageUrl?: string | null;
    allergens?: string[] | null;
    diets?: string[];
    translations?: RestoTranslations;
};

export type SetModifiersInput = {
    expectedVersion: number;
    groups: Array<{
        id?: string;
        name: string;
        minSelect: number;
        maxSelect: number;
        options: Array<{ id?: string; name: string; priceDeltaMinor: number; productId?: string | null }>;
    }>;
};

function loc(locationId: string) {
    return `/locations/${encodeURIComponent(locationId)}`;
}

export const restoCatalogApi = {
    get: (locationId: string) => request<RestoCatalog>('GET', `${loc(locationId)}/catalog`),
    createCategory: (locationId: string, name: string, key: string) =>
        request<RestoCategory>('POST', `${loc(locationId)}/categories`, { body: { name }, idempotencyKey: key }),
    updateCategory: (locationId: string, categoryId: string, input: { expectedVersion: number; name?: string; position?: number; translations?: RestoCategory['translations']; stationId?: string | null; schedule?: RestoSchedule | null }, key: string) =>
        request<RestoCategory>('PATCH', `${loc(locationId)}/categories/${encodeURIComponent(categoryId)}`, { body: input, idempotencyKey: key }),
    archiveCategory: (locationId: string, categoryId: string, expectedVersion: number, key: string) =>
        request<{ id: string }>('POST', `${loc(locationId)}/categories/${encodeURIComponent(categoryId)}/archive`, { body: { expectedVersion }, idempotencyKey: key }),
    createProduct: (locationId: string, input: CreateProductInput, key: string) =>
        request<RestoProduct>('POST', `${loc(locationId)}/products`, { body: input, idempotencyKey: key }),
    updateProduct: (locationId: string, productId: string, input: UpdateProductInput, key: string) =>
        request<RestoProduct>('PATCH', `${loc(locationId)}/products/${encodeURIComponent(productId)}`, { body: input, idempotencyKey: key }),
    setStatus: (locationId: string, productId: string, action: 'publish' | 'unpublish' | 'archive', expectedVersion: number, key: string) =>
        request<RestoProduct>('POST', `${loc(locationId)}/products/${encodeURIComponent(productId)}/${action}`, { body: { expectedVersion }, idempotencyKey: key }),
    setOffer: (locationId: string, productId: string, amountMinor: number, key: string) =>
        request<RestoProduct>('PUT', `${loc(locationId)}/products/${encodeURIComponent(productId)}/offer`, { body: { amountMinor }, idempotencyKey: key }),
    /** `remaining`: porciones que quedan; sin él, no se cuentan. */
    setAvailability: (locationId: string, productId: string, available: boolean, key: string, remaining: number | null = null) =>
        request<RestoProduct>('PUT', `${loc(locationId)}/products/${encodeURIComponent(productId)}/availability`, { body: { available, remaining }, idempotencyKey: key }),
    saveStation: (locationId: string, id: string | null, name: string, key: string) =>
        request<RestoStation[]>(id ? 'PATCH' : 'POST', `${loc(locationId)}/stations${id ? `/${id}` : ''}`, { body: { name }, idempotencyKey: key }),
    deleteStation: (locationId: string, id: string, key: string) => request<RestoStation[]>('DELETE', `${loc(locationId)}/stations/${id}`, { idempotencyKey: key }),
    priceRules: (locationId: string) => request<RestoPriceRule[]>('GET', `${loc(locationId)}/price-rules`),
    savePriceRule: (locationId: string, id: string | null, input: SavePriceRuleInput, key: string) =>
        request<RestoPriceRule[]>(id ? 'PUT' : 'POST', `${loc(locationId)}/price-rules${id ? `/${id}` : ''}`, { body: input, idempotencyKey: key }),
    deletePriceRule: (locationId: string, id: string, key: string) => request<RestoPriceRule[]>('DELETE', `${loc(locationId)}/price-rules/${id}`, { idempotencyKey: key }),
    setModifiers: (locationId: string, productId: string, input: SetModifiersInput, key: string) =>
        request<RestoProduct>('PUT', `${loc(locationId)}/products/${encodeURIComponent(productId)}/modifiers`, { body: input, idempotencyKey: key }),
};

// ── Mesas y pedidos (Fase 3) ────────────────────────────────────────────────

export type RestoTableState = 'free' | 'ready' | 'new_order' | 'occupied' | 'to_collect' | 'paid';

export type RestoTable = {
    id: string;
    name: string;
    zone: string | null;
    capacity: number | null;
    position: number;
    /** Va en el QR: `/{slug}/mesa/{publicToken}`. */
    publicToken: string;
    version: number;
    state: RestoTableState;
    openOrders: number;
    openTotalMinor: number;
    /** Lo que falta cobrar de los pedidos abiertos. */
    unpaidTotalMinor: number;
    openSince: string | null;
    /** Lugar en el plano; `x` e `y` nulos = sin ubicar. */
    floor: { x: number | null; y: number | null; w: number; h: number; shape: 'square' | 'round' };
    /** Próxima reserva, dentro de tres horas. */
    nextReservation: { name: string; partySize: number; startsAt: string } | null;
};

export type RestoOrderStatus = 'received' | 'preparing' | 'ready' | 'served' | 'closed' | 'cancelled';

export type RestoOrderItem = {
    id: string;
    name: string;
    quantity: number;
    unitPriceMinor: number;
    lineTotalMinor: number;
    modifiers: Array<{ group: string; option: string; priceDeltaMinor: number }>;
    note: string | null;
};

/** `counter`: para comer en el local, sin mesa · `takeaway`: para llevar. */
export type RestoOrderChannel = 'table' | 'delivery' | 'counter' | 'takeaway';

export type RestoOrderSource = 'kiosk' | 'uber_eats' | 'rappi' | 'api';

export type RestoOrder = {
    id: string;
    number: number;
    channel: RestoOrderChannel;
    status: RestoOrderStatus;
    table: { id: string | null; name: string } | null;
    customerName: string | null;
    customerPhone: string | null;
    /** De dónde llegó, si no fue de la carta ni del equipo. */
    source: RestoOrderSource | null;
    /** Pedido de una app de delivery: su número allá y si alcanzamos a avisarle. */
    app: { displayId: string; state: 'new' | 'accepted' | 'ready' | 'cancelled'; acceptBy: string; error: string | null } | null;
    customerId: string | null;
    /** Hora elegida para retirar; null = lo antes posible. */
    scheduledFor: string | null;
    note: string | null;
    currency: string;
    pricesIncludeTax: boolean;
    subtotalMinor: number;
    taxMinor: number;
    deliveryFeeMinor: number;
    discountMinor: number;
    discountReason: string | null;
    /** Productos menos descuento, más despacho. */
    totalMinor: number;
    paidMinor: number;
    /** Lo que falta cobrar. */
    dueMinor: number;
    /** Quién del equipo lo tomó; null si pidió el cliente. */
    takenBy: string | null;
    itemCount: number;
    version: number;
    /** Tiempo del servicio; `held` = espera a que lo marchen. */
    course: number;
    held: boolean;
    firedAt: string | null;
    placedAt: string;
    acceptedAt: string | null;
    readyAt: string | null;
    servedAt: string | null;
    paidAt: string | null;
    closedAt: string | null;
    cancelledAt: string | null;
    cancelReason: string | null;
    delivery: RestoDelivery | null;
    /** `paidQuantity`: unidades ya pagadas al dividir por productos. */
    items: Array<RestoOrderItem & { paidQuantity: number; prep: RestoPrep }>;
};

/** Avance por estación; `main` = cocina. */
export type RestoPrep = Record<string, 'new' | 'doing' | 'done'>;

/** La mesa llama al garzón o pide la cuenta. */
export type RestoTableCall = { id: string; tableId: string; kind: 'waiter' | 'bill'; createdAt: string };

export type DiscountInput = { orderIds: string[]; kind: 'percent' | 'amount' | 'none'; value: number; reason: string };

export const OPEN_ORDER_STATUSES: readonly RestoOrderStatus[] = ['received', 'preparing', 'ready', 'served'];

export const restoOrderingApi = {
    tables: (locationId: string) => request<RestoTable[]>('GET', `${loc(locationId)}/tables`),
    arrangeTables: (locationId: string, tables: Array<{ id: string; x: number; y: number; w: number; h: number; shape: 'square' | 'round' }>, key: string) =>
        request<RestoTable[]>('PUT', `${loc(locationId)}/floor`, { body: { tables }, idempotencyKey: key }),
    createTable: (locationId: string, input: { name: string; zone?: string | null; capacity?: number | null }, key: string) =>
        request<RestoTable>('POST', `${loc(locationId)}/tables`, { body: input, idempotencyKey: key }),
    createTablesBatch: (locationId: string, input: { prefix: string; from: number; count: number; zone?: string | null; capacity?: number | null }, key: string) =>
        request<RestoTable[]>('POST', `${loc(locationId)}/tables/batch`, { body: input, idempotencyKey: key }),
    updateTable: (locationId: string, tableId: string, input: { expectedVersion: number; name?: string; zone?: string | null; capacity?: number | null }, key: string) =>
        request<RestoTable>('PATCH', `${loc(locationId)}/tables/${tableId}`, { body: input, idempotencyKey: key }),
    archiveTable: (locationId: string, tableId: string, expectedVersion: number, key: string) =>
        request<{ id: string }>('POST', `${loc(locationId)}/tables/${tableId}/archive`, { body: { expectedVersion }, idempotencyKey: key }),
    regenerateQr: (locationId: string, tableId: string, expectedVersion: number, key: string) =>
        request<RestoTable>('POST', `${loc(locationId)}/tables/${tableId}/regenerate-qr`, { body: { expectedVersion }, idempotencyKey: key }),
    /** `allowUnpaid`: liberar aunque falte cobrar (solo quien administra el local). */
    closeTable: (locationId: string, tableId: string, allowUnpaid: boolean, key: string) =>
        request<RestoTable>('POST', `${loc(locationId)}/tables/${tableId}/close`, { body: { allowUnpaid }, idempotencyKey: key }),
    /** `takenAt`: cuándo se tomó, si se envía después por falta de internet. */
    placeOrder: (locationId: string, input: PlaceStaffOrderInput, key: string, takenAt?: string) =>
        request<RestoOrder>('POST', `${loc(locationId)}/orders`, { body: input, idempotencyKey: key, timeoutMs: SALE_TIMEOUT_MS, headers: takenAt ? { 'X-Taken-At': takenAt } : undefined }),
    /** Pasa lo abierto a otra mesa; si está ocupada, une las cuentas. Devuelve la mesa de destino. */
    moveTable: (locationId: string, tableId: string, targetTableId: string, key: string) =>
        request<RestoTable>('POST', `${loc(locationId)}/tables/${tableId}/move`, { body: { targetTableId }, idempotencyKey: key }),
    discount: (locationId: string, input: DiscountInput, key: string, pin?: string) =>
        request<RestoOrder[]>('POST', `${loc(locationId)}/orders/discount`, { body: input, idempotencyKey: key, headers: approval(pin) }),
    orders: (locationId: string) => request<RestoOrder[]>('GET', `${loc(locationId)}/orders`),
    fireOrder: (locationId: string, orderId: string, key: string) => request<RestoOrder>('POST', `${loc(locationId)}/orders/${orderId}/fire`, { body: {}, idempotencyKey: key }),
    /** Avance de una estación (`null` = todas) en todo el pedido o en algunas líneas. */
    updatePrep: (locationId: string, orderId: string, input: { station: string | null; itemIds: string[] | null; step: 'start' | 'ready' | 'undo' }, key: string) =>
        request<RestoOrder>('POST', `${loc(locationId)}/orders/${orderId}/prep`, { body: input, idempotencyKey: key }),
    acceptOrder: (locationId: string, orderId: string, expectedVersion: number, key: string) =>
        request<RestoOrder>('POST', `${loc(locationId)}/orders/${orderId}/accept`, { body: { expectedVersion }, idempotencyKey: key }),
    markOrderReady: (locationId: string, orderId: string, expectedVersion: number, key: string) =>
        request<RestoOrder>('POST', `${loc(locationId)}/orders/${orderId}/ready`, { body: { expectedVersion }, idempotencyKey: key }),
    /** Corrige un "listo" por error: vuelve a preparación. */
    recallOrder: (locationId: string, orderId: string, expectedVersion: number, key: string) =>
        request<RestoOrder>('POST', `${loc(locationId)}/orders/${orderId}/recall`, { body: { expectedVersion }, idempotencyKey: key }),
    serveOrder: (locationId: string, orderId: string, expectedVersion: number, key: string) =>
        request<RestoOrder>('POST', `${loc(locationId)}/orders/${orderId}/serve`, { body: { expectedVersion }, idempotencyKey: key }),
    closeOrder: (locationId: string, orderId: string, expectedVersion: number, allowUnpaid: boolean, key: string) =>
        request<RestoOrder>('POST', `${loc(locationId)}/orders/${orderId}/close`, { body: { expectedVersion, allowUnpaid }, idempotencyKey: key }),
    cancelOrder: (locationId: string, orderId: string, expectedVersion: number, reason: string | null, key: string, pin?: string) =>
        request<RestoOrder>('POST', `${loc(locationId)}/orders/${orderId}/cancel`, { body: { expectedVersion, reason }, idempotencyKey: key, headers: approval(pin) }),
    calls: (locationId: string) => request<RestoTableCall[]>('GET', `${loc(locationId)}/calls`),
    /** Devuelve los llamados que siguen abiertos. */
    attendCalls: (locationId: string, tableId: string) => request<RestoTableCall[]>('POST', `${loc(locationId)}/tables/${tableId}/calls/attend`, { body: {} }),
    streamUrl: (locationId: string) => `${BASE}${loc(locationId)}/stream`,
};

export const restoPushApi = {
    key: () => request<{ key: string | null }>('GET', '/push/key'),
    save: (locationId: string, input: { endpoint: string; keys: { p256dh: string; auth: string } }) => request<{ enabled: boolean }>('PUT', `${loc(locationId)}/push-devices`, { body: input }),
    remove: (endpoint: string) => request<{ enabled: boolean }>('DELETE', '/push-devices', { body: { endpoint } }),
};

// ── Caja y cobros (Fase 5) ──────────────────────────────────────────────────

export type RestoPaymentMethod = 'cash' | 'card_manual' | 'mercadopago' | 'other' | 'gift_card' | 'platform' | 'customer_credit';

export type RestoShift = {
    id: string;
    status: 'open' | 'closed';
    currency: string;
    openingFloatMinor: number;
    openedAt: string;
    openedBy: string | null;
    closedAt: string | null;
    closedBy: string | null;
    closingNote: string | null;
    salesMinor: number;
    byMethod: Record<RestoPaymentMethod, number>;
    paymentCount: number;
    /** Propinas del turno, aparte de la venta. */
    tipsMinor: number;
    /** Las que están en billetes: ya cuentan en `expectedCashMinor`. */
    cashTipsMinor: number;
    tipsByPerson: Array<{ name: string | null; totalMinor: number }>;
    cashInMinor: number;
    cashOutMinor: number;
    expectedCashMinor: number;
    countedCashMinor: number | null;
    differenceMinor: number | null;
};

export type RestoPayment = {
    id: string;
    method: RestoPaymentMethod;
    status: 'pending' | 'captured' | 'refunded' | 'failed' | 'cancelled';
    /** Venta cobrada, sin la propina. */
    amountMinor: number;
    tipMinor: number;
    tipFor: string | null;
    currency: string;
    receivedMinor: number | null;
    changeMinor: number | null;
    tableName: string | null;
    orders: Array<{ id: string; number: number }>;
    createdBy: string | null;
    createdAt: string;
    capturedAt: string | null;
    refundedAt: string | null;
    refundReason: string | null;
    /** Entró dinero por algo que ya estaba pagado o anulado. */
    needsReview: boolean;
    checkoutUrl: string | null;
    /** Terminal Point a la que se envió el cobro. */
    terminalId: string | null;
    expiresAt: string | null;
    /** Boleta y, si se anuló, su nota de crédito. */
    fiscal: RestoFiscalDocument[];
};

// ── Boleta electrónica (Fase 11) ─────────────────────────────────────────────

export type RestoFiscalDocument = {
    id: string;
    kind: 'receipt' | 'credit_note';
    status: 'pending' | 'issued' | 'accepted' | 'rejected' | 'failed' | 'cancelled';
    folio: number | null;
    testMode: boolean;
    publicToken: string | null;
    totalMinor: number;
    lastError: string | null;
    /** Pudo haberse emitido: hay que mirar en OpenFactura antes de repetir. */
    needsCheck: boolean;
};

export type RestoFiscalConnection = {
    supported: boolean;
    connected: boolean;
    testMode: boolean;
    issuer: { rut: string; legalName: string; activity: string; address: string; commune: string } | null;
    autoMethods: RestoPaymentMethod[];
    connectedAt: string | null;
};

export type PublicReceipt = {
    kind: 'receipt' | 'credit_note';
    folio: number;
    issuedOn: string;
    totalMinor: number;
    netMinor: number;
    taxMinor: number;
    exemptMinor: number;
    currency: string;
    testMode: boolean;
    location: { name: string; slug: string };
};

export const restoFiscalApi = {
    connection: (locationId: string) => request<RestoFiscalConnection>('GET', `${loc(locationId)}/fiscal/connection`),
    connect: (locationId: string, input: { apiKey: string; testMode: boolean }) => request<RestoFiscalConnection>('PUT', `${loc(locationId)}/fiscal/connection`, { body: input }),
    updateSettings: (locationId: string, autoMethods: RestoPaymentMethod[]) => request<RestoFiscalConnection>('PATCH', `${loc(locationId)}/fiscal/connection`, { body: { autoMethods } }),
    disconnect: (locationId: string) => request<RestoFiscalConnection>('DELETE', `${loc(locationId)}/fiscal/connection`),
    issues: (locationId: string) => request<Array<RestoFiscalDocument & { paymentId: string; createdAt: string }>>('GET', `${loc(locationId)}/fiscal/issues`),
    issue: (locationId: string, paymentId: string) => request<RestoPayment>('POST', `${loc(locationId)}/payments/${paymentId}/receipt`, { body: {} }),
    retry: (locationId: string, documentId: string, confirmedNotIssued: boolean) => request<RestoPayment>('POST', `${loc(locationId)}/fiscal/documents/${documentId}/retry`, { body: { confirmedNotIssued } }),
    email: (locationId: string, paymentId: string, email: string) => request<{ sent: true }>('POST', `${loc(locationId)}/payments/${paymentId}/receipt/email`, { body: { email } }),
    pdfUrl: (token: string) => `/api/resto/v1/public/receipts/${encodeURIComponent(token)}/pdf`,
};

/** Sin `split` se cobra todo lo que falta. */
export type RestoSplit =
    | { kind: 'people'; parts: number }
    | { kind: 'amount'; amountMinor: number }
    | { kind: 'items'; items: Array<{ itemId: string; quantity: number }> };

export type ChargeInput = { orderIds: string[]; split: RestoSplit | null; tipMinor: number; expectedAmountMinor: number };

export type RestoCashMovement = { id: string; kind: 'in' | 'out'; amountMinor: number; reason: string; createdBy: string | null; createdAt: string };

export type RestoTill = {
    shift: RestoShift | null;
    payments: RestoPayment[];
    movements: RestoCashMovement[];
    mercadoPagoConnected: boolean;
    /** null = sin boleta electrónica conectada. */
    fiscal: { testMode: boolean } | null;
};

/** Terminal Point de la cuenta de Mercado Pago. `ready` false: cobra suelta, sin recibir cobros de la caja. */
export type PointTerminal = { id: string; label: string; ready: boolean };

export const restoTillApi = {
    till: (locationId: string) => request<RestoTill>('GET', `${loc(locationId)}/till`),
    closedShifts: (locationId: string) => request<RestoShift[]>('GET', `${loc(locationId)}/shifts`),
    openShift: (locationId: string, openingFloatMinor: number, key: string) =>
        request<RestoShift>('POST', `${loc(locationId)}/shifts/open`, { body: { openingFloatMinor }, idempotencyKey: key }),
    closeShift: (locationId: string, shiftId: string, input: { countedCashMinor: number; note: string | null }, key: string) =>
        request<RestoShift>('POST', `${loc(locationId)}/shifts/${shiftId}/close`, { body: input, idempotencyKey: key }),
    recordCashMovement: (locationId: string, input: { kind: 'in' | 'out'; amountMinor: number; reason: string }, key: string) =>
        request<RestoShift>('POST', `${loc(locationId)}/cash-movements`, { body: input, idempotencyKey: key }),
    capture: (locationId: string, input: CapturePaymentInput, key: string) =>
        request<RestoPayment>('POST', `${loc(locationId)}/payments`, { body: input, idempotencyKey: key, timeoutMs: SALE_TIMEOUT_MS }),
    paymentLink: (locationId: string, input: ChargeInput, key: string) =>
        request<RestoPayment>('POST', `${loc(locationId)}/payments/link`, { body: input, idempotencyKey: key }),
    terminals: (locationId: string) => request<PointTerminal[]>('GET', `${loc(locationId)}/point/terminals`),
    activateTerminal: (locationId: string, terminalId: string) => request<PointTerminal[]>('POST', `${loc(locationId)}/point/terminals/activate`, { body: { terminalId } }),
    chargeTerminal: (locationId: string, input: ChargeInput & { terminalId: string }, key: string) =>
        request<RestoPayment>('POST', `${loc(locationId)}/payments/terminal`, { body: input, idempotencyKey: key }),
    cancelPayment: (locationId: string, paymentId: string) => request<RestoPayment>('POST', `${loc(locationId)}/payments/${paymentId}/cancel`, { body: {} }),
    syncPayment: (locationId: string, paymentId: string) =>
        request<RestoPayment>('POST', `${loc(locationId)}/payments/${paymentId}/sync`, { body: {} }),
    refund: (locationId: string, paymentId: string, key: string, pin?: string) =>
        request<RestoPayment>('POST', `${loc(locationId)}/payments/${paymentId}/refund`, { body: { reason: null }, idempotencyKey: key, headers: approval(pin) }),
};

// ── Reportes y plan (Fase 7) ─────────────────────────────────────────────────

export type RestoSalesReport = {
    range: { from: string; to: string; timezone: string; days: number };
    currency: string;
    sales: { totalMinor: number; paymentCount: number; averageMinor: number | null; deliveryFeeMinor: number; discountMinor: number };
    tipsMinor: number;
    /** `partial`: el período sigue en curso y se compara hasta la misma hora. */
    previous: { from: string; to: string; totalMinor: number; partial: boolean };
    byMethod: Array<{ method: RestoPaymentMethod; totalMinor: number; count: number }>;
    byChannel: Array<{ channel: string; totalMinor: number; count: number }>;
    granularity: 'hour' | 'day';
    series: Array<{ key: string; totalMinor: number; count: number }>;
    topProducts: Array<{ name: string; quantity: number; totalMinor: number }>;
    preparation: { averageSeconds: number | null; orderCount: number };
    orders: { received: number; cancelled: number };
};

export const restoReportsApi = {
    /** Sin fechas, el reporte es de hoy en la zona horaria del local. */
    month: (locationId: string) => request<RestoMonth>('GET', `${loc(locationId)}/reports/month`),
    sales: (locationId: string, range?: { from: string; to: string }) =>
        request<RestoSalesReport>('GET', `${loc(locationId)}/reports/sales${range ? `?from=${range.from}&to=${range.to}` : ''}`),
};

export type RestoMonth = BusinessInsights<'sales' | 'payments' | 'average' | 'units' | 'tips', never>;

export type RestoPlan = {
    plan: { id: string; name: string; description: string; priceMonthly: number; currency: string; features: string[] };
    launch: boolean;
    subscription: { status: string; billingCycle: 'monthly' | 'annual'; startedAt: string; expiresAt: string | null } | null;
    upgrades: RestoPlan['plan'][];
};

// ── Delivery con Uber Direct (Fase 6) ───────────────────────────────────────

export type RestoDeliveryStatus = 'waiting' | 'requesting' | 'pending' | 'pickup' | 'pickup_complete' | 'dropoff' | 'delivered' | 'canceled' | 'returned';

export type RestoDelivery = {
    id: string;
    status: RestoDeliveryStatus;
    recipientName: string;
    recipientPhone: string;
    address: { street: string; unit: string | null; city: string; state: string; zip: string | null; country: string };
    notes: string | null;
    /** Lo que paga el cliente. */
    feeMinor: number;
    /** Lo que cobra Uber al local. */
    providerFeeMinor: number;
    etaMinutes: number | null;
    dropoffEta: string | null;
    trackingUrl: string | null;
    courier: { name: string | null; phone: string | null; vehicle: string | null } | null;
    test: boolean;
    lastError: string | null;
    requestedAt: string | null;
    deliveredAt: string | null;
};

export type RestoDeliveryConnection = {
    connected: boolean;
    customerId: string | null;
    testMode: boolean;
    connectedAt: string | null;
    webhookReady: boolean;
    webhookUrl: string | null;
};

export type ConnectUberDirectInput = { customerId: string; clientId: string; clientSecret: string; testMode: boolean };

export const restoDeliveryApi = {
    connection: (locationId: string) => request<RestoDeliveryConnection>('GET', `${loc(locationId)}/delivery/connection`),
    connect: (locationId: string, input: ConnectUberDirectInput) => request<RestoDeliveryConnection>('PUT', `${loc(locationId)}/delivery/connection`, { body: input }),
    setWebhookKey: (locationId: string, webhookSigningKey: string) =>
        request<RestoDeliveryConnection>('PUT', `${loc(locationId)}/delivery/connection/webhook-key`, { body: { webhookSigningKey } }),
    disconnect: (locationId: string) => request<RestoDeliveryConnection>('DELETE', `${loc(locationId)}/delivery/connection`),
    requestCourier: (locationId: string, orderId: string, input: { acceptFeeMinor?: number; allowUnpaid?: boolean }) =>
        request<RestoOrder>('POST', `${loc(locationId)}/orders/${orderId}/delivery/request`, { body: input }),
    sync: (locationId: string, orderId: string) => request<RestoOrder>('POST', `${loc(locationId)}/orders/${orderId}/delivery/sync`, { body: {} }),
    cancelCourier: (locationId: string, orderId: string) => request<RestoOrder>('POST', `${loc(locationId)}/orders/${orderId}/delivery/cancel`, { body: {} }),
};

/** Pedido visto por el cliente, sin sesión: lo identifica su token de seguimiento. */
export type PublicOrder = {
    trackingToken: string;
    number: number;
    status: RestoOrderStatus;
    channel: RestoOrderChannel;
    tableName: string | null;
    location: { name: string; slug: string };
    customerName: string | null;
    note: string | null;
    scheduledFor: string | null;
    /** La mesa puede llamar al garzón. */
    calls: boolean;
    /** Idiomas que ofrece el local, además del español. */
    languages: Array<'en' | 'pt'>;
    receipts: Array<{ token: string; folio: number; kind: 'receipt' | 'credit_note' }>;
    currency: string;
    pricesIncludeTax: boolean;
    subtotalMinor: number;
    taxMinor: number;
    deliveryFeeMinor: number;
    discountMinor: number;
    totalMinor: number;
    paidMinor: number;
    placedAt: string;
    /** null si el local no cobra con SimpleResto. El enlace puede cubrir toda la mesa. */
    payment: { status: 'unpaid' | 'paid'; checkoutUrl: string | null; checkoutAmountMinor: number | null; canPayOnline: boolean } | null;
    delivery: { status: RestoDeliveryStatus; address: string; trackingUrl: string | null; courierName: string | null; dropoffEta: string | null } | null;
    items: RestoOrderItem[];
    /** Programa de fidelidad; `earns` es lo que suma este pedido al pagarlo. */
    loyalty: { kind: 'points' | 'visits'; goal: number; rewardMinor: number; earns: number; joined: boolean } | null;
    /** null = todavía no se puede opinar. */
    feedback: { rating: number | null; googleUrl: string | null } | null;
};

/** Solo qué se pide: los precios y totales los calcula el servidor. */
export type PlaceTableOrderInput = {
    items: Array<{ productId: string; quantity: number; optionIds: string[]; note: string | null }>;
    customerName: string | null;
    note: string | null;
    couponCode?: string | null;
    /** Lo que vio sumar el cliente: si ahora vale más, se le avisa antes de tomar el pedido. */
    expectedSubtotalMinor?: number;
};

export type CapturePaymentInput = ChargeInput & { method: Exclude<RestoPaymentMethod, 'mercadopago' | 'platform'>; receivedMinor: number | null; giftCardCode?: string | null; customerId?: string | null };
export type PlaceStaffOrderInput = PlaceTableOrderInput & { channel: 'table' | 'counter' | 'takeaway'; tableId: string | null; courses?: number[] };

export type DeliveryRecipient = { name: string; phone: string; street: string; unit: string | null; city: string; notes: string | null };
export type DeliveryQuote = { quoteId: string; feeMinor: number; currency: string; etaMinutes: number | null; expiresAt: string };
export type PlaceDeliveryOrderInput = Omit<PlaceTableOrderInput, 'customerName'> & { quoteId: string };

export type PickupSlots = { prepMinutes: number; asap: boolean; slots: string[] };
export type PlacePickupOrderInput = Omit<PlaceTableOrderInput, 'customerName'> & { name: string; phone: string; scheduledFor: string | null };

export type GuestPaymentInput = { guestKey: string; split: RestoSplit | null; tipMinor: number; expectedAmountMinor?: number };
/** La cuenta de la mesa, o del pedido si no tiene mesa. `dueMinor` ya descuenta lo que otros están pagando. */
export type GuestBill = {
    tableName: string | null;
    currency: string;
    totalMinor: number;
    paidMinor: number;
    reservedMinor: number;
    dueMinor: number;
    tipSuggestionPercent: number;
    canPayOnline: boolean;
    orders: Array<{
        id: string;
        number: number;
        subtotalMinor: number;
        deliveryFeeMinor: number;
        discountMinor: number;
        totalMinor: number;
        dueMinor: number;
        items: Array<{ id: string; name: string; quantity: number; paidQuantity: number; unitPriceMinor: number; lineTotalMinor: number; modifiers: Array<{ group: string; option: string; priceDeltaMinor: number }> }>;
    }>;
};

export const restoPublicApi = {
    quoteDelivery: (slug: string, input: DeliveryRecipient) =>
        request<DeliveryQuote>('POST', `/public/menus/${encodeURIComponent(slug)}/delivery/quote`, { body: input }),
    placeDeliveryOrder: (slug: string, input: PlaceDeliveryOrderInput, key: string) =>
        request<PublicOrder>('POST', `/public/menus/${encodeURIComponent(slug)}/delivery/orders`, { body: input, idempotencyKey: key }),
    /** `checkoutUrl` null: ya estaba pagado. */
    paymentLink: (trackingToken: string, input: GuestPaymentInput) =>
        request<{ checkoutUrl: string | null; amountMinor: number; order: PublicOrder }>('POST', `/public/orders/${encodeURIComponent(trackingToken)}/payment-link`, { body: input }),
    syncPayment: (trackingToken: string) => request<PublicOrder>('POST', `/public/orders/${encodeURIComponent(trackingToken)}/payment-sync`, { body: {} }),
    bill: (trackingToken: string, guestKey: string) => request<GuestBill>('GET', `/public/orders/${encodeURIComponent(trackingToken)}/bill?guest=${encodeURIComponent(guestKey)}`),
    callFromTable: (tableToken: string, kind: 'waiter' | 'bill') => request<{ kind: string; createdAt: string }>('POST', `/public/tables/${encodeURIComponent(tableToken)}/calls`, { body: { kind } }),
    pickupSlots: (slug: string) => request<PickupSlots>('GET', `/public/menus/${encodeURIComponent(slug)}/pickup/slots`),
    placePickupOrder: (slug: string, input: PlacePickupOrderInput, key: string) =>
        request<PublicOrder>('POST', `/public/menus/${encodeURIComponent(slug)}/pickup/orders`, { body: input, idempotencyKey: key }),
    placeTableOrder: (tableToken: string, input: PlaceTableOrderInput, key: string) =>
        request<PublicOrder>('POST', `/public/tables/${encodeURIComponent(tableToken)}/orders`, { body: input, idempotencyKey: key }),
    joinLoyalty: (trackingToken: string, input: { name: string; phone: string; email: string | null; marketing: boolean; consent: boolean }) => request<PublicOrder>('POST', `/public/orders/${encodeURIComponent(trackingToken)}/loyalty`, { body: input }),
    sendFeedback: (trackingToken: string, input: { rating: number; comment: string | null }) => request<PublicOrder>('POST', `/public/orders/${encodeURIComponent(trackingToken)}/feedback`, { body: input }),
    order: (trackingToken: string) => request<PublicOrder>('GET', `/public/orders/${encodeURIComponent(trackingToken)}`),
};
