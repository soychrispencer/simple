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

    let payload: any = null;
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
            message: payload?.error?.message ?? 'Algo salió mal. Inténtalo de nuevo.',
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
