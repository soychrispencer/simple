import type { PublicBookingInfo, PublicGiftCard, PublicReservation, PublicSubscription } from './customers-api';
import type { PublicHours, PublicOrder, PublicReceipt, RestoTranslations } from './resto-api';

export type MenuLanguage = 'en' | 'pt';

/** Menú público de un local, tal como lo entrega `GET /api/resto/v1/public/menus/:slug`. */
export type PublicModifierGroup = {
    id: string;
    name: string;
    minSelect: number;
    maxSelect: number;
    options: Array<{ id: string; name: string; priceDeltaMinor: number; productId?: string | null; available?: boolean }>;
};

export type PublicMenuProduct = {
    id: string;
    name: string;
    description: string | null;
    imageUrl: string | null;
    /** `regularMinor`: precio de siempre, si ahora rige una promoción. */
    price: { amountMinor: number; currency: string; regularMinor: number | null };
    promo: string | null;
    /** Últimas porciones; null = quedan más o no se cuentan. */
    left: number | null;
    available: boolean;
    /** null = el local no lo informa. */
    allergens: string[] | null;
    diets: string[];
    translations: RestoTranslations;
    goesWith: string[];
    modifierGroups: PublicModifierGroup[];
};

export type PublicMenu = {
    location: {
        slug: string;
        name: string;
        businessName: string;
        businessType: string;
        addressLine: string | null;
        phone: string | null;
        currency: string;
        timezone: string;
        pricesIncludeTax: boolean;
        /** Acepta pedidos con despacho. */
        delivery: boolean;
        /** Acepta pedidos para retirar. */
        pickup: boolean;
        /** Recibe reservas o lista de espera en línea. */
        booking: boolean;
        coupons: boolean;
        languages: MenuLanguage[];
        /** null = el local no publicó su horario. */
        hours: PublicHours | null;
    };
    categories: Array<{ id: string | null; name: string; translations: Partial<Record<MenuLanguage, string>>; products: PublicMenuProduct[] }>;
};

const API_BASE = (process.env.API_INTERNAL_URL || process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:4000').replace(/\/+$/, '');

/** null = el menú no existe o no está publicado (la página responde 404). */
export async function fetchPublicMenu(slug: string): Promise<PublicMenu | null> {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(slug) || slug.length > 60) return null;
    const response = await fetch(`${API_BASE}/api/resto/v1/public/menus/${encodeURIComponent(slug.toLowerCase())}`, {
        headers: { 'X-Simple-App': 'simpleresto' },
        // Sin caché: con `revalidate`, la primera visita tras un rato sin tráfico recibía precios y horario viejos.
        cache: 'no-store',
    });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`No se pudo cargar el menú (${response.status}).`);
    const body = await response.json() as { ok: boolean; data: PublicMenu };
    return body.data;
}

export type PublicTable = { table: { name: string; zone: string | null }; calls: boolean; menu: PublicMenu };

const TOKEN_RE = /^[A-Za-z0-9_-]{16,40}$/;

/** `path` ya validado. null = no existe. */
async function fetchData<T>(path: string): Promise<T | null> {
    const response = await fetch(`${API_BASE}/api/resto/v1/public/${path}`, { headers: { 'X-Simple-App': 'simpleresto' }, cache: 'no-store' });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`No se pudo cargar la página (${response.status}).`);
    return (await response.json() as { ok: boolean; data: T }).data;
}

export const fetchBookingInfo = (slug: string) => (/^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(slug) && slug.length <= 60 ? fetchData<PublicBookingInfo>(`reservations/${slug.toLowerCase()}/info`) : null);
export const fetchPublicGiftCard = (code: string) => (/^[A-Za-z0-9-]{8,30}$/.test(code) ? fetchData<PublicGiftCard>(`gift-cards/${code}`) : null);

async function fetchByToken<T>(path: string, token: string): Promise<T | null> {
    if (!TOKEN_RE.test(token)) return null;
    const response = await fetch(`${API_BASE}/api/resto/v1/public/${path}/${token}`, {
        headers: { 'X-Simple-App': 'simpleresto' },
        cache: 'no-store',
    });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`No se pudo cargar la página (${response.status}).`);
    return (await response.json() as { ok: boolean; data: T }).data;
}

/** null = el QR no está activo. Sin caché: el agotado debe verse al momento. */
export const fetchPublicTable = (token: string) => fetchByToken<PublicTable>('tables', token);
export const fetchPublicOrder = (trackingToken: string) => fetchByToken<PublicOrder>('orders', trackingToken);
export const fetchPublicReservation = (token: string) => fetchByToken<PublicReservation>('bookings', token);
export const fetchSubscription = (token: string) => fetchByToken<PublicSubscription>('subscriptions', token);
export const fetchPublicReceipt = (token: string) => fetchByToken<PublicReceipt>('receipts', token);
