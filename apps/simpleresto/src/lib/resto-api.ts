/**
 * Cliente de la API de SimpleResto (`/api/resto/v1`).
 *
 * - Todas las lecturas y commands pasan por aquí: no hay datos simulados.
 * - Cada command envía `Idempotency-Key` (estable por intento de usuario) y
 *   `X-Correlation-Id`, para que un doble clic o un reintento de red no duplique.
 * - El backend es la autoridad: el cliente nunca calcula precios ni totales.
 */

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
        label: 'Delivery propio',
        description: 'Pedidos para despacho a domicilio.',
        available: true,
    },
    hasInventory: {
        label: 'Inventario',
        description: 'Descuenta insumos con cada venta. Llegará en una fase posterior.',
        available: false,
    },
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
        publicMenu: boolean;
    };
    flags: Record<string, boolean>;
    createdAt: string;
    updatedAt: string;
};

export type RestoContext = {
    user: { id: string; name: string | null; email: string | null };
    business: { id: string; name: string; isPersonal: boolean };
    role: RestoRole;
    permissions: string[];
    locations: RestoLocation[];
};

export type RestoApiError = {
    code: string;
    message: string;
    status: number;
    details?: Record<string, unknown> & { fieldErrors?: Record<string, string> };
};

export type RestoResult<T> = { ok: true; data: T; replayed: boolean } | { ok: false; error: RestoApiError };

const BASE = '/api/resto/v1';

function newId(): string {
    if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

/** Genera una clave de idempotencia; reutilízala si el usuario reintenta la misma acción. */
export function createIdempotencyKey(scope: string): string {
    return `${scope}:${newId()}`.slice(0, 200);
}

async function request<T>(method: string, path: string, options: { body?: unknown; idempotencyKey?: string } = {}): Promise<RestoResult<T>> {
    const headers: Record<string, string> = {
        Accept: 'application/json',
        'X-Simple-App': 'simpleresto',
        'X-Correlation-Id': newId(),
    };
    if (options.body !== undefined) headers['Content-Type'] = 'application/json';
    if (options.idempotencyKey) headers['Idempotency-Key'] = options.idempotencyKey;

    let response: Response;
    try {
        response = await fetch(`${BASE}${path}`, {
            method,
            headers,
            credentials: 'include',
            cache: 'no-store',
            body: options.body === undefined ? undefined : JSON.stringify(options.body),
        });
    } catch {
        return { ok: false, error: { code: 'network', status: 0, message: 'No pudimos conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.' } };
    }

    let payload: any;
    try {
        payload = await response.json();
    } catch {
        payload = null;
    }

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
    slug?: string;
    publicMenu?: boolean;
};

export const restoApi = {
    context: () => request<RestoContext>('GET', '/context'),
    createLocation: (input: CreateLocationInput, idempotencyKey: string) =>
        request<RestoLocation>('POST', '/locations', { body: input, idempotencyKey }),
    updateLocationSettings: (locationId: string, input: UpdateLocationSettingsInput, idempotencyKey: string) =>
        request<RestoLocation>('PATCH', `/locations/${encodeURIComponent(locationId)}/settings`, { body: input, idempotencyKey }),
    setCapability: (locationId: string, input: { expectedVersion: number; capability: RestoCapability; enabled: boolean }, idempotencyKey: string) =>
        request<RestoLocation>('POST', `/locations/${encodeURIComponent(locationId)}/capabilities`, { body: input, idempotencyKey }),
};

// ── Catalog (T3) ──────────────────────────────────────────────────────────────

export type RestoMoney = { amountMinor: number; currency: string };

export type RestoCategory = { id: string; name: string; position: number; version: number };

export type RestoModifierOption = { id: string; name: string; priceDeltaMinor: number };
export type RestoModifierGroup = { id: string; name: string; minSelect: number; maxSelect: number; options: RestoModifierOption[] };

export type RestoProduct = {
    id: string;
    categoryId: string | null;
    name: string;
    description: string | null;
    imageUrl: string | null;
    modifierGroups: RestoModifierGroup[];
    status: 'draft' | 'published' | 'archived';
    position: number;
    version: number;
    price: RestoMoney | null;
    available: boolean;
    sellable: boolean;
};

export type RestoCatalog = { locationId: string; currency: string; categories: RestoCategory[]; products: RestoProduct[] };

export type CreateProductInput = {
    name: string;
    description?: string | null;
    categoryId?: string | null;
    amountMinor: number;
    imageUrl?: string | null;
    publish?: boolean;
};

export type UpdateProductInput = {
    expectedVersion: number;
    name?: string;
    description?: string | null;
    categoryId?: string | null;
    imageUrl?: string | null;
};

export type SetModifiersInput = {
    expectedVersion: number;
    groups: Array<{
        id?: string;
        name: string;
        minSelect: number;
        maxSelect: number;
        options: Array<{ id?: string; name: string; priceDeltaMinor: number }>;
    }>;
};

function loc(locationId: string) {
    return `/locations/${encodeURIComponent(locationId)}`;
}

export const restoCatalogApi = {
    get: (locationId: string) => request<RestoCatalog>('GET', `${loc(locationId)}/catalog`),
    createCategory: (locationId: string, name: string, key: string) =>
        request<RestoCategory>('POST', `${loc(locationId)}/categories`, { body: { name }, idempotencyKey: key }),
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
    setAvailability: (locationId: string, productId: string, available: boolean, key: string) =>
        request<RestoProduct>('PUT', `${loc(locationId)}/products/${encodeURIComponent(productId)}/availability`, { body: { available }, idempotencyKey: key }),
    setModifiers: (locationId: string, productId: string, input: SetModifiersInput, key: string) =>
        request<RestoProduct>('PUT', `${loc(locationId)}/products/${encodeURIComponent(productId)}/modifiers`, { body: input, idempotencyKey: key }),
};

// ── Mesas y pedidos (Fase 3) ────────────────────────────────────────────────

export type RestoTableState = 'free' | 'ready' | 'new_order' | 'occupied';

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
    openSince: string | null;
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

export type RestoOrder = {
    id: string;
    number: number;
    channel: 'table';
    status: RestoOrderStatus;
    table: { id: string | null; name: string } | null;
    customerName: string | null;
    note: string | null;
    currency: string;
    pricesIncludeTax: boolean;
    subtotalMinor: number;
    taxMinor: number;
    totalMinor: number;
    itemCount: number;
    version: number;
    placedAt: string;
    acceptedAt: string | null;
    readyAt: string | null;
    servedAt: string | null;
    closedAt: string | null;
    cancelledAt: string | null;
    cancelReason: string | null;
    items: RestoOrderItem[];
};

export const OPEN_ORDER_STATUSES: readonly RestoOrderStatus[] = ['received', 'preparing', 'ready', 'served'];

export const restoOrderingApi = {
    tables: (locationId: string) => request<RestoTable[]>('GET', `${loc(locationId)}/tables`),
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
    closeTable: (locationId: string, tableId: string, key: string) =>
        request<RestoTable>('POST', `${loc(locationId)}/tables/${tableId}/close`, { body: {}, idempotencyKey: key }),
    orders: (locationId: string) => request<RestoOrder[]>('GET', `${loc(locationId)}/orders`),
    acceptOrder: (locationId: string, orderId: string, expectedVersion: number, key: string) =>
        request<RestoOrder>('POST', `${loc(locationId)}/orders/${orderId}/accept`, { body: { expectedVersion }, idempotencyKey: key }),
    markOrderReady: (locationId: string, orderId: string, expectedVersion: number, key: string) =>
        request<RestoOrder>('POST', `${loc(locationId)}/orders/${orderId}/ready`, { body: { expectedVersion }, idempotencyKey: key }),
    /** Corrige un "listo" por error: vuelve a preparación. */
    recallOrder: (locationId: string, orderId: string, expectedVersion: number, key: string) =>
        request<RestoOrder>('POST', `${loc(locationId)}/orders/${orderId}/recall`, { body: { expectedVersion }, idempotencyKey: key }),
    serveOrder: (locationId: string, orderId: string, expectedVersion: number, key: string) =>
        request<RestoOrder>('POST', `${loc(locationId)}/orders/${orderId}/serve`, { body: { expectedVersion }, idempotencyKey: key }),
    closeOrder: (locationId: string, orderId: string, expectedVersion: number, key: string) =>
        request<RestoOrder>('POST', `${loc(locationId)}/orders/${orderId}/close`, { body: { expectedVersion }, idempotencyKey: key }),
    cancelOrder: (locationId: string, orderId: string, expectedVersion: number, reason: string | null, key: string) =>
        request<RestoOrder>('POST', `${loc(locationId)}/orders/${orderId}/cancel`, { body: { expectedVersion, reason }, idempotencyKey: key }),
    streamUrl: (locationId: string) => `${BASE}${loc(locationId)}/stream`,
};

/** Pedido visto por el cliente, sin sesión: lo identifica su token de seguimiento. */
export type PublicOrder = {
    trackingToken: string;
    number: number;
    status: RestoOrderStatus;
    tableName: string | null;
    location: { name: string; slug: string };
    customerName: string | null;
    note: string | null;
    currency: string;
    pricesIncludeTax: boolean;
    subtotalMinor: number;
    taxMinor: number;
    totalMinor: number;
    placedAt: string;
    items: RestoOrderItem[];
};

/** Solo qué se pide: los precios y totales los calcula el servidor. */
export type PlaceTableOrderInput = {
    items: Array<{ productId: string; quantity: number; optionIds: string[]; note: string | null }>;
    customerName: string | null;
    note: string | null;
};

export const restoPublicApi = {
    placeTableOrder: (tableToken: string, input: PlaceTableOrderInput, key: string) =>
        request<PublicOrder>('POST', `/public/tables/${encodeURIComponent(tableToken)}/orders`, { body: input, idempotencyKey: key }),
    order: (trackingToken: string) => request<PublicOrder>('GET', `/public/orders/${encodeURIComponent(trackingToken)}`),
};
